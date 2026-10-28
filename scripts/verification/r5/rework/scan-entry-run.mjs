/**
 * 设置页「重新扫描并读取」入口的两条路径取证：在隔离夹具库上点一次真实入口，
 * 核对扫描写入账本、页面渲染与弹窗文字；再在缺表的夹具库上点一次，核对页面照录的服务失败原文。
 * 真实库只做只读查询；真实项目目录、宿主与已安装软件都不动；证据只有文本。
 */

import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import Database from "better-sqlite3";
import { createHarness, boot, capturePage, evaluate, settle, visibleText } from "../renderer-harness.mjs";
import { closeService, must, openService } from "../service-runtime.mjs";
import { dataFilePath } from "../../../../build/tests/packages/service/storage/directory.js";
import { schemaVersion } from "../../../../build/tests/packages/service/storage/database.js";
import { writeNodes, writeProject, writeRoles } from "../../../../build/tests/packages/service/dotc01/spec.js";

/** 取命令行参数；缺参数直接失败，避免误开真实库或真实目录。 */
function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0 || !process.argv[index + 1]) throw new Error(`MISSING_${name.toUpperCase()}`);
  return resolve(process.argv[index + 1]);
}

/** 文件摘要与修改时间；真实库前后各算一次，用于证明没有被写入。 */
function fingerPrint(file) {
  const info = statSync(file);
  return { bytes: info.size, mtime: info.mtime.toISOString(),
    sha256: createHash("sha256").update(readFileSync(file)).digest("hex") };
}

/** WAL 与共享内存文件的大小与修改时间；只做记录，用来如实说明只读连接碰过哪些伴随文件。 */
function sidecarFacts(file) {
  const facts = {};
  for (const suffix of ["-wal", "-shm"]) {
    try {
      const info = statSync(`${file}${suffix}`);
      facts[suffix] = { bytes: info.size, mtime: info.mtime.toISOString() };
    } catch {
      facts[suffix] = null;
    }
  }
  return facts;
}

/** 只读查看真实库：先把库文件与伴随文件复制到临时目录再查，真实库一次都不打开。
 *  返回结构版本与是否已有扫描账本两张表。 */
function inspectReal(directory, target) {
  const file = dataFilePath(directory);
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      copyFileSync(`${file}${suffix}`, join(target, `C01 内部验证.sqlite${suffix}`));
    } catch {
      // 伴随文件可能不存在；缺哪个就不复制哪个。
    }
  }
  const copy = join(target, "C01 内部验证.sqlite");
  const database = new Database(copy, { readonly: true, fileMustExist: true });
  try {
    const tables = database.prepare("select name from sqlite_master where type = 'table'").all().map(/** 取表名。 */ (row) => row.name);
    return { file, inspectedCopy: copy, userVersion: database.pragma("user_version", { simple: true }),
      scanBatch: tables.includes("scan_batch"), scanEntry: tables.includes("scan_entry"), tables: tables.length };
  } finally {
    database.close();
  }
}

/** 造一个只含本项目 `.c01` 三文件与一个证据目录的夹具项目根；内容由服务自身的写入函数生成。 */
function buildProjectRoot(root) {
  rmSync(root, { recursive: true, force: true });
  mkdirSync(join(root, "evidence", "node-1"), { recursive: true });
  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(join(root, "docs", "PLN-0001-夹具计划-v1.0.md"), "# 夹具计划\n\n仅用于扫描入口取证。\n");
  writeProject(root, { specVersion: 2, projectId: "proj-scan-fixture", name: "扫描入口夹具项目",
    createdAt: "2026-10-28T00:00:00.000Z" });
  writeRoles(root, [{ id: "role-pm", role: "产品", agent: "Qoder 桌面智能体", model: null,
    startedAt: "2026-10-28T00:00:00.000Z", endedAt: null }]);
  writeNodes(root, [{ id: "node-1", name: "整理夹具需求", status: "in_progress", ownerRoleId: "role-pm",
    updatedAt: "2026-10-28T00:00:00.000Z" }]);
  return root;
}

/** 在一个隔离数据目录上开服务并登记夹具项目为当前项目；返回服务对象与项目编号。 */
function prepareService(data, workspace, projectRoot) {
  mkdirSync(workspace, { recursive: true });
  const service = openService(data, workspace);
  const registered = must(service.deps, "project.register", { name: "扫描入口夹具", rootPath: projectRoot });
  must(service.deps, "project.setCurrent", { projectId: registered.project.id });
  return { service, projectId: registered.project.id };
}

/** 数账本里的项目结构批次与逐项结果；表不存在返回 null，不建表。 */
function ledgerCounts(service) {
  try {
    const batches = service.deps.database.all("select id, agent, status from scan_batch");
    const entries = service.deps.database.all("select item_ref, category from scan_entry");
    return { batches, entries };
  } catch (error) {
    return { error: String(error && error.message ? error.message : error) };
  }
}

