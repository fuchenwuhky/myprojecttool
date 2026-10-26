/**
 * R5 第三件事：隔离目录里的专用演练（切换、受阻、应用中断后重开、迟到、重复）。
 * 每项记录发生时间、接收时间、页面可见时间、归属与去重计数；心跳不计入进度，
 * 不触碰真实库与正在工作的宿主，答案以页面文本与库内读回值为准。
 */

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { storeObservation } from "../../../build/tests/packages/service/observations/observation.js";
import { acceptCandidate, openDiscoveryWindow } from "../../../build/tests/packages/service/observations/discovery.js";
import { schemaVersion } from "../../../build/tests/packages/service/storage/database.js";
import { createHarness, boot, capturePage, visibleText, evaluate } from "./renderer-harness.mjs";
import { openService, must, mustAt, closeService } from "./service-runtime.mjs";

/** 当前时刻的 ISO 文本；发生、接收、页面可见三个时间点统一按此取。 */
function stamp() {
  return new Date().toISOString();
}

/** 取必填的工作目录；缺参数直接失败，避免误写真实目录。 */
function workspaceArgument() {
  const index = process.argv.indexOf("--workspace");
  if (index < 0 || !process.argv[index + 1]) throw new Error("MISSING_WORKSPACE");
  return resolve(process.argv[index + 1]);
}

/** 取整套重跑次数；缺省 0，脚本调整后重跑过时由调用方如实声明。 */
function rerunsArgument() {
  const index = process.argv.indexOf("--reruns");
  return index < 0 ? 0 : Number(process.argv[index + 1]);
}

/** 登记演练项目并建好根目录；返回编号、名称与根路径。 */
function createProject(deps, context, workspace, name) {
  const rootPath = join(workspace, name);
  mkdirSync(rootPath, { recursive: true });
  const data = must(deps, "project.register", { name, rootPath }, context);
  return { id: data.project.id, name, rootPath };
}

/** 按真实接收端顺序建立已确认会话：开发现窗口、接收候选、绑定运行时升为 verified；返回编号。 */
function createRun(deps, context, project, label) {
  const { database } = deps;
  must(deps, "project.setCurrent", { projectId: project.id }, context);
  const cycleId = must(deps, "project.read", {}, context).cycles[0].id;
  const sessionRef = `${label}会话`;
  const role = must(deps, "role.save", { projectId: project.id, name: `${label}角色`, description: "演练用角色", enabled: true }, context);
  const source = must(deps, "source.register", { projectId: project.id, toolName: `${label}来源`, toolVersion: "0.0.0-drill",
    entryKind: "drill", allowedRoot: project.rootPath, discoverySeconds: null }, context);
  mustAt(deps, "source.setEnabled", { projectId: project.id, sourceId: source.id, enabled: true },
    { expectedRevision: 1, context });
  const openedAt = new Date();
  openDiscoveryWindow(database, source.id, 120, openedAt);
  acceptCandidate(database, { sourceId: source.id, sessionRef, normalizedCwd: project.rootPath,
    createdAt: openedAt.toISOString(), origin: "created" }, openedAt);
  const task = must(deps, "task.save", { projectId: project.id, cycleId, name: `${label}任务`, taskType: "feature",
    scope: "演练范围", dependsOnTaskIds: [] }, context);
  const plan = must(deps, "plan.saveRevision", { taskId: task.id, documentId: `PLN-DRILL-${label}`,
    versionLabel: "v0.1", content: "演练计划正文", originNote: "演练生成", parentRevisionId: null,
    stages: [{ name: "演练阶段", sourceLocation: "演练原文", completionCondition: "演练完成条件" }] }, context);
  const assignment = must(deps, "assignment.save", { projectId: project.id, taskId: task.id, roleId: role.id,
    actor: { displayName: `${label}执行者`, tool: "演练样机", model: "drill", environment: "隔离目录" },
    scope: "演练范围", grantedBasis: "演练生成", startsAt: "2000-01-01T00:00:00.000Z", endsAt: null,
    predecessorId: null }, context);
  const run = must(deps, "run.bind", { projectId: project.id, taskId: task.id, sourceId: source.id, sessionRef,
    planRevisionId: plan.id, stageId: plan.stages[0].id, assignmentId: assignment.assignment.id }, context);
  return { projectId: project.id, taskName: `${label}任务`, sourceId: source.id, sessionRef,
    runId: run.run.id, bindingId: run.bindings[0].id, sessionCheck: run.run.sessionCheck };
}

