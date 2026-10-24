import type { Method } from "../../../../packages/contracts/common/protocol.js";
import type { OperationResult } from "../../../../packages/contracts/common/result.js";

/** 主进程附带的可信上下文；只由本应用主进程写入，页面无法构造或改写。 */
export interface ServiceContext {
  readonly entry: string;
  readonly nativeDirectoryChoice: string | null;
  readonly capabilities: readonly string[];
}

/** 一次受限调用的输入；请求编号与参数来自页面信封，上下文来自主进程。 */
export interface ServiceCall {
  readonly requestId: string;
  readonly method: Method;
  readonly params: Readonly<Record<string, unknown>>;
  readonly expectedRevision: number | null;
  readonly context: ServiceContext;
}

/** 业务进程调用面；路由只要求能把一次受限调用交给业务进程，便于用受控替身检查。 */
export interface ServiceInvoker {
  /** 提交一次受限调用并返回已确认结果。 */
  call(input: ServiceCall): Promise<OperationResult<unknown>>;
}
