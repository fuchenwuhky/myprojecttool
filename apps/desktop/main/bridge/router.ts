import { validateEnvelope } from '../../../../packages/contracts/common/protocol.js';
import type { StatusResult } from '../../../../packages/contracts/common/status.js';

/** 一次 IPC 调用的实际来源证据；由主进程按真实窗口、框架和 URL 填写，页面不能自报身份。 */
export interface CallerEvidence {
  readonly sameWebContents: boolean;
  readonly mainFrame: boolean;
  readonly packagedUrl: boolean;
}

/** 只公开固定状态读取的最小业务入口；不接受页面传入的路径、SQL、命令或身份。 */
export interface StatusProvider {
  getStatus(requestId: string): Promise<StatusResult>;
}

/** 把稳定错误编号转成直白中文；不附带原始输入、异常或堆栈。 */
function messageFor(error: string): string {
  if (error === 'PERMISSION_DENIED') return '此内部诊断只接受随安装包交付的可信窗口调用。';
  if (error === 'UNSUPPORTED_VERSION') return '接口版本与后台不一致，请使用同一版本重新打开。';
  return '内部诊断当前只公开固定状态读取，未公开该操作。';
}

/** 返回稳定拒绝结果，供页面显示明确事实而不是假成功。 */
function denied(requestId: string, error: string): StatusResult {
  return { ok: false, requestId, error, message: messageFor(error) };
}

/** 三项证据全部成立才算可信调用；缺少窗口、主框架或包内 URL 时不产生信任。 */
export function isTrustedCaller(evidence: CallerEvidence): boolean {
  return evidence.sameWebContents && evidence.mainFrame && evidence.packagedUrl;
}

/** 校验来源与信封后只转交白名单操作；其余调用一律拒绝，不落任何业务写入。 */
export function routeRequest(evidence: CallerEvidence, request: unknown, provider: StatusProvider): Promise<StatusResult> {
  if (!isTrustedCaller(evidence)) return Promise.resolve(denied('', 'PERMISSION_DENIED'));
  const validated = validateEnvelope(request);
  if (!validated.valid) return Promise.resolve(denied('', validated.error));
  if (validated.request.method !== 'system.getStatus') {
    return Promise.resolve(denied(validated.request.requestId, 'INVALID_INPUT'));
  }
  return provider.getStatus(validated.request.requestId);
}
