import { utilityProcess, type UtilityProcess } from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { isRecord } from "../../../packages/contracts/common/protocol.js";
import { failure, type OperationResult } from "../../../packages/contracts/common/result.js";
import type { ServiceCall, ServiceContext } from "./bridge/service-call.js";

interface PendingRequest {
  readonly input: ServiceCall;
  readonly resolve: (result: OperationResult<unknown>) => void;
  readonly timer: ReturnType<typeof setTimeout>;
  sent: boolean;
}

/** 主进程管理自己的真实业务子进程，只公开受限调用与自身收尾，不是通用消息桥。 */
export class ServiceClient {
  private child: UtilityProcess;
  private readonly args: readonly string[];
  private restartAttempted = false;
  private stopping = false;
  private readonly pending = new Map<string, PendingRequest>();
  private available = false;

  /** 启动包内唯一业务进程并监听安全结果；目录与固定助手路径只来自可信主进程。 */
  constructor(directory: string, helperScript: string, extra: readonly string[] = []) {
    this.args = [directory, helperScript, ...extra];
    this.child = this.spawn();
  }

  /** 启动一次业务子进程并挂上退出处理；启动与有界重启共用同一段，失败不无限拉起。 */
  private spawn(): UtilityProcess {
    const child = utilityProcess.fork(join(__dirname, "entry.cjs"), [...this.args], {
      serviceName: "MyProjectTool C01 SQLite", stdio: "pipe"
    });
    child.on("message", this.receive.bind(this));
    child.on("exit", /** 退出后按有界策略处理：同一次失败最多自动重启一次，仍失败即明确不可用。 */ () => {
      this.available = false;
      this.failPending();
      if (this.stopping || this.restartAttempted) return;
      this.restartAttempted = true;
      this.child = this.spawn();
    });
    return child;
  }

  /** 返回真实子进程 PID 供安装诊断；尚未启动时为 0，不伪造进程身份。 */
  get pid(): number {
    return this.child.pid ?? 0;
  }

  /** 子进程就绪后补投排队中的请求；单次调用不重复投递。 */
  private flushPending(): void {
    for (const item of this.pending.values()) {
      if (!item.sent) {
        item.sent = true;
        this.child.postMessage({ kind: "call", request: envelopeOf(item.input), context: item.input.context });
      }
    }
  }

  /** 通过固定操作调用业务进程；启动中排队等待就绪，五秒超时返回不可用，不回显底层异常。 */
  call(input: ServiceCall): Promise<OperationResult<unknown>> {
    if (this.stopping) return Promise.resolve(failure(input.requestId, "SERVICE_UNAVAILABLE"));
    return new Promise(/** 保存本笔等待结果并投递受限请求，超时删除等待项。 */ (resolve) => {
      const timer = setTimeout(/** 有界等待，超时不宣称后台已成功返回。 */ () => {
        this.pending.delete(input.requestId);
        resolve(failure(input.requestId, "SERVICE_UNAVAILABLE"));
      }, 5000);
      const entry: PendingRequest = { input, resolve, timer, sent: this.available };
      this.pending.set(input.requestId, entry);
      if (this.available) {
        this.child.postMessage({ kind: "call", request: envelopeOf(input), context: input.context });
      }
    });
  }

  /** 由主进程自身发起的固定状态读取；自行生成请求编号，不接受页面参数。 */
  getStatus(context: ServiceContext): Promise<OperationResult<unknown>> {
    return this.call({ requestId: randomUUID(), method: "system.getStatus", params: {}, expectedRevision: null, context });
  }

  /** 解析自有子进程的白名单结果；不让未知消息被当作保存或运行成功。 */
  private receive(message: unknown): void {
    if (!isRecord(message)) return;
    if (message.kind === "ready") {
      this.available = true;
      this.flushPending();
      return;
    }
    if (message.kind === "unavailable") {
      this.available = false;
      this.failPending();
      return;
    }
    if (typeof message.requestId !== "string") return;
    const pending = this.pending.get(message.requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(message.requestId);
    if (message.kind === "result" && isRecord(message.data)) {
      pending.resolve(message.data as unknown as OperationResult<unknown>);
    } else {
      pending.resolve(failure(message.requestId, "SERVICE_UNAVAILABLE"));
    }
  }

  /** 子进程不可用时结束本应用等待，不把未取得的结果写成成功。 */
  private failPending(): void {
    for (const [requestId, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.resolve(failure(requestId, "SERVICE_UNAVAILABLE"));
    }
    this.pending.clear();
  }

  /** 请求本应用自己的业务进程关闭数据库；两秒后只清理该子进程，不结束其他软件。 */
  stop(): Promise<void> {
    this.stopping = true;
    this.available = false;
    this.failPending();
    return new Promise(/** 等待自己的业务子进程退出，超时仅终止本实例。 */ (resolve) => {
      const timer = setTimeout(/** 本实例已无回执时执行有界自身清理。 */ () => {
        this.child.kill();
        resolve();
      }, 2000);
      this.child.once("exit", /** 自身关闭完成后取消等待并返回。 */ () => {
        clearTimeout(timer);
        resolve();
      });
      this.child.postMessage({ kind: "shutdown" });
    });
  }
}

/** 组装发往业务进程的请求信封；没有修订时不写入该字段。 */
function envelopeOf(input: ServiceCall): Record<string, unknown> {
  const request: Record<string, unknown> = { protocolVersion: "C01/1", requestId: input.requestId,
    method: input.method, params: input.params };
  if (input.expectedRevision !== null) request.expectedRevision = input.expectedRevision;
  return request;
}
