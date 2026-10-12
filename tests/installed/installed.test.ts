import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { latestVersion } from "../../packages/service/storage/migrations/index.js";

const programName = "MyProjectToolC01Internal";
const harnessImageName = "DeepSeek Harness.exe";
const reportFile = "installed-check.json";

/** 页面应当且只能看到的已批准入口；本清单独立于实现书写，用于核对实际暴露面。 */
const expectedSurface = ["bindRun", "chooseProjectDirectory", "endAssignment", "getOperationResult", "getStatus",
  "listAssignments", "listAudit", "listObservations", "listRoles", "listTasks", "readPlan", "readProject", "readRun",
  "readSources", "registerSource", "saveAssignment", "savePlanRevision", "saveProject", "saveRole", "saveTask",
  "setSourceEnabled"];

/** 定位实际安装的可执行文件；未安装时明确失败，不用开发目录产物替代。 */
function installedExecutable(): string {
  const override = process.env.C01_INSTALLED_EXE;
  if (override) {
    if (!existsSync(override)) throw new Error(`指定的已安装程序不存在：${override}`);
    return override;
  }
  const local = process.env.LOCALAPPDATA;
  if (!local) throw new Error("未取得 LOCALAPPDATA，无法定位当前用户安装位置");
  const root = join(local, programName);
  if (!existsSync(root)) throw new Error(`未找到已安装的 ${programName}，请先按 S03 流程真实安装内部包`);
  const versions = readdirSync(root).filter(/** 只接受安装器生成的版本目录。 */ (name) => name.startsWith("app-")).sort();
  const latest = versions[versions.length - 1];
  if (!latest) throw new Error("安装目录中没有 app-* 版本目录");
  const executable = join(root, latest, `${programName}.exe`);
  if (!existsSync(executable)) throw new Error("安装目录中缺少主程序可执行文件");
  return executable;
}

/** 定位安装产物写入的证明根；缺少系统变量时明确失败，不退回相对路径。 */
function evidenceRoot(): string {
  const appData = process.env.APPDATA;
  if (!appData) throw new Error("未取得 APPDATA，无法定位安装产物的证明目录");
  return join(appData, "myprojecttool C01 内部验证", "C01 验证记录");
}

/** 按映像名读取进程编号；只做只读查询，不结束任何进程。 */
function imagePids(imageName: string): number[] {
  const output = execFileSync("tasklist", ["/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
  const pids: number[] = [];
  for (const line of output.split(/\r?\n/)) {
    const match = /^"([^"]+)","(\d+)"/.exec(line);
    if (match && match[1] === imageName) pids.push(Number(match[2]));
  }
  return pids.sort(/** 便于逐项比较两次取样。 */ (left, right) => left - right);
}

/** 构造固定内部验证的启动环境：移除施工宿主注入的 Electron 运行方式变量，还原普通用户环境。 */
function verificationEnvironment(): NodeJS.ProcessEnv {
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  return environment;
}

/** 读取本次运行新产生的证明目录；没有唯一新目录即失败，不沿用旧结果。 */
function runInstalled(executable: string, root: string): Record<string, unknown> {
  const before = new Set(existsSync(root) ? readdirSync(root) : []);
  const execution = spawnSync(executable, ["--c01-verify"], { encoding: "utf8", windowsHide: true, timeout: 180000,
    env: verificationEnvironment() });
  if (execution.error) throw new Error(`启动已安装软件失败：${(execution.error as NodeJS.ErrnoException).code ?? "UNKNOWN"}`);
  if (execution.status !== 0) throw new Error(`已安装软件验证模式退出码为 ${String(execution.status)}`);
  const created = readdirSync(root).filter(/** 只认本次新增的证明目录。 */ (name) => !before.has(name));
  if (created.length !== 1) throw new Error(`本次运行没有产生唯一证明目录（实际 ${created.length} 个）`);
  return JSON.parse(readFileSync(join(root, created[0] as string, reportFile), "utf8")) as Record<string, unknown>;
}

/** 从证明中读取一个必须存在的字段；缺失即失败，不用默认值补成通过。 */
function required(report: Record<string, unknown>, key: string): unknown {
  if (!(key in report)) throw new Error(`证明缺少字段：${key}`);
  return report[key];
}

