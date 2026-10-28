/**
 * 通过真实服务合同造任务、计划版本与任职：100 个任务、每任务 10 个阶段，
 * 部分任务多一个计划版本；任职覆盖当前与历史两段，结束任职走 assignment.end。
 */

import { must, mustAt } from "../../../r5/service-runtime.mjs";
import { EMPTY_DAYS, RANGE_DAYS, dayAt, iso } from "../seed.mjs";

/** 任务总数与每任务阶段数；100×10 即交付要求的 1000 个阶段/节点口径。 */
export const TASK_COUNT = 100;
const STAGES_PER_TASK = 10;

/** 任务类型与阶段主题；用于生成真实的任务/阶段结构。 */
const TASK_TYPES = Object.freeze(["feature", "fix", "research", "review", "document"]);
const STAGE_TOPICS = Object.freeze(["需求核对", "接口设计", "实现", "自测", "独立复核", "返工", "验收", "归档", "交接", "联调"]);

/** 执行者资料；模型未知写“未核验”，不沿用历史型号。 */
const ACTORS = Object.freeze({
  计划与验收: { displayName: "计划与验收（合成）", tool: "Qoder Desktop", model: "未核验", environment: "Windows 本地" },
  后端施工: { displayName: "后端施工（合成）", tool: "dsh", model: "deepseek-flash", environment: "Windows 本地" },
  后端施工继任: { displayName: "后端施工（合成·继任）", tool: "Qoder Desktop", model: "未核验", environment: "Windows 本地" },
  前端施工: { displayName: "前端施工（合成）", tool: "反重力", model: "未核验", environment: "Windows 本地" },
  独立复核: { displayName: "独立复核（合成）", tool: "Qoder Desktop", model: "未核验", environment: "Windows 本地" }
});

/** 第 n 天的日期；落在“无数据日”时顺延一天，保证计划/任职不落在空日期上。 */
function workDay(dayIndex) {
  const day = dayIndex % RANGE_DAYS;
  return EMPTY_DAYS.includes(day) ? (day + 1) % RANGE_DAYS : day;
}

/** 保存一个任务并返回编号；依赖只在前面已有任务时登记，形成真实的前后关系。 */
export function seedTasks(service, input) {
  const tasks = [];
  for (let index = 0; index < TASK_COUNT; index += 1) {
    const topic = STAGE_TOPICS[index % STAGE_TOPICS.length];
    const name = `任务 ${String(index + 1).padStart(3, "0")} · ${topic}-${"长任务名".repeat(1 + (index % 3))}`;
    const dependsOnTaskIds = index % 5 === 0 && index > 0 ? [tasks[index - 1].id] : [];
    const saved = must(service.deps, "task.save", { projectId: input.projectId, cycleId: input.cycleId, name,
      taskType: TASK_TYPES[index % TASK_TYPES.length], scope: `合成测试数据：覆盖${topic}链路`, dependsOnTaskIds,
      expectedRevision: 0 });
    tasks.push({ id: saved.id, name, day: workDay(index), index });
  }
  return tasks;
}

/** 组装一个计划版本的阶段清单；阶段名带序号，完成条件为可核对文本。 */
function stageInputs(task, random, suffix) {
  return STAGE_TOPICS.map(/** 每个主题一段。 */ (topic, step) => ({
    name: `阶段 ${step + 1} · ${topic}${suffix}`,
    sourceLocation: `PLN-${String(task.index + 1).padStart(4, "0")}.md#阶段${step + 1}`,
    completionCondition: `完成标准：${topic}结果可核对（合成测试数据 ${random.int(1000)}）`
  }));
}

/** 计划正文：带阶段表的 Markdown，供排版编辑与版本读取核对。 */
function planContent(task, stages, suffix) {
  const rows = stages.map(/** 一行一个阶段。 */ (stage, step) => `| ${step + 1} | ${stage.name} | ${stage.sourceLocation} |`);
  return [`# ${task.name} 工作计划${suffix}`, "", "本计划为合成测试数据。", "",
    "| 序号 | 阶段 | 来源 |", "|---|---|---|", ...rows, ""].join("\n");
}