/** 写一条演练观察并读回落库行；归属、发生与接收时间都从库内取。 */
function storeRecord(database, fixture, fields) {
  const occurredAt = fields.occurredAt ?? stamp();
  const outcome = storeObservation(database, { sourceId: fixture.sourceId, kind: "tool_activity",
    eventSequence: fields.sequence, occurredAt, summary: fields.summary, sessionRef: fixture.sessionRef,
    bindingVersion: { runId: fixture.runId, bindingId: fixture.bindingId } });
  const row = database.get("SELECT id, task_id, run_id, binding_id, occurred_at, received_at,"
    + " duplicate_count, content_revision, pending_review FROM observation WHERE id = ?", [outcome.observationId]);
  return { outcome, row, occurredAt };
}

/** 按项目统计观察条数；用于受阻前后与重开前后核对。 */
function countRows(database, projectId) {
  return database.get("SELECT COUNT(*) AS total FROM observation WHERE project_id = ?", [projectId]).total;
}

/** 按来源、会话与序号统计行数；重复写入后应恒为 1。 */
function sequenceRows(database, fixture, sequence) {
  return database.get("SELECT COUNT(*) AS total FROM observation WHERE source_id = ? AND session_ref = ?"
    + " AND event_sequence = ?", [fixture.sourceId, fixture.sessionRef, sequence]).total;
}

/** 读任务名称；归属在页面上按名称显示。 */
function taskName(database, taskId) {
  const row = taskId === null ? null : database.get("SELECT name FROM task WHERE id = ?", [taskId]);
  return row === null || row === undefined ? "" : row.name;
}

/** 渲染原始记录页（全部时间）并返回可见文本。 */
async function renderRecords(harness) {
  evaluate(harness.context, "AppState.rawRecordsScope = 'all';");
  return visibleText(await capturePage(harness, "raw-records"));
}

/** 让记录页重新取数再渲染；接收后确认页面可见必须走这一步。 */
async function refreshRecords(harness) {
  await evaluate(harness.context, "LiveRows.refreshRecords()");
  return renderRecords(harness);
}

/** 归属快照：任务名称与运行、绑定编号一起记录，不从页面反推。 */
function attributionOf(database, row) {
  return { taskName: taskName(database, row.task_id), taskId: row.task_id, runId: row.run_id, bindingId: row.binding_id };
}

/** 第 1 项切换：甲项目记录在乙项目不出现，切回甲仍可见。 */
async function itemSwitch(service, harness, fixture, projects) {
  const { projectA, projectB } = projects;
  const startedAt = stamp();
  const written = storeRecord(service.deps.database, fixture, { sequence: 1001, summary: "切换记录：甲项目在切换前写入" });
  const inA = (await refreshRecords(harness)).includes("切换记录：甲项目在切换前写入");
  const visibleAt = stamp();
  await evaluate(harness.context, `c02SwitchProject(${JSON.stringify(projectB)})`);
  const textB = visibleText(await capturePage(harness, "raw-records"));
  await evaluate(harness.context, `c02SwitchProject(${JSON.stringify(projectA)})`);
  const textBack = visibleText(await capturePage(harness, "raw-records"));
  return { item: "切换", interactions: 1, startedAt, occurredAt: written.occurredAt,
    receivedAt: written.row.received_at, visibleAt,
    receivedToVisibleMs: Date.parse(visibleAt) - Date.parse(written.row.received_at),
    attribution: attributionOf(service.deps.database, written.row),
    dedup: { duplicate: written.outcome.duplicate, duplicateCount: written.row.duplicate_count },
    pageVisible: { inA, inB: textB.includes("切换记录：甲项目在切换前写入"),
      bShowsEmpty: textB.includes("暂无原始事实记录"), backInA: textBack.includes("切换记录：甲项目在切换前写入") } };
}

