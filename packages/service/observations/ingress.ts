import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { isRecord } from "../../contracts/common/protocol.js";
import { OperationError } from "../../contracts/common/result.js";
import { OBSERVATION_KINDS, OBSERVATION_MAX_BYTES, OBSERVATION_SUMMARY_MAX, SESSION_REF_MAX,
  type ObservationKind } from "../../contracts/observation/observation.js";
import type { ServiceDatabase } from "../storage/database.js";
import { isProjectGrantValid } from "../permissions/scope.js";
import { revokeSourcesWithoutGrant } from "../sources/revocation.js";
import type { CollectorContext } from "./config.js";
import { activeCollector } from "../runtime/collector-context.js";
import { acceptCandidate, type CandidateInput } from "./discovery.js";
import { verifyIdentity } from "./identity.js";
import { storeObservation, type ObservationInput } from "./observation.js";

const protocolVersion = "C01/1";
const observationPath = "/v1/observation";
const candidatePath = "/v1/session-candidate";
const identityHeader = "x-c01-source-identity";
const requestTimeoutMs = 2000;

/** 观察提交允许出现的字段；出现其他字段一律拒绝，不忽略未知内容。 */
const allowedFields = ["protocolVersion", "sourceId", "kind", "eventSequence", "occurredAt", "summary", "sessionRef",
  "bindingVersion"];

/** 候选会话提交允许出现的字段；出现其他字段一律拒绝。 */
const candidateFields = ["protocolVersion", "sourceId", "sessionRef", "normalizedCwd", "createdAt", "origin"];

/** 已启动的接收入口；端口动态分配，只绑定本机回环地址。 */
export interface Ingress {
  readonly port: number;
  /** 停止接收并关闭已有连接；不结束其他进程。 */
  close(): Promise<void>;
}

/** 一次边界拒绝：HTTP 状态与稳定错误编号，不含任何输入内容。 */
interface Rejection {
  readonly status: number;
  readonly error: string;
}

/** 发送一条只含稳定编号的 JSON 响应；不输出输入、异常或堆栈。 */
function respond(response: ServerResponse, status: number, body: Record<string, unknown>): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, { "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload), "cache-control": "no-store" });
  response.end(payload);
}

/** 校验方法与路径：只接受观察提交与候选会话两个入口，其他路径按未找到处理。 */
function routeOf(request: IncomingMessage): "observation" | "candidate" | null {
  if (request.url === observationPath) return "observation";
  if (request.url === candidatePath) return "candidate";
  return null;
}

/** 校验网页来源、内容类型与声明长度；带 Origin 的页面请求与超限都在读取正文前拒绝。 */
function checkEnvelope(request: IncomingMessage): Rejection | null {
  if (request.headers.origin !== undefined) return { status: 403, error: "PERMISSION_DENIED" };
  const contentType = request.headers["content-type"] ?? "";
  if (!contentType.startsWith("application/json")) return { status: 415, error: "INVALID_INPUT" };
  const declared = Number(request.headers["content-length"] ?? "0");
  if (Number.isFinite(declared) && declared > OBSERVATION_MAX_BYTES) return { status: 413, error: "LIMIT_EXCEEDED" };
  return null;
}