/** 保存一个计划版本；返回服务端给出的版本行（含版本编号与阶段编号）。 */
function saveRevision(service, task, random, parent) {
  const suffix = parent === null ? "" : "（修订）";
  const stages = stageInputs(task, random, suffix);
  const saved = must(service.deps, "plan.saveRevision", { taskId: task.id,
    documentId: `PLN-${String(task.index + 1).padStart(4, "0")}`, versionLabel: parent === null ? "v1.0" : "v1.1",
    originNote: "合成测试数据：计划版本", content: planContent(task, stages, suffix), stages,
    parentRevisionId: parent });
  return saved;
}

/** 为每个任务保存计划；前 30 个任务再追加一个版本，覆盖版本链与阶段变化。 */
export function seedPlans(service, input) {
  return input.tasks.map(/** 逐任务保存计划并读回最新阶段。 */ (task) => {
    let revision = saveRevision(service, task, input.random, null);
    if (task.index < 30) revision = saveRevision(service, task, input.random, revision.id);
    const latest = must(service.deps, "plan.read", { taskId: task.id });
    const stages = latest.stages.map(/** 阶段编号与名称用于节点登记。 */ (stage, step) => ({
      id: stage.id, name: stage.name, day: workDay(task.day + step)
    }));
    return { taskId: task.id, taskName: task.name, revisionId: revision.id, stages };
  });
}

/** 角色名到执行者资料的映射；没有专门资料的角色回落到计划与验收。 */
function actorOf(roleName) {
  return ACTORS[roleName] ?? ACTORS.计划与验收;
}

/** 建立一条任职；同一执行者资料只登记一次，后续任职复用其编号。 */
function saveAssignment(service, input) {
  const actor = { ...actorOf(input.actorKey) };
  const known = input.actors.get(input.actorKey);
  if (known !== undefined) actor.id = known;
  const saved = must(service.deps, "assignment.save", { projectId: input.projectId, taskId: input.taskId,
    roleId: input.roleId, actor, scope: input.scope, grantedBasis: "合成测试数据：批准范围",
    startsAt: iso(dayAt(input.startDay, 9)), endsAt: iso(dayAt(input.startDay + 10, 18)) });
  input.actors.set(input.actorKey, saved.actor.id);
  return saved;
}

/** 结束一条任职；结束原因写明是合成测试数据。 */
function endAssignment(service, projectId, saved, dayIndex) {
  return mustAt(service.deps, "assignment.end", { projectId, assignmentId: saved.assignment.id,
    endedAt: iso(dayAt(dayIndex, 17)), reason: "合成测试数据：本阶段结束，转下一段任职" },
  { expectedRevision: saved.assignment.revision });
}

/** 为每个任务建立施工与复核任职；部分任务含结束任职与继任任职两段历史。 */
export function seedAssignments(service, input) {
  const byName = new Map(input.roles.map(/** 建名字索引。 */ (role) => [role.name, role]));
  const primary = input.tasks.map(/** 后端/前端交替。 */ (task, index) => index % 2 === 0 ? "后端施工" : "前端施工");
  const actors = new Map();
  const created = [];
  let ended = 0;
  const record = /** 记下任职编号供问答沿用。 */ (task, roleName, saved) => {
    created.push({ taskId: task.id, roleName, id: saved.assignment.id, actorId: saved.actor.id });
  };
  input.tasks.forEach(/** 逐任务建立任职。 */ (task, index) => {
    const primaryRole = byName.get(primary[index]);
    const first = saveAssignment(service, { projectId: input.projectId, taskId: task.id, roleId: primaryRole.id,
      actorKey: primary[index], scope: `${task.name} 的实现`, startDay: task.day, actors });
    record(task, primary[index], first);
    if (index % 3 === 0) { endAssignment(service, input.projectId, first, task.day + 8); ended += 1; }
    if (index % 10 === 0) {
      const next = saveAssignment(service, { projectId: input.projectId, taskId: task.id, roleId: primaryRole.id,
        actorKey: primary[index] === "后端施工" ? "后端施工继任" : "前端施工", scope: `${task.name} 的继任实现`,
        startDay: task.day + 11, actors });
      record(task, `${primary[index]}（继任）`, next);
    }
    const review = saveAssignment(service, { projectId: input.projectId, taskId: task.id,
      roleId: byName.get("独立复核").id, actorKey: "独立复核", scope: `${task.name} 的独立复核`,
      startDay: task.day + 12, actors });
    record(task, "独立复核", review);
  });
  return { ended, created };
}
