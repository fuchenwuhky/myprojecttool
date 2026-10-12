import { isRecord, validateEnvelope } from "../../contracts/common/protocol.js";
import { failure, type OperationResult } from "../../contracts/common/result.js";
import { readTrustedContext } from "../permissions/context.js";
import { openDatabase } from "../storage/database.js";
import { writeStartupProbe } from "../storage/probe.js";
import { dispatch, type ServiceDeps } from "./dispatch.js";

let deps: ServiceDeps | undefined;

/** 初始化固定隔离库、写入本次启动探针并准备派发依赖；失败只发稳定分类。 */
function start(): void {
  try {
    const directory = process.argv[2];
    if (!directory || !process.parentPort) throw new Error("RUNTIME_CONTEXT_INVALID");
    const database = openDatabase(directory);
    writeStartupProbe(database);
    deps = { database, runtime: { servicePid: process.pid, nodeVersion: process.versions.node,
      electronVersion: process.versions.electron ?? "未取得" } };
    process.parentPort.on("message", handleMessage);
    process.parentPort.postMessage({ kind: "ready" });
  } catch {
    process.parentPort?.postMessage({ kind: "unavailable", error: "STORAGE_UNAVAILABLE" });
  }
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
    deps?.database.close();
    process.exit(0);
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

start();
