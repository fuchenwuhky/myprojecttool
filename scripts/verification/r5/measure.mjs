/**
 * R5 第二件事：隔离目录里的十万级性能测量。
 * 按已批准规模建样本（100 任务 / 1000 阶段 / 100000 条观察 / 5000 条文档索引），
 * 记录启动到可操作、列表与详情各 100 次、实时来源从收到到页面可见；原始数值全部留下。
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { join, resolve } from "node:path";
import { APPROVED_SCALE, runScaleMeasurement } from "../../../build/tests/packages/service/verification/scale.js";
import { storeObservation } from "../../../build/tests/packages/service/observations/observation.js";
import { schemaVersion } from "../../../build/tests/packages/service/storage/database.js";
import { writeDotC01 } from "../../../build/tests/packages/service/dotc01/spec.js";
import { createHarness, boot, capturePage, visibleText, evaluate } from "./renderer-harness.mjs";
import { openService, call, must, closeService } from "./service-runtime.mjs";

/** 自测用小规模：只为快速验证脚本本身，归档数值一律用批准规模。 */
const SMALL_SCALE = { tasks: 3, stagesPerTask: 2, observations: 60, samplesPerCategory: 2, warmupPerCategory: 1 };

/** 是否自测模式；只影响样本数量，不改变测量取法。 */
const SMALL = process.argv.includes("--small");

/** 本次运行的规模配置；归档时必须是已批准规模。 */
const SCALE = SMALL ? SMALL_SCALE : APPROVED_SCALE;

/** 追加测量的样本数；与批准清单的每类 100 次一致。 */
const SAMPLES = SMALL ? 3 : 100;

/** 实时来源样本数：每轮写入一条观察并读回页面，30 轮足够看抖动。 */
const REALTIME_SAMPLES = SMALL ? 2 : 30;

/** 文档索引目标条数；取自交接的已批准清单。 */
const DOC_INDEX_TARGET = SMALL ? 50 : 5000;

/** 取必填的工作目录参数；缺参数直接失败，避免误写真实目录。 */
function workspaceArgument() {
  const index = process.argv.indexOf("--workspace");
  if (index < 0 || !process.argv[index + 1]) throw new Error("MISSING_WORKSPACE");
  return resolve(process.argv[index + 1]);
}

/** 毫秒值保留三位小数；全流程共用一个取整规则。 */
function round(value) {
  return Math.round(value * 1000) / 1000;
}

/** 记录一次调用的耗时；返回毫秒与结果本体。 */
function timed(action) {
  const started = performance.now();
  const value = action();
  return { ms: round(performance.now() - started), value };
}

/** 生成隔离样本的 `.c01` 三文件：节点取自样本阶段，状态「待开始」、不编造归属。 */
function seedNodesFixture(database, projectId, workspace) {
  const project = database.get("SELECT id, name, created_at FROM project WHERE id = ?", [projectId]);
  const revision = database.get("SELECT pr.id FROM plan_revision pr JOIN task t ON t.id = pr.task_id"
    + " WHERE t.project_id = ? ORDER BY pr.created_at DESC LIMIT 1", [projectId]);
  const stages = revision === undefined || revision === null ? [] : database.all(
    "SELECT id, name FROM plan_stage WHERE plan_revision_id = ? ORDER BY ordinal", [revision.id]);
  const now = new Date().toISOString();
  const nodes = stages.map(/** 阶段转节点，与产品生成规则一致。 */ (stage) => ({
    id: stage.id, name: stage.name, status: "待开始", ownerRoleId: null, updatedAt: now
  }));
  const written = writeDotC01(workspace, { project: { projectId, name: project.name, createdAt: project.created_at }, roles: [], nodes });
  return { nodes: nodes.length, ok: written.ok, error: written.ok ? null : written.error };
}

/** 在样本项目根下生成固定数量的 Markdown 文档；只写隔离目录。 */
function seedDocuments(workspace, total) {
  const root = join(workspace, "docs");
  const body = "# 性能样本\n\n用于文档索引规模测量的固定正文，不含项目内容。\n";
  for (let index = 0; index < total; index += 1) {
    const batch = String(Math.floor(index / 50)).padStart(3, "0");
    const directory = join(root, `批次-${batch}`);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, `DOC-${String(index).padStart(5, "0")}.md`), `${body}序号 ${index}\n`, "utf8");
  }
}

/** 按批准取法算分位值：排序后第 ceil(样本数 × 分位) 个。 */
function percentile(sorted, fraction) {
  if (sorted.length === 0) return 0;
  return round(sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)]);
}

/** 汇总一组耗时：样本数、最小、均值、p95、最大与全部原始值。 */
function summarize(name, durations) {
  const sorted = [...durations].sort(/** 升序取分位。 */ (left, right) => left - right);
  const total = sorted.reduce(/** 累加求均值。 */ (sum, value) => sum + value, 0);
  return { name, samples: sorted.length, minMs: round(sorted[0] ?? 0), meanMs: sorted.length === 0 ? 0 : round(total / sorted.length),
    p95Ms: percentile(sorted, 0.95), maxMs: round(sorted[sorted.length - 1] ?? 0), rawMs: sorted.map(round) };
}

/** 对一类查询按预热加正式样本计时；失败单独计数，不把失败当成功样本。 */
function measureQuery(deps, context, method, params) {
  for (let index = 0; index < 10; index += 1) call(deps, method, params, context);
  const durations = [];
  const failures = [];
  for (let index = 0; index < SAMPLES; index += 1) {
    const started = performance.now();
    const result = call(deps, method, params, context);
    const elapsed = performance.now() - started;
    if (result.ok) durations.push(elapsed);
    else failures.push(result.error);
  }
  return { ...summarize(method, durations), failures };
}