/** 点一次设置页的扫描入口，返回点击前后的页面文字与弹窗文字。 */
async function clickEntry(service, projectId) {
  const harness = createHarness(service.bridge);
  const scenario = await boot(harness.context);
  const before = visibleText(await capturePage(harness, "settings"));
  const currentId = evaluate(harness.context, "AppState.currentProjectId");
  await evaluate(harness.context, "rescanDirectory()");
  await settle();
  return { scenario, currentId, projectId, before,
    after: visibleText(harness.container.innerHTML), modal: visibleText(harness.modal.innerHTML),
    errors: harness.errors };
}

/** 成功路径：空账本 → 点击 → 扫描写入批次 → 页面与弹窗显示该批次。 */
async function runSuccess(root, data, workspace) {
  const projectRoot = buildProjectRoot(join(root, "夹具项目"));
  const { service, projectId } = prepareService(data, workspace, projectRoot);
  try {
    const version = schemaVersion(service.deps.database);
    const clicked = await clickEntry(service, projectId);
    const counts = ledgerCounts(service);
    return { dataDirectory: data, userVersion: version, projectRoot, clicked, counts };
  } finally {
    closeService(service);
  }
}

/** 失败路径：在缺两张扫描表的夹具库上点击；服务失败原文照录，账本仍不存在。 */
async function runFailure(root, data, workspace) {
  const projectRoot = buildProjectRoot(join(root, "夹具项目"));
  const { service, projectId } = prepareService(data, workspace, projectRoot);
  const before = { version: schemaVersion(service.deps.database), counts: ledgerCounts(service) };
  closeService(service);
  const raw = new Database(dataFilePath(data));
  try {
    raw.exec("drop table scan_entry; drop table scan_batch;");
    before.droppedVersion = raw.pragma("user_version", { simple: true });
  } finally {
    raw.close();
  }
  const reopened = openService(data, workspace);
  try {
    const clicked = await clickEntry(reopened, projectId);
    return { dataDirectory: data, userVersion: schemaVersion(reopened.deps.database), projectRoot,
      before, clicked, counts: ledgerCounts(reopened) };
  } finally {
    closeService(reopened);
  }
}

/** 把一次点击结果折成可核对的判断项；只看文本是否出现真实字段值，缺表时按空处理。 */
function judge(clicked, counts) {
  const batches = Array.isArray(counts.batches) ? counts.batches : [];
  const entries = Array.isArray(counts.entries) ? counts.entries : [];
  const batchId = batches[0] ? batches[0].id : "";
  return {
    scenario: clicked.scenario,
    emptyBefore: clicked.before.includes("本项目还没有项目结构扫描批次"),
    buttonLabel: clicked.before.includes("重新扫描并读取"),
    batchInPage: batchId !== "" && clicked.after.includes(batchId),
    batchInModal: batchId !== "" && clicked.modal.includes(batchId),
    entriesInPage: entries.length > 0 && clicked.after.includes(entries[0].item_ref),
    failedText: clicked.modal.includes("扫描失败（服务原文）") && clicked.modal.includes("STORAGE_UNAVAILABLE"),
    stillEmpty: clicked.after.includes("本项目还没有项目结构扫描批次"),
    loadErrors: clicked.errors
  };
}

/** 主流程：真实库只读核对 → 成功路径 → 缺表失败路径 → 输出文本结论。 */
async function main() {
  const realData = argument("data");
  const root = join(tmpdir(), "myprojecttool-C02-scan-entry");
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  const realBefore = fingerPrint(dataFilePath(realData));
  const sidecarBefore = sidecarFacts(dataFilePath(realData));
  const real = inspectReal(realData, join(root, "真实库只读副本"));

  const success = await runSuccess(root, join(root, "成功夹具数据"), join(root, "成功工作区"));
  const failure = await runFailure(root, join(root, "失败夹具数据"), join(root, "失败工作区"));

  const realAfter = fingerPrint(dataFilePath(realData));
  const report = {
    realDatabase: { ...real, unchanged: realBefore.sha256 === realAfter.sha256
      && realBefore.mtime === realAfter.mtime, before: realBefore, after: realAfter,
      sidecarBefore, sidecarAfter: sidecarFacts(dataFilePath(realData)) },
    success: { ...success, judge: judge(success.clicked, success.counts) },
    failure: { ...failure, judge: judge(failure.clicked, failure.counts) },
    tempRoot: root
  };
  process.stdout.write(`${JSON.stringify(report)}\n`);
  const ok = success.counts.batches.length === 1 && success.counts.entries.length > 0
    && report.success.judge.batchInPage && report.success.judge.batchInModal
    && report.failure.judge.failedText && report.failure.judge.stillEmpty && report.realDatabase.unchanged;
  process.exitCode = ok ? 0 : 1;
}

await main();
