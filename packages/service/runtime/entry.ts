import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { isRecord, validateEnvelope } from "../../contracts/common/protocol.js";
import { failure, type OperationResult } from "../../contracts/common/result.js";
import { prepareConfigRoot } from "../../collectors/windows/config-store.js";
import type { CollectorContext } from "../observations/config.js";
import { setActiveCollector } from "./collector-context.js";
import { startIngress, type Ingress } from "../observations/ingress.js";
import { MAIN_CAPABILITIES } from "../../contracts/identity/capabilities.js";
import { readTrustedContext, type TrustedContext } from "../permissions/context.js";
import { mkdirSync, writeFileSync } from "node:fs";
import { openDatabase, type ServiceDatabase } from "../storage/database.js";
import { APPROVED_SCALE, runScaleMeasurement } from "../verification/scale.js";
import { writeStartupProbe } from "../storage/probe.js";
import { dispatch, type ServiceDeps } from "./dispatch.js";
import { restoreEnabledSources } from "../sources/source.js";
import { startAgentAutoScan } from "../agents/scheduler.js";
import { startNoticeScan } from "../notifications/scheduler.js";
import { recordChange } from "../audit/audit.js";
import { startCollectorWatch, anyProject } from "../collector/renewal.js";

let deps: ServiceDeps | undefined;
let ingress: Ingress | undefined;

/** 本项目采集配置根：只在仓库外的当前用户目录下使用，不触碰 dsh 既有目录。 */
function collectorConfigBase(): string | null {
  const local = process.env.LOCALAPPDATA;
  if (!local) return null;
  return join(local, "myprojecttool", "C01", "collector-config");
}

/** 插件健康文件路径；与配置根同层，只读汇总，不改写。 */
function collectorHealthPath(): string | null {
  const local = process.env.LOCALAPPDATA;
  if (!local) return null;
  return join(local, "myprojecttool", "C01", "plugin-health.json");
}

/** 本实例数据目录指纹：写指针时带上，读侧据此拒绝别的实例的指针。 */
function dataDirectoryFingerprint(directory: string): string {
  return createHash("sha256").update(resolve(directory)).digest("hex").slice(0, 16);
}

/** 采集上下文建不起来时留一条可查原因；挂到任一可查项目，空库才留 null。 */
function recordCollectorFailure(database: ServiceDatabase, reason: string): void {
  recordChange(database, { projectId: anyProject(database), entry: "service.startup", action: "collector.prepare",
    objectType: "source", objectId: "", fromRevision: null, toRevision: null, result: "failed", reason });
}

/** 启动受限接收入口并建立本次运行的受保护配置根；失败关闭已启动的入口并只影响采集相关操作。
 *  先建配置根、再启动入口：撤销时需要用同一上下文写不可用配置，端口在监听成功后才回填。 */
async function prepareCollector(database: ServiceDatabase, helperScript: string | undefined,
  fingerprint: string): Promise<CollectorContext | null> {
  const base = collectorConfigBase();
  if (!helperScript || base === null) {
    recordCollectorFailure(database, "COLLECTOR_CONTEXT_MISSING");
    return null;
  }
  let current: CollectorContext | null = null;
  let started: Ingress | undefined;
  try {
    const roots = prepareConfigRoot(helperScript, base);
    started = await startIngress(database, /** 撤销时读取本次运行的采集上下文。 */ () => current);
    current = { ingressPort: started.port, helperScript, roots, fingerprint };
    setActiveCollector(current);
    ingress = started;
    return current;
  } catch {
    await started?.close();
    recordCollectorFailure(database, "COLLECTOR_PREPARE_FAILED");
    return null;
  }
}

/** 先停接收入口再关闭数据库，最后退出；不结束其他进程。 */
async function shutdown(): Promise<void> {
  await ingress?.close();
  deps?.database.close();
  process.exit(0);
}

/** 初始化隔离库、接收入口与派发依赖；失败只发稳定分类，不回显异常正文。 */
async function start(): Promise<void> {
  try {
    const directory = process.argv[2];
    if (!directory || !process.parentPort) throw new Error("RUNTIME_CONTEXT_INVALID");
    const database = openDatabase(directory);
    writeStartupProbe(database);
    const collector = await prepareCollector(database, process.argv[3], dataDirectoryFingerprint(directory));
    restoreEnabledSources(database, collector);
    deps = { database, collector, dataDirectory: directory, runtime: { servicePid: process.pid, nodeVersion: process.versions.node,
      electronVersion: process.versions.electron ?? "未取得" } };
    startCollectorWatch(database, collector, collectorHealthPath());
    process.parentPort.on("message", handleMessage);
    process.parentPort.postMessage({ kind: "ready", ingressPort: collector?.ingressPort ?? 0 });
    startAgentAutoScan(deps);
    startNoticeScan(database);
    if (process.argv[4]) writeScaleReport(deps, directory, process.argv[4]);
  } catch {
    process.parentPort?.postMessage({ kind: "unavailable", error: "STORAGE_UNAVAILABLE" });
  }
}

/** 规模验证入口：在真实业务进程内建立固定规模样本、测量四类查询并写出报告，然后正常退出。 */
function writeScaleReport(current: ServiceDeps, dataDirectory: string, outFile: string): void {
  const sampleRoot = join(dataDirectory, "规模样本");
  mkdirSync(sampleRoot, { recursive: true });
  const context: TrustedContext = { entry: "main-process", nativeDirectoryChoice: sampleRoot, capabilities: MAIN_CAPABILITIES };
  writeFileSync(outFile, JSON.stringify(runScaleMeasurement(current, context, APPROVED_SCALE), null, 2), "utf8");
  process.exit(0);
}

/** 未就绪或上下文不合法时返回稳定失败，不执行任何业务动作。 */
function unavailable(requestId: string): OperationResult<unknown> {
  return failure(requestId, "SERVICE_UNAVAILABLE");
}

/** 只处理本应用主进程的受限调用与自身收尾；上下文缺失或不合法一律拒绝。 */
function handleMessage(event: Electron.MessageEvent): void {
  const data: unknown = event.data;
  if (!isRecord(data)) return;
  if (data.kind === "shutdown") {
    void shutdown();
    return;
  }
  const validated = validateEnvelope(data.request);
  if (!validated.valid) {
    process.parentPort?.postMessage({ kind: "result", requestId: "", data: failure("", validated.error) });
    return;
  }
  const context = readTrustedContext(data.context);
  const result = deps === undefined || context === null
    ? unavailable(validated.request.requestId)
    : dispatch(deps, validated.request, context);
  process.parentPort?.postMessage({ kind: "result", requestId: validated.request.requestId, data: result });
}

void start();
