/**
 * 真实浏览器前后端联调的入口：启动隔离测试壳、用本机 Chrome／Edge 逐页点击十个页面组，
 * 再走写入、冲突、取消、另存、切换、刷新、离线与权限拒绝等流程，把耗时、页面事实、
 * 控制台与网络错误、截图和隔离库计数一并写进证据目录。
 */

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Cdp, collectDiagnostics, enableDiagnostics, evaluate, launchBrowser, screenshot, setViewport, waitFor } from "./cdp.mjs";
import { PAGES, factsOf } from "./pages.mjs";
import { offlineFlow, permissionFlow, planCancelFlow, planConflictFlow, planDraftFlow, planEditFlow,
  chartRenderFlow, planRestoreFlow, planSaveProbeFlow, questionPermissionFlow, refreshRecoveryFlow,
  retryFlow, switchProjectFlow } from "./flows.mjs";

/** 仓库根：本文件在 scripts/verification/web/browser 下，向上四层即仓库根。 */
export const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));

/** 默认参数；证据目录在仓库外，Git 里只留文本清单。 */
const DEFAULTS = { workspace: "D:/tmp-c02-data", port: 8795, evidence: "D:/tmp-c02-browser-evidence", width: 1280,
  height: 900 };

const require = createRequire(import.meta.url);
const SERVER = join(repoRoot, "scripts", "verification", "web", "server.mjs");

/** 打印用法；不启动任何进程。 */
function usage() {
  process.stdout.write([
    "用法：node scripts/verification/web/browser/run.mjs [--workspace D:/tmp-c02-data] [--port 8795]",
    "                                     [--evidence D:/tmp-c02-browser-evidence] [--width 1280] [--height 900]",
    "说明：证据目录在仓库外，脚本会覆盖同名文件；控制台只打印进度。",
    ""
  ].join("\n"));
}

/** 解析命令行；未知参数直接失败，避免误跑默认目录。 */
function parseArgs(argv) {
  const options = { ...DEFAULTS };
  const names = { "--workspace": "workspace", "--port": "port", "--evidence": "evidence", "--width": "width",
    "--height": "height" };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--help" || flag === "-h") return { help: true };
    const key = names[flag];
    if (!key) throw new Error(`SHELL_ARGUMENT_UNKNOWN:${flag}`);
    const value = argv[index + 1];
    if (!value) throw new Error(`SHELL_ARGUMENT_MISSING:${flag}`);
    options[key] = key === "workspace" || key === "evidence" ? value : Number(value);
    index += 1;
  }
  return options;
}

/** 打印一条进度；只写方法与结果，不写页面正文。 */
function note(message) {
  process.stdout.write(`[${new Date().toISOString().slice(11, 19)}] ${message}\n`);
}