/** 第 2 项受阻：来源停用后写入被拒，页面不出现该条，行数不变。 */
async function itemBlocked(service, harness, projectId) {
  const startedAt = stamp();
  const { deps, context } = service;
  const source = must(deps, "source.register", { projectId, toolName: "受阻来源", toolVersion: "0.0.0-drill",
    entryKind: "drill", allowedRoot: null, discoverySeconds: null }, context);
  mustAt(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true }, { expectedRevision: 1, context });
  mustAt(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: false }, { expectedRevision: 2, context });
  const before = countRows(deps.database, projectId);
  let blocked;
  try {
    storeObservation(deps.database, { sourceId: source.id, kind: "tool_activity", eventSequence: 2001,
      occurredAt: stamp(), summary: "受阻记录：来源已停用", sessionRef: "受阻会话", bindingVersion: null });
    blocked = { accepted: true };
  } catch (error) {
    blocked = { accepted: false, code: error.code ?? error.message };
  }
  const text = await refreshRecords(harness);
  return { item: "受阻", interactions: 1, startedAt, occurredAt: startedAt, receivedAt: null, visibleAt: null,
    blocked, rows: { before, after: countRows(deps.database, projectId) },
    pageVisible: { appeared: text.includes("受阻记录：来源已停用") } };
}

/** 第 3 项应用中断后重开：关闭服务连接再打开，记录、归属与去重计数保留。 */
async function itemReopen(service, options) {
  const { dataDirectory, workspace, fixture, originalOccurredAt } = options;
  const startedAt = stamp();
  const projectId = fixture.projectId;
  const before = countRows(service.deps.database, projectId);
  closeService(service);
  const reopened = openService(dataDirectory, workspace);
  const after = countRows(reopened.deps.database, projectId);
  const replay = storeRecord(reopened.deps.database, fixture,
    { sequence: 1001, summary: "切换记录：甲项目在切换前写入", occurredAt: originalOccurredAt });
  const harness = createHarness(reopened.bridge);
  const scenario = await boot(harness.context);
  const text = await refreshRecords(harness);
  const visibleAt = stamp();
  const record = { item: "应用中断后重开", interactions: 1, startedAt, occurredAt: replay.occurredAt,
    receivedAt: replay.row.received_at, visibleAt,
    receivedToVisibleMs: Date.parse(visibleAt) - Date.parse(replay.row.received_at),
    attribution: attributionOf(reopened.deps.database, replay.row),
    dedup: { duplicate: replay.outcome.duplicate, duplicateCount: replay.row.duplicate_count },
    rows: { before, after, afterReplay: countRows(reopened.deps.database, projectId) },
    pageVisible: { scenario, showsExisting: text.includes("切换记录：甲项目在切换前写入") },
    disclosure: "中断以关闭数据库连接再重新打开代替，未强杀进程，未操作真实宿主" };
  return { reopened, harness, record };
}

/** 第 4 项迟到：发生时间早六小时、接收时间现在，归属仍落在同一次运行。 */
async function itemLate(database, harness, fixture) {
  const startedAt = stamp();
  const occurredAt = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
  const written = storeRecord(database, fixture, { sequence: 3001, occurredAt, summary: "迟到记录：六小时前发生" });
  const text = await refreshRecords(harness);
  const datePart = occurredAt.slice(0, 10);
  const visibleAt = stamp();
  return { item: "迟到", interactions: 1, startedAt, occurredAt, receivedAt: written.row.received_at,
    visibleAt, receivedToVisibleMs: Date.parse(visibleAt) - Date.parse(written.row.received_at),
    lateByMs: Date.parse(written.row.received_at) - Date.parse(written.row.occurred_at),
    attribution: attributionOf(database, written.row),
    dedup: { duplicate: written.outcome.duplicate, duplicateCount: written.row.duplicate_count },
    pageVisible: { appeared: text.includes("迟到记录：六小时前发生"), occurredDateOnPage: text.includes(datePart) } };
}

