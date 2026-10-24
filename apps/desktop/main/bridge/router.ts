import { DIAGNOSTIC_CAPABILITIES } from "../../../../packages/contracts/identity/capabilities.js";
import { validateEnvelope } from "../../../../packages/contracts/common/protocol.js";
import { failure, type OperationResult } from "../../../../packages/contracts/common/result.js";
import type { ServiceInvoker } from "./service-call.js";

/** 一次 IPC 调用的实际来源证据；由主进程按真实窗口、框架和 URL 填写，页面不能自报身份。 */
export interface CallerEvidence {
  readonly sameWebContents: boolean;
  readonly mainFrame: boolean;
  readonly packagedUrl: boolean;
}

/** 目录选择结果：不适用、用户取消或已选择三种情况明确区分。 */
export interface DirectoryChoice {
  readonly applicable: boolean;
  readonly path: string | null;
}

/** 三项证据全部成立才算可信调用；缺少窗口、主框架或包内 URL 时不产生信任。 */
export function isTrustedCaller(evidence: CallerEvidence): boolean {
  return evidence.sameWebContents && evidence.mainFrame && evidence.packagedUrl;
}

/** 校验来源与信封后把调用连同主进程上下文转交业务进程；拒绝时不产生任何调用。 */
export function routeRequest(evidence: CallerEvidence, request: unknown, choice: DirectoryChoice, service: ServiceInvoker): Promise<OperationResult<unknown>> {
  if (!isTrustedCaller(evidence)) return Promise.resolve(failure("", "PERMISSION_DENIED"));
  const validated = validateEnvelope(request);
  if (!validated.valid) return Promise.resolve(failure("", validated.error));
  return service.call({ requestId: validated.request.requestId, method: validated.request.method,
    params: validated.request.params, expectedRevision: validated.request.expectedRevision ?? null,
    context: { entry: "diagnostic-window", nativeDirectoryChoice: choice.applicable ? choice.path : null,
      capabilities: DIAGNOSTIC_CAPABILITIES } });
}