/** 核对单次运行证明中的实际运行时、结构版本与独立业务进程事实。 */
function assertRuntimeFacts(report: Record<string, unknown>): void {
  assert.equal(required(report, "passed"), true);
  assert.equal(required(report, "packaged"), true);
  assert.match(String(required(report, "electronVersion")), /^44\.7\.0/);
  assert.match(String(required(report, "sqliteVersion")), /^\d+\.\d+/);
  assert.equal(required(report, "schemaVersion"), latestVersion());
  assert.equal(required(report, "mainNodeVersion"), required(report, "serviceNodeVersion"));
  assert.match(String(required(report, "mainNodeVersion")), /^\d+\.\d+\.\d+$/);
  assert.notEqual(required(report, "servicePid"), required(report, "mainPid"));
  assert.match(String(required(report, "pageUrl")), /app\.asar/);
  assert.match(String(required(report, "installPath")), new RegExp(`${programName}\\\\app-`));
}

/** 核对受限桥暴露面、页面无 Node 能力、新窗口拒绝三项边界结果。 */
function assertBridgeFacts(report: Record<string, unknown>): void {
  assert.deepEqual(required(report, "bridgeSurface"), expectedSurface);
  assert.deepEqual(Object.values(required(report, "pageNodeGlobals") as Record<string, string>),
    ["undefined", "undefined", "undefined", "undefined"]);
  assert.equal(required(report, "windowOpenResult"), "null");
}

/** 核对单实例让位、关窗入托盘与隐藏期间后台仍可读的事实。 */
function assertLifecycleFacts(report: Record<string, unknown>): void {
  const single = required(report, "singleInstance") as Record<string, unknown>;
  assert.equal(single.secondInstanceExitCode, 0);
  assert.equal(single.probeCountAfter, single.probeCountBefore);
  assert.equal((required(report, "trayAndReopen") as Record<string, unknown>).hiddenServiceReadable, true);
}

/** 核对包内建立的最小合法对象与关系摘要：类型、计数、来源状态与绑定性质。 */
function assertObjectFacts(report: Record<string, unknown>): Record<string, unknown> {
  const flow = required(report, "objectFlow") as Record<string, unknown>;
  assert.equal(flow.mode === "created" || flow.mode === "reused", true);
  assert.equal(flow.failedStep, null);
  assert.equal(flow.enterpriseState, "not_applicable");
  assert.equal(flow.cycleCount, 1);
  assert.equal(flow.taskCount, 2);
  assert.equal(flow.dependencyCount, 1);
  assert.equal(flow.roleCount, 1);
  assert.equal(flow.assignmentCount, 1);
  assert.equal(flow.sourceCount, 1);
  assert.equal(flow.sourceState, "unverified");
  assert.equal(flow.sourceEnabled, true);
  assert.equal(flow.planRevisionNumber, 1);
  assert.equal(flow.planStageCount, 3);
  assert.match(String(flow.planContentHash), /^[0-9a-f]{64}$/);
  assert.equal(flow.sessionCheck, "declared");
  assert.equal(flow.observationCount, 0);
  assert.equal(Number(flow.auditCount) > 0, true);
  assert.match(String(flow.projectId), /^[0-9a-f-]{36}$/);
  return flow;
}

test("已安装软件在真实包内建立最小合法对象并跨进程重开读回", /** 验证安装产物中的实际运行时、受限桥、边界与对象关系。 */ () => {
  const executable = installedExecutable();
  const root = evidenceRoot();
  const running = imagePids(`${programName}.exe`);
  assert.deepEqual(running, [], `安装的软件已在运行（PID ${running.join(",")}），请先通过托盘彻底退出再验证`);
  const harnessBefore = imagePids(harnessImageName);
  const first = runInstalled(executable, root);
  assertRuntimeFacts(first);
  assertBridgeFacts(first);
  assertLifecycleFacts(first);
  const firstFlow = assertObjectFacts(first);
  const second = runInstalled(executable, root);
  const secondFlow = assertObjectFacts(second);
  assert.equal(secondFlow.projectId, firstFlow.projectId);
  assert.equal(secondFlow.planContentHash, firstFlow.planContentHash);
  assert.equal(secondFlow.runId, firstFlow.runId);
  assert.equal(secondFlow.bindingCount, Number(firstFlow.bindingCount) + 1);
  assert.equal(Number(second.savedProbeCount), Number(first.savedProbeCount) + 1);
  assert.equal(second.oldestProbeTime, first.oldestProbeTime);
  const harnessAfter = imagePids(harnessImageName);
  assert.deepEqual(harnessBefore.filter(/** 退出本应用不得结束任何既有 dsh 进程。 */ (pid) => !harnessAfter.includes(pid)), [],
    "退出本应用后既有 dsh 进程消失，说明误停了其他工具");
});