/** 读取请求体：超过上限即丢弃后续内容并只保留计数，既不保存非法负载也能回复明确结果。 */
function readBody(request: IncomingMessage, limit: number): Promise<string | null> {
  return new Promise(/** 逐块累计实际字节数，超限后不再保留内容。 */ (resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let overflowed = false;
    request.on("data", /** 超限后只继续读完以便回复，不再累积内容。 */ (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        overflowed = true;
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", /** 正常结束时按是否超限返回文本或空。 */ () => resolve(overflowed ? null : Buffer.concat(chunks).toString("utf8")));
    request.on("error", /** 读取失败按不可用处理。 */ () => resolve(null));
  });
}

/** 解析请求体；不是 JSON 时返回 null，不把文本当对象使用。 */
function parseJson(body: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

/** 判断必填文本字段：类型正确且长度在范围内。 */
function isText(value: unknown, maxLength: number): boolean {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength;
}

/** 判断事件种类是否为已登记取值。 */
function isKind(value: unknown): value is ObservationKind {
  return typeof value === "string" && (OBSERVATION_KINDS as readonly string[]).includes(value);
}

/** 判断事件顺序：缺失或 null 合法，否则必须是非负安全整数。 */
function isSequence(value: unknown): boolean {
  return value === undefined || value === null || (Number.isSafeInteger(value) && (value as number) >= 0);
}

/** 判断发生时间：缺失或 null 合法，否则必须是 ISO 8601 UTC 时间字符串。 */
function isTimestamp(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  return isRequiredTimestamp(value);
}

/** 判断绑定版本：缺失或 null 合法，否则必须同时给出运行与绑定编号。 */
function isBindingVersion(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (!isRecord(value)) return false;
  return isText(value.runId, 64) && isText(value.bindingId, 64);
}

/** 把可选字段统一成 null 或原值；类型已在校验阶段确认。 */
function orNull<T>(value: unknown): T | null {
  return value === undefined || value === null ? null : value as T;
}

/** 接收端白名单摘要格式：只接受投影定义的有限格式，不接收自由文本或原始正文。
 *  按 DEC-20261017-003，接收端必须自己检查内容，不能只依赖插件过滤。 */
const summaryPatterns: readonly RegExp[] = [
  /^会话开始$/,
  /^等待说明（人工来源）$/,
  /^工具活动（类别 (read|search|edit|shell|other)）(，结果异常)?$/
];

/** 判断摘要是否属于白名单格式；非白名单一律拒绝，避免原始正文进入存储。 */
function isWhitelistedSummary(value: unknown): boolean {
  return typeof value === "string"
    && summaryPatterns.some(/** 命中任一白名单格式即接受。 */ (pattern) => pattern.test(value));
}

/** 判断三个必填文本字段是否都在长度范围内，且摘要属于接收端白名单格式。 */
function hasRequiredText(value: Record<string, unknown>): boolean {
  return isText(value.sourceId, 64) && isText(value.summary, OBSERVATION_SUMMARY_MAX) && isText(value.sessionRef, SESSION_REF_MAX)
    && isWhitelistedSummary(value.summary);
}

/** 判断提交只含给定白名单字段；多出任何字段都拒绝，不忽略未知内容。 */
function hasOnlyFields(value: Record<string, unknown>, fields: readonly string[]): boolean {
  return Object.keys(value).every(/** 只接受已登记字段。 */ (key) => fields.includes(key));
}

/** 判断必填发生时间：必须是 ISO 8601 UTC 时间字符串。 */
function isRequiredTimestamp(value: unknown): boolean {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value);
}

/** 校验提交形状：字段集合、协议版本、事件种类、顺序、时间、摘要与会话引用都在白名单内。 */
function readSubmission(value: unknown): ObservationInput | null {
  if (!isRecord(value)) return null;
  if (!hasOnlyFields(value, allowedFields)) return null;
  if (value.protocolVersion !== protocolVersion) return null;
  if (!isKind(value.kind)) return null;
  if (!hasRequiredText(value)) return null;
  if (!isSequence(value.eventSequence) || !isTimestamp(value.occurredAt) || !isBindingVersion(value.bindingVersion)) return null;
  return { sourceId: value.sourceId as string, kind: value.kind, eventSequence: orNull<number>(value.eventSequence),
    occurredAt: orNull<string>(value.occurredAt), summary: value.summary as string,
    sessionRef: value.sessionRef as string, bindingVersion: orNull<ObservationInput["bindingVersion"]>(value.bindingVersion) };
}

/** 读取身份头；缺失或长度异常返回 null，身份不写入 URL、日志或响应。 */
function readIdentityHeader(request: IncomingMessage): string | null {
  const value = request.headers[identityHeader];
  if (typeof value !== "string" || value.length < 43 || value.length > 128) return null;
  return value;
}

/** 读取提交中的来源编号；缺失或形状不符返回 null，用于身份核验前的定位。 */
function readSourceId(value: unknown): string | null {
  if (!isRecord(value)) return null;
  return isText(value.sourceId, 64) ? value.sourceId as string : null;
}

/** 校验候选会话提交：字段集合、协议版本、会话编号、规范化目录、创建时间与来源性质。 */
function readCandidate(value: unknown): CandidateInput | null {
  if (!isRecord(value)) return null;
  if (!hasOnlyFields(value, candidateFields)) return null;
  if (value.protocolVersion !== protocolVersion) return null;
  if (!isText(value.sourceId, 64) || !isText(value.sessionRef, SESSION_REF_MAX) || !isText(value.normalizedCwd, 512)) return null;
  if (!isRequiredTimestamp(value.createdAt)) return null;
  if (typeof value.origin !== "string") return null;
  return { sourceId: value.sourceId as string, sessionRef: value.sessionRef as string,
    normalizedCwd: value.normalizedCwd as string, createdAt: value.createdAt as string, origin: value.origin };
}

/** 把稳定错误编号映射成 HTTP 状态；不改变编号本身。 */
function statusOf(code: string): number {
  if (code === "INVALID_INPUT") return 400;
  if (code === "LIMIT_EXCEEDED") return 413;
  if (code === "STORAGE_UNAVAILABLE" || code === "SERVICE_UNAVAILABLE") return 503;
  return 403;
}

/** 校验并保存一条观察；失败只回稳定编号，不回显输入。 */
function acceptObservation(database: ServiceDatabase, parsed: unknown, response: ServerResponse): void {
  const submission = readSubmission(parsed);
  if (!submission) {
    respond(response, 400, { ok: false, error: "INVALID_INPUT" });
    return;
  }
  try {
    const outcome = database.transact(/** 观察记录与重复计数在同一事务内提交。 */ () => storeObservation(database, submission));
    respond(response, 200, { ok: true, observationId: outcome.observationId, pendingReview: outcome.pendingReview,
      duplicate: outcome.duplicate, updated: outcome.updated });
  } catch (error) {
    const code = error instanceof OperationError ? error.code : "STORAGE_UNAVAILABLE";
    respond(response, statusOf(code), { ok: false, error: code });
  }
}

/** 校验并接收一个候选会话；窗口、目录或来源性质不符时回稳定编号。 */
function acceptSessionCandidate(database: ServiceDatabase, parsed: unknown, response: ServerResponse): void {
  const candidate = readCandidate(parsed);
  if (!candidate) {
    respond(response, 400, { ok: false, error: "INVALID_INPUT" });
    return;
  }
  try {
    const candidateId = database.transact(/** 候选登记在事务内完成，失败不留半条记录。 */ () =>
      acceptCandidate(database, candidate, new Date()));
    respond(response, 200, { ok: true, candidateId });
  } catch (error) {
    const code = error instanceof OperationError ? error.code : "STORAGE_UNAVAILABLE";
    respond(response, statusOf(code), { ok: false, error: code });
  }
}

/** 接收前复核目录授权与来源（G01／V03）：身份通过后仍按当前有效授权核对，授权撤销即停用该来源，
 *  并用本次运行的采集上下文让受保护配置失效（写失败由撤销报告与审计体现，不影响拒收结论）。
 *  返回 null 表示可以继续处理；否则返回本次提交应回复的稳定拒绝。 */
function checkGrantBoundary(database: ServiceDatabase, sourceId: string,
  collector: CollectorContext | null): Rejection | null {
  const source = database.get<{ project_id: string; enabled: number }>("SELECT project_id, enabled FROM source WHERE id = ?", [sourceId]);
  if (!source) return null;
  if (source.enabled !== 1) return { status: 403, error: "SOURCE_UNAVAILABLE" };
  if (isProjectGrantValid(database, source.project_id)) return null;
  revokeSourcesWithoutGrant(database, collector, "接收时核对目录授权", { forceConfigCheck: true });
  return { status: 403, error: "SOURCE_UNAVAILABLE" };
}

/** 处理一次受限提交：逐项校验边界与身份，落盘后才回复成功；来源记录不存在时交由各入口按不可用处理。
 *  collector 由本次运行的采集上下文提供（可能尚未就绪），用于撤销时同步失效受保护配置。 */
async function handle(database: ServiceDatabase, request: IncomingMessage, response: ServerResponse,
  collector: () => CollectorContext | null): Promise<void> {
  const route = request.method === "POST" ? routeOf(request) : null;
  if (route === null) {
    respond(response, 404, { ok: false, error: "NOT_FOUND" });
    return;
  }
  const envelope = checkEnvelope(request);
  if (envelope) {
    respond(response, envelope.status, { ok: false, error: envelope.error });
    return;
  }
  const body = await readBody(request, OBSERVATION_MAX_BYTES);
  if (body === null) {
    respond(response, 413, { ok: false, error: "LIMIT_EXCEEDED" });
    return;
  }
  const parsed = parseJson(body);
  const sourceId = readSourceId(parsed);
  const identity = readIdentityHeader(request);
  if (sourceId === null || identity === null) {
    respond(response, 403, { ok: false, error: "PERMISSION_DENIED" });
    return;
  }
  const verdict = verifyIdentity(database, sourceId, identity);
  if (!verdict.ok) {
    respond(response, 403, { ok: false, error: verdict.reason });
    return;
  }
  const boundary = checkGrantBoundary(database, sourceId, collector());
  if (boundary) {
    respond(response, boundary.status, { ok: false, error: boundary.error });
    return;
  }
  if (route === "candidate") acceptSessionCandidate(database, parsed, response);
  else acceptObservation(database, parsed, response);
}

/** 绑定本机回环的动态端口并返回实际端口；绑定失败按不可用上报，不重试其他地址。 */
function listen(server: Server): Promise<Ingress> {
  return new Promise(/** 成功时给出实际端口与停止方法，失败时只给稳定编号。 */ (resolve, reject) => {
    server.once("error", /** 绑定失败按不可用上报。 */ () => reject(new Error("INGRESS_UNAVAILABLE")));
    server.listen(0, "127.0.0.1", /** 绑定成功后读取操作系统分配的实际端口。 */ () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("INGRESS_UNAVAILABLE"));
        return;
      }
      resolve({ port: address.port, close: /** 停止接收并关闭已有连接。 */ () => new Promise<void>(
        /** 先断开已有连接再关闭服务器，避免测试与退出时挂起。 */ (done) => {
          server.closeAllConnections();
          server.close(/** 关闭完成后结束等待。 */ () => done());
        }) });
    });
  });
}

/** 启动受限接收入口；只监听 127.0.0.1 的动态端口，不监听外部网卡、不改防火墙。
 *  collector 用取值函数传入：端口在监听成功后才确定，撤销时需要它写不可用配置；
 *  没有显式传入时使用本次运行登记的采集上下文。 */
export function startIngress(database: ServiceDatabase, collector: () => CollectorContext | null = activeCollector): Promise<Ingress> {
  const server = createServer(/** 每个请求独立处理，未预料的失败只回稳定编号。 */ (request, response) => {
    handle(database, request, response, collector).catch(/** 未预料的失败不输出异常正文。 */ () => {
      if (!response.headersSent) respond(response, 503, { ok: false, error: "SERVICE_UNAVAILABLE" });
    });
  });
  server.setTimeout(requestTimeoutMs, /** 超时的连接直接断开，不阻塞宿主。 */ (socket) => socket.destroy());
  return listen(server);
}
