import { isTrustedCaller, routeRequest, type CallerEvidence, type DirectoryChoice } from "../../apps/desktop/main/bridge/router.js";
import type { ServiceCall, ServiceInvoker } from "../../apps/desktop/main/bridge/service-call.js";
import { PROTOCOL_VERSION } from "../../packages/contracts/common/protocol.js";
import { failure, success, type OperationResult } from "../../packages/contracts/common/result.js";

const requestId = "00000000-0000-4000-8000-000000000002";
const trusted: CallerEvidence = { sameWebContents: true, mainFrame: true, packagedUrl: true };
const notApplicable: DirectoryChoice = { applicable: false, path: null };

/** 构造一个字段完整的请求信封，便于逐项替换单个字段做反例。 */
function envelope(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { protocolVersion: PROTOCOL_VERSION, requestId, method: "system.getStatus", params: {}, ...overrides };
}

/** 受控业务替身：记录实际收到的调用并返回固定结果，不启动业务进程。 */
function invokerStub(calls: ServiceCall[]): ServiceInvoker {
  return { call: /** 记录调用并返回固定只读结果。 */ (input: ServiceCall) => {
    calls.push(input);
    return Promise.resolve(success(input.requestId, null, null, { received: input.method }));
  } };
}

/** 校验可信窗口的请求被原样转交：请求编号、方法、参数与主进程上下文都不被改写。 */
async function forwardsTrustedRequest(): Promise<void> {
  const calls: ServiceCall[] = [];
  const result = await routeRequest(trusted, envelope({ params: { limit: 5 } }), notApplicable, invokerStub(calls));
  if (!result.ok || calls.length !== 1) throw new Error("可信请求未被转交");
  const call = calls[0] as ServiceCall;
  if (call.requestId !== requestId || call.method !== "system.getStatus") throw new Error("请求编号或方法被改写");
  if (call.params.limit !== 5 || call.context.entry !== "diagnostic-window") throw new Error("参数或入口上下文被改写");
  if (call.context.nativeDirectoryChoice !== null) throw new Error("非目录选择操作不应携带目录路径");
  if (!call.context.capabilities.includes("edit") || call.context.capabilities.includes("manage")) {
    throw new Error("主进程能力位与入口约定不一致");
  }
}

/** 校验目录选择结果只在适用时附带，取消时明确为 null。 */
async function forwardsDirectoryChoice(): Promise<void> {
  const calls: ServiceCall[] = [];
  const chosen: DirectoryChoice = { applicable: true, path: "C:\\受控 目录" };
  await routeRequest(trusted, envelope({ method: "system.chooseProjectDirectory" }), chosen, invokerStub(calls));
  if (calls[0]?.context.nativeDirectoryChoice !== "C:\\受控 目录") throw new Error("已选择的目录未被附带");
  const cancelled: ServiceCall[] = [];
  await routeRequest(trusted, envelope({ method: "system.chooseProjectDirectory" }),
    { applicable: true, path: null }, invokerStub(cancelled));
  if (cancelled[0]?.context.nativeDirectoryChoice !== null) throw new Error("取消选择时应为 null");
}

/** 校验缺少窗口、主框架或包内 URL 任一证据时都拒绝，且不调用业务进程。 */
async function rejectsForgedCallers(): Promise<void> {
  const forged: CallerEvidence[] = [
    { ...trusted, sameWebContents: false }, { ...trusted, mainFrame: false }, { ...trusted, packagedUrl: false },
    { sameWebContents: false, mainFrame: false, packagedUrl: false }
  ];
  for (const evidence of forged) {
    if (isTrustedCaller(evidence)) throw new Error("伪造来源被判为可信");
    const calls: ServiceCall[] = [];
    const result = await routeRequest(evidence, envelope(), notApplicable, invokerStub(calls));
    if (result.ok || result.error !== "PERMISSION_DENIED") throw new Error("伪造来源未返回权限拒绝");
    if (calls.length !== 0) throw new Error("伪造来源仍调用了业务进程");
  }
}

/** 校验未登记方法、错误协议、伪造身份字段和非法修订都被拒绝且不调用业务进程。 */
async function rejectsUnapprovedRequests(): Promise<void> {
  const invalid = [envelope({ method: "system.exec" }), envelope({ protocolVersion: "C01/1" }),
    envelope({ role: "owner" }), envelope({ params: [] }), envelope({ requestId: "unknown" }),
    envelope({ expectedRevision: -1 })];
  for (const input of invalid) {
    const calls: ServiceCall[] = [];
    const result = await routeRequest(trusted, input, notApplicable, invokerStub(calls));
    if (result.ok) throw new Error("未批准请求被放行");
    if (calls.length !== 0) throw new Error("未批准请求仍调用了业务进程");
  }
}

/** 校验业务进程返回的失败结果被原样带回，不额外包装成成功。 */
async function keepsServiceFailure(): Promise<void> {
  const service: ServiceInvoker = { call: /** 返回固定失败结果。 */ (input: ServiceCall) => Promise.resolve(failure(input.requestId, "STORAGE_UNAVAILABLE")) };
  const result: OperationResult<unknown> = await routeRequest(trusted, envelope(), notApplicable, service);
  if (result.ok || result.error !== "STORAGE_UNAVAILABLE") throw new Error("业务失败被改写");
}

/** 校验拒绝结果只含稳定字段和直白说明，不回显原始输入内容。 */
async function denialDoesNotEchoInput(): Promise<void> {
  const result = await routeRequest(trusted, envelope({ method: "system.exec" }), notApplicable, invokerStub([]));
  if (result.ok) throw new Error("未登记方法被放行");
  const keys = Object.keys(result).sort();
  if (JSON.stringify(keys) !== JSON.stringify(["confirmedAt", "error", "impact", "message", "nextStep", "ok", "requestId", "retryable"])) {
    throw new Error("拒绝结果字段与约定不一致");
  }
  if (JSON.stringify(result).includes("system.exec")) throw new Error("拒绝结果回显了原始输入");
}

export const cases = [
  { name: "可信窗口请求被原样转交并附带主进程上下文", run: forwardsTrustedRequest },
  { name: "目录选择结果只在适用时附带", run: forwardsDirectoryChoice },
  { name: "伪造窗口、框架和包外来源均被拒绝", run: rejectsForgedCallers },
  { name: "未登记方法、旧协议和伪造身份被拒绝", run: rejectsUnapprovedRequests },
  { name: "业务进程失败结果被原样带回", run: keepsServiceFailure },
  { name: "拒绝结果不回显原始输入", run: denialDoesNotEchoInput }
];
