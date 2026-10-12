import { isTrustedCaller, routeRequest, type CallerEvidence, type StatusProvider } from "../../apps/desktop/main/bridge/router.js";
import { PROTOCOL_VERSION } from "../../packages/contracts/common/protocol.js";
import type { StatusResult, SystemStatus } from "../../packages/contracts/common/status.js";

const requestId = "00000000-0000-4000-8000-000000000002";
const trusted: CallerEvidence = { sameWebContents: true, mainFrame: true, packagedUrl: true };
const status: SystemStatus = { protocolVersion: PROTOCOL_VERSION, servicePid: 4242, nodeVersion: "24.21.0",
  electronVersion: "44.7.0", sqliteVersion: "3.53.4", schemaVersion: 1, savedProbeCount: 1,
  oldestProbeTime: "2026-10-12T00:00:00.000Z", receivedAt: "2026-10-12T00:00:01.000Z" };

/** 受控业务替身：只记录被调用的请求编号并返回固定状态，不执行真实保存或进程操作。 */
function providerStub(calls: string[]): StatusProvider {
  return { getStatus: /** 记录调用并返回固定只读状态。 */ (id: string) => {
    calls.push(id);
    return Promise.resolve({ ok: true, requestId: id, data: status });
  } };
}

/** 构造一个字段完整的请求信封，便于逐项替换单个字段做反例。 */
function envelope(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { protocolVersion: PROTOCOL_VERSION, requestId, method: "system.getStatus", params: {}, ...overrides };
}

/** 校验可信窗口的固定状态请求被转交业务服务并原样返回真实结果。 */
async function routesTrustedStatus(): Promise<void> {
  const calls: string[] = [];
  const result: StatusResult = await routeRequest(trusted, envelope(), providerStub(calls));
  if (!result.ok || result.data.servicePid !== status.servicePid) throw new Error("可信请求未被转交或结果被改写");
  if (calls.length !== 1 || calls[0] !== requestId) throw new Error("业务服务调用次数或编号不符");
}

/** 校验缺少窗口、主框架或包内 URL 任一证据时都拒绝，且不调用业务服务。 */
async function rejectsForgedCallers(): Promise<void> {
  const forged: CallerEvidence[] = [
    { ...trusted, sameWebContents: false }, { ...trusted, mainFrame: false }, { ...trusted, packagedUrl: false },
    { sameWebContents: false, mainFrame: false, packagedUrl: false }
  ];
  for (const evidence of forged) {
    if (isTrustedCaller(evidence)) throw new Error("伪造来源被判为可信");
    const calls: string[] = [];
    const result = await routeRequest(evidence, envelope(), providerStub(calls));
    if (result.ok || result.error !== "PERMISSION_DENIED") throw new Error("伪造来源未返回权限拒绝");
    if (calls.length !== 0) throw new Error("伪造来源仍调用了业务服务");
  }
}

/** 校验未公开操作、错误协议和伪造身份字段都被拒绝且不调用业务服务。 */
async function rejectsUnapprovedRequests(): Promise<void> {
  const invalid = [envelope({ method: "project.save" }), envelope({ method: "system.exec" }),
    envelope({ protocolVersion: "C00/1" }), envelope({ role: "owner" }), envelope({ params: [] }),
    envelope({ requestId: "unknown" }), envelope({ expectedRevision: -1 })];
  for (const input of invalid) {
    const calls: string[] = [];
    const result = await routeRequest(trusted, input, providerStub(calls));
    if (result.ok) throw new Error("未批准请求被放行");
    if (calls.length !== 0) throw new Error("未批准请求仍调用了业务服务");
  }
}

/** 校验拒绝结果只含稳定字段和直白说明，不回显原始输入内容。 */
async function denialDoesNotEchoInput(): Promise<void> {
  const result = await routeRequest(trusted, envelope({ method: "system.exec" }), providerStub([]));
  if (result.ok) throw new Error("未公开操作被放行");
  const keys = Object.keys(result).sort();
  if (JSON.stringify(keys) !== JSON.stringify(["error", "message", "ok", "requestId"])) throw new Error("拒绝结果携带额外字段");
  if (JSON.stringify(result).includes("system.exec") || JSON.stringify(result).includes("exec")) throw new Error("拒绝结果回显了原始输入");
}

export const cases = [
  { name: "可信窗口的固定状态请求被真实转交", run: routesTrustedStatus },
  { name: "伪造窗口、框架和包外来源均被拒绝", run: rejectsForgedCallers },
  { name: "未公开操作、旧协议和伪造身份被拒绝", run: rejectsUnapprovedRequests },
  { name: "拒绝结果不回显原始输入", run: denialDoesNotEchoInput }
];