/** 启动测试壳并等状态文件出现；起不来时带上进程输出，便于定位。 */
async function startShell(workspace, port) {
  const child = spawn(process.execPath, [SERVER, "--workspace", workspace, "--port", String(port)],
    { cwd: repoRoot, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let output = "";
  child.stdout.on("data", /** 累积标准输出。 */ (chunk) => { output += chunk; });
  child.stderr.on("data", /** 累积标准错误。 */ (chunk) => { output += chunk; });
  const stateFile = join(workspace, "shell.json");
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (existsSync(stateFile)) {
      const state = JSON.parse(readFileSync(stateFile, "utf8"));
      if (state.port === port) return { child, state, output };
    }
    if (child.exitCode !== null) break;
    await new Promise(/** 等一次再查。 */ (settle) => setTimeout(settle, 100));
  }
  child.kill();
  throw new Error(`SHELL_START_FAILED:${output.slice(0, 600)}`);
}

/** 带口令停止测试壳并等进程退出；返回停止请求的输出。 */
async function stopShell(workspace, child) {
  const result = spawnSync(process.execPath, [SERVER, "--workspace", workspace, "--stop"],
    { cwd: repoRoot, encoding: "utf8", windowsHide: true, timeout: 30_000 });
  const exit = await new Promise(/** 等子进程退出，最多 20 秒。 */ (settle) => {
    if (!child || child.exitCode !== null) return settle(child?.exitCode ?? null);
    const timer = setTimeout(/** 超时强杀。 */ () => child.kill(), 20_000);
    child.once("exit", /** 退出后清定时器。 */ (code) => { clearTimeout(timer); settle(code); });
  });
  return { stdout: (result.stdout || "").trim(), stderr: (result.stderr || "").trim(), exitCode: exit };
}

/** 找到隔离库文件；数据目录里只应有一个 sqlite 文件，找不到时返回 null。 */
function databaseFile(dataDir) {
  try {
    const found = readdirSync(dataDir).filter(/** 只认 sqlite 文件。 */ (name) => name.endsWith(".sqlite"));
    return found.length === 1 ? join(dataDir, found[0]) : null;
  } catch {
    return null;
  }
}

/** 只读打开隔离库取计数；打不开时返回错误编号，不假装取到 0。 */
function sampleDatabase(dataDir) {
  const file = databaseFile(dataDir);
  if (!file) return { error: "DATABASE_NOT_FOUND" };
  try {
    const db = new (require("better-sqlite3"))(file, { readonly: true, fileMustExist: true });
    const one = /** 取单个计数。 */ (sql) => db.prepare(sql).get().n;
    const counts = { tasks: one("SELECT COUNT(*) AS n FROM task"), observations: one("SELECT COUNT(*) AS n FROM observation"),
      unknownTime: one("SELECT COUNT(*) AS n FROM observation WHERE occurred_at IS NULL"),
      questions: one("SELECT COUNT(*) AS n FROM question"), openQuestions: one("SELECT COUNT(*) AS n FROM question WHERE status = 'open'"),
      docVersions: one("SELECT COUNT(*) AS n FROM doc_version"), audit: one("SELECT COUNT(*) AS n FROM audit_record"),
      projects: one("SELECT COUNT(*) AS n FROM project") };
    const userVersion = db.pragma("user_version", { simple: true });
    db.close();
    return { file, userVersion, counts };
  } catch (error) {
    return { file, error: String(error.code || error.message || error) };
  }
}

/** 算文件摘要并返回大小与 sha256；证据目录里的截图都登记这两项。 */
function fileDigest(file) {
  return { bytes: statSync(file).size, sha256: createHash("sha256").update(readFileSync(file)).digest("hex") };
}

/** 造一个截图登记器：写 PNG 到证据目录并记下文件名、字节与摘要。 */
function makeShooter(evidenceDir, files) {
  mkdirSync(join(evidenceDir, "shots"), { recursive: true });
  return /** 截一张图并登记。 */ async function shot(cdp, name) {
    const file = join(evidenceDir, "shots", `${name}.png`);
    await screenshot(cdp, file);
    files.push({ file: `shots/${name}.png`, ...fileDigest(file) });
    return `shots/${name}.png`;
  };
}

/** 逐页打开、等就绪、采集事实、截图并核对期望；返回每页的记录。 */
async function runPages(cdp, ctx) {
  const records = [];
  for (const page of PAGES) {
    const started = Date.now();
    if (page.open) await evaluate(cdp, page.open);
    await waitFor(cdp, page.ready, 90_000);
    const openMs = Date.now() - started;
    const facts = await evaluate(cdp, factsOf(page.extra));
    const shot = await ctx.shot(`${String(records.length + 1).padStart(2, "0")}-${page.id}`);
    const checks = page.expects.map(/** 逐条按事实判定。 */ (item) => ({ name: item.name,
      ok: item.check(facts) === true }));
    checks.push({ name: "切片无错误", ok: Object.keys(facts.slicesErrors || {}).length === 0 });
    records.push({ id: page.id, title: page.title, openMs, facts, checks, shot,
      allOk: checks.every(/** 全通过才算该页通过。 */ (item) => item.ok) });
    note(`页面 ${page.title} ${openMs}ms 检查 ${checks.filter(/** 数通过项。 */ (item) => item.ok).length}/${checks.length}`);
  }
  return records;
}

/** 依次跑写入、冲突、另存、取消、切换与权限拒绝流程；任何一步失败都会记进报告。 */
async function runFlows(cdp, ctx) {
  const flows = {};
  const step = /** 跑一步并记耗时。 */ async (name, action) => {
    const started = Date.now();
    flows[name] = { ...(await action()), ms: Date.now() - started };
    note(`流程 ${name} ${flows[name].ms}ms`);
  };
  await step("planEdit", /** 保存并读回。 */ () => planEditFlow(cdp, ctx));
  ctx.savedPath = flows.planEdit.target.planId;
  await step("planRestore", /** 按保存留下的备份恢复。 */ () => planRestoreFlow(cdp, ctx));
  await step("planConflict", /** 制造冲突。 */ () => planConflictFlow(cdp, ctx));
  await step("planDraft", /** 另存新草稿。 */ () => planDraftFlow(cdp, ctx));
  await step("planCancel", /** 取消不保存。 */ () => planCancelFlow(cdp, ctx));
  await step("permission", /** 越界写入被拒。 */ () => permissionFlow(cdp));
  await step("questionPermission", /** 问答答复权限的只读检查。 */ () => questionPermissionFlow(cdp, ctx));
  await step("planSaveProbe", /** 补上修订号再保存，定位页面被拒的原因。 */ () => planSaveProbeFlow(cdp, ctx));
  ctx.recoveredPath = flows.planSaveProbe.target.planId;
  ctx.recoveredMarker = ctx.markerProbe;
  await step("refreshRecovery", /** 整页重载后读回。 */ () => refreshRecoveryFlow(cdp, ctx, ctx.url));
  return flows;
}

/** 停服、离线、重启与重试连接：服务失败与恢复都按页面真实提示记录。 */
async function runOutage(cdp, ctx, state) {
  const outage = {};
  outage.stop = await stopShell(state.workspace, state.child);
  outage.offline = await offlineFlow(cdp);
  await ctx.shot("16-service-offline");
  const restarted = await startShell(state.workspace, state.port);
  outage.restart = { pid: restarted.child.pid, url: restarted.state.url };
  state.child = restarted.child;
  outage.retry = await retryFlow(cdp);
  await ctx.shot("17-service-recovered");
  return outage;
}

/** 汇总网络与错误诊断：按地址去重，只留状态码与错误类别。 */
function summarizeDiagnostics(diagnostics) {
  const byUrl = new Map();
  for (const request of diagnostics.requests) {
    const key = `${request.type} ${request.status} ${request.url}`;
    byUrl.set(key, (byUrl.get(key) || 0) + 1);
  }
  return { errors: diagnostics.errors, requests: [...byUrl.entries()].map(/** 转成可读行。 */ ([key, count]) => ({ key, count })),
    requestCount: diagnostics.requests.length };
}

/** 主流程：起壳、开浏览器、走页面与流程、停服恢复，最后写报告并收尾。 */
async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return usage();
  const startedAt = new Date().toISOString();
  const evidenceDir = options.evidence;
  rmSync(evidenceDir, { recursive: true, force: true });
  mkdirSync(evidenceDir, { recursive: true });
  const files = [];
  rmSync(join(options.workspace, "shell.json"), { force: true });
  note(`启动测试壳 ${options.workspace} :${options.port}`);
  const shell = await startShell(options.workspace, options.port);
  const before = sampleDatabase(shell.state.data);
  const browser = await launchBrowser({ width: options.width, height: options.height });
  const cdp = await Cdp.open(browser.pageSocket);
  await enableDiagnostics(cdp);
  const diagnostics = collectDiagnostics(cdp);
  await setViewport(cdp, options.width, options.height);
  const shooter = makeShooter(evidenceDir, files);
  const ctx = { projectRoot: shell.state.project, url: shell.state.url, marker: `联调追加段落 ${startedAt}`,
    markerConflict: `联调冲突段落 ${startedAt}`, markerDraft: `联调另存段落 ${startedAt}`,
    markerProbe: `联调对照段落 ${startedAt}`,
    markerCancel: `联调取消段落 ${startedAt}`, savedPath: null,
    shot: /** 截图并登记。 */ (name) => shooter(cdp, name) };
  const report = { startedAt, workspace: options.workspace, evidence: evidenceDir,
    shell: { pid: shell.state.pid, port: shell.state.port, url: shell.state.url, data: shell.state.data,
      project: shell.state.project, startedAt: shell.state.startedAt },
    browser: { executable: browser.executable, ...browser.version }, viewport: { width: options.width, height: options.height },
    databaseBefore: before };
  const state = { workspace: options.workspace, port: options.port, url: shell.state.url, child: shell.child,
    data: shell.state.data, project: shell.state.project };
  try {
    const bootStart = Date.now();
    await cdp.send("Page.navigate", { url: state.url });
    await waitFor(cdp, `document.readyState === 'complete' && ${PAGES[0].ready}`, 90_000);
    report.bootMs = Date.now() - bootStart;
    report.pages = await runPages(cdp, ctx);
    report.charts = await chartRenderFlow(cdp, ctx);
    report.flows = await runFlows(cdp, ctx);
    report.switchProject = await switchProjectFlow(cdp, ctx);
    report.databaseAfterFlows = sampleDatabase(state.data);
    report.outage = await runOutage(cdp, ctx, state);
    report.databaseAfter = sampleDatabase(state.data);
  } catch (error) {
    report.failure = { message: String(error && error.message ? error.message : error),
      stack: String(error && error.stack ? error.stack : "").split("\n").slice(0, 4) };
    note(`联调中断：${report.failure.message}`);
  } finally {
    report.diagnostics = summarizeDiagnostics(diagnostics);
    report.evidenceFiles = files;
    report.finishedAt = new Date().toISOString();
    writeFileSync(join(evidenceDir, "report.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
    cdp.close();
    browser.close();
    await stopShell(options.workspace, state.child);
    note(`报告 ${join(evidenceDir, "report.json")}`);
  }
  if (report.failure) process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(/** 未预期异常按失败退出。 */ (error) => {
    process.stderr.write(`${JSON.stringify({ ok: false, error: String(error && error.message ? error.message : error) })}\n`);
    process.exitCode = 1;
  });
}