/** 读取规模样本里的第一个任务与节点编号；没有任务时返回空串。 */
function firstIds(deps, context, projectId) {
  const tasks = call(deps, "task.list", { projectId, limit: 1 }, context);
  const taskId = tasks.ok ? tasks.data.items[0]?.id ?? "" : "";
  const tree = call(deps, "node.tree", { projectId }, context);
  const nodeId = tree.ok ? tree.data.nodes[0]?.id ?? "" : "";
  const plan = taskId === "" ? null : call(deps, "plan.read", { taskId }, context);
  return { taskId, nodeId, planRevisionId: plan && plan.ok ? plan.data.id ?? "" : "" };
}

/** 测量启动到可操作：关闭后重开真实库，再引导渲染层到首屏可点。 */
async function measureStartup(service, workspace) {
  closeService(service);
  const open = timed(/** 打开并迁移已填满的库。 */ function opened() {
    return openService(join(workspace, "隔离 数据"), workspace);
  });
  const harness = createHarness(open.value.bridge);
  const started = performance.now();
  const scenario = await boot(harness.context);
  const html = await capturePage(harness, "project-select");
  return { openMs: open.ms, bootMs: round(performance.now() - started), scenario,
    text: visibleText(html), reopened: open.value, harness };
}

/** 实时来源：写一条观察后让记录页重新取数并渲染，确认该摘要真的出现在页面上。 */
async function realtimeSamples(service, harness, projectId, sourceId) {
  evaluate(harness.context, "AppState.rawRecordsScope = 'all';");
  const rows = [];
  for (let index = 0; index < REALTIME_SAMPLES; index += 1) {
    const summary = `实时样本 ${String(index + 1).padStart(3, "0")}`;
    const receivedAt = new Date().toISOString();
    const persist = timed(/** 接收并落盘。 */ function stored() {
      return storeObservation(service.deps.database, { sourceId, kind: "tool_activity", eventSequence: 900000 + index,
        occurredAt: receivedAt, summary, sessionRef: "规模会话 1", bindingVersion: null });
    });
    const refreshStarted = performance.now();
    await evaluate(harness.context, "LiveRows.refreshRecords()");
    const refreshMs = round(performance.now() - refreshStarted);
    const render = timed(/** 渲染记录页。 */ function rendered() {
      return capturePage(harness, "raw-records");
    });
    const html = await render.value;
    const visibleAt = new Date().toISOString();
    rows.push({ index: index + 1, summary, receivedAt, visibleAt, persistMs: persist.ms, refreshMs,
      renderMs: render.ms, receiveToVisibleMs: round(persist.ms + refreshMs + render.ms),
      inPage: visibleText(html).includes(summary) });
  }
  return rows;
}

/** 主流程：建规模样本、补文档索引、测启动与四类查询，再测实时可见时延。 */
async function main() {
  const workspace = workspaceArgument();
  const dataDirectory = join(workspace, "隔离 数据");
  const startedAt = new Date().toISOString();
  const service = openService(dataDirectory, workspace, workspace);
  const build = timed(/** 建立已批准规模样本。 */ function built() {
    return runScaleMeasurement(service.deps, service.context, SCALE);
  });
  const projectId = must(service.deps, "project.read", {}, service.context).project.id;
  const seeded = seedNodesFixture(service.deps.database, projectId, workspace);
  seedDocuments(workspace, DOC_INDEX_TARGET);
  const docsIndex = must(service.deps, "docs.index", { projectId }, service.context);
  const docsCount = Object.values(docsIndex.totals).reduce(/** 汇总分类计数。 */ (sum, value) => sum + value, 0);
  const ids = firstIds(service.deps, service.context, projectId);
  const extra = {
    docsList: measureQuery(service.deps, service.context, "docs.list", { projectId, limit: 50 }),
    nodeDetail: ids.nodeId === "" ? null : measureQuery(service.deps, service.context, "node.detail", { projectId, nodeId: ids.nodeId }),
    taskDetail: ids.planRevisionId === "" ? null : measureQuery(service.deps, service.context, "plan.read", { taskId: ids.taskId, revisionId: ids.planRevisionId })
  };
  const startup = await measureStartup(service, workspace);
  const realtime = await realtimeSamples(startup.reopened, startup.harness, projectId,
    must(startup.reopened.deps, "source.read", { projectId }, startup.reopened.context).sources[0]?.id ?? "");
  const report = {
    startedAt, finishedAt: new Date().toISOString(), workspace, scale: SCALE,
    facts: { ...build.value.facts, docsIndexed: docsCount, docsTarget: DOC_INDEX_TARGET,
      nodeSeed: seeded,
      buildMs: build.ms, schemaVersion: schemaVersion(startup.reopened.deps.database) },
    environment: build.value.environment,
    approvedCategories: build.value.categories,
    startup: { openMs: startup.openMs, bootMs: startup.bootMs,
      totalMs: round(startup.openMs + startup.bootMs), scenario: startup.scenario },
    extra,
    realtime: { samples: REALTIME_SAMPLES, visibleIn: realtime.filter(/** 页面上确实出现。 */ (row) => row.inPage).length,
      rows: realtime }
  };
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  closeService(startup.reopened);
}

await main();