/** 第 5 项重复：同序号同内容只留一行、重复计数加一；同序号改内容原地更新。 */
async function itemDuplicate(database, harness, fixture) {
  const startedAt = stamp();
  const occurredAt = stamp();
  const first = storeRecord(database, fixture, { sequence: 4001, occurredAt, summary: "重复记录：同一序号同一内容" });
  const second = storeRecord(database, fixture, { sequence: 4001, occurredAt, summary: "重复记录：同一序号同一内容" });
  const rowsAfterRepeat = sequenceRows(database, fixture, 4001);
  const updated = storeRecord(database, fixture, { sequence: 4001, occurredAt, summary: "重复记录：同一序号改了内容" });
  const text = await refreshRecords(harness);
  const visibleAt = stamp();
  const pageRows = evaluate(harness.context, "getProject().rawRecords.filter(function (row) {"
    + " return recordSummary(row).indexOf('重复记录：同一序号改了内容') >= 0; }).length");
  return { item: "重复", interactions: 1, startedAt, occurredAt: first.occurredAt,
    receivedAt: updated.row.received_at, visibleAt,
    receivedToVisibleMs: Date.parse(visibleAt) - Date.parse(updated.row.received_at),
    attribution: attributionOf(database, updated.row),
    dedup: { firstDuplicate: first.outcome.duplicate, secondDuplicate: second.outcome.duplicate,
      secondUpdated: second.outcome.updated, duplicateCount: updated.row.duplicate_count,
      contentRevision: updated.row.content_revision, rowsAfterRepeat, rowsAfterUpdate: sequenceRows(database, fixture, 4001) },
    pageVisible: { pageRows, textHits: (text.match(/重复记录：同一序号改了内容/g) ?? []).length,
      oldSummaryGone: !text.includes("重复记录：同一序号同一内容"),
      note: "页面同一行在 title 与单元格各出现一次摘要，故文本命中数为行的两倍" } };
}

/** 主流程：建两个项目和一次运行，按切换→受阻→重开→迟到→重复执行并输出原始记录。 */
async function main() {
  const workspace = workspaceArgument();
  const dataDirectory = join(workspace, "隔离 数据");
  const startedAt = stamp();
  const service = openService(dataDirectory, workspace);
  const projectA = createProject(service.deps, service.context, workspace, "演练项目甲");
  const projectB = createProject(service.deps, service.context, workspace, "演练项目乙");
  const fixture = createRun(service.deps, service.context, projectA, "甲");
  const harness = createHarness(service.bridge);
  const scenario = await boot(harness.context);
  const items = [await itemSwitch(service, harness, fixture, { projectA: projectA.id, projectB: projectB.id })];
  items.push(await itemBlocked(service, harness, projectA.id));
  const reopen = await itemReopen(service, { dataDirectory, workspace, fixture, originalOccurredAt: items[0].occurredAt });
  items.push(reopen.record);
  items.push(await itemLate(reopen.reopened.deps.database, reopen.harness, fixture));
  items.push(await itemDuplicate(reopen.reopened.deps.database, reopen.harness, fixture));
  process.stdout.write(`${JSON.stringify({ startedAt, finishedAt: stamp(), workspace, dataDirectory, scenario,
    schemaVersion: schemaVersion(reopen.reopened.deps.database), items,
    interactions: { used: items.length, allowed: 10, reruns: rerunsArgument() },
    progressRule: "心跳与健康文件不计入进度；本演练没有把心跳当作任何一项的证据" }, null, 2)}\n`);
  closeService(reopen.reopened);
}

await main();
