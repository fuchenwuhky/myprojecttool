import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { isRecord } from "../../contracts/common/protocol.js";
import { OBSERVATION_KINDS, OBSERVATION_MAX_BYTES, OBSERVATION_SUMMARY_MAX, SESSION_REF_MAX,
  type ObservationKind } from "../../contracts/observation/observation.js";
import type { ServiceDatabase } from "../storage/database.js";
import { verifyIdentity } from "./identity.js";
import { storeObservation, type ObservationInput } from "./observation.js";

const protocolVersion = "C01/1";
const observationPath = "/v1/observation";
const identityHeader = "x-c01-source-identity";
const requestTimeoutMs = 2000;

/** 观察提交允许出现的字段；出现其他字段一律拒绝，不忽略未知内容。 */
const allowedFields = ["protocolVersion", "sourceId", "kind", "eventSequence", "occurredAt", "summary", "sessionRef",
  "bindingVersion"];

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

/** 校验方法与路径；不是唯一入口时按未找到拒绝。 */
function checkRoute(request: IncomingMessage): Rejection | null {
  if (request.method !== "POST" || request.url !== observationPath) return { status: 404, error: "NOT_FOUND" };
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
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value);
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

/** 判断三个必填文本字段是否都在长度范围内。 */
function hasRequiredText(value: Record<string, unknown>): boolean {
  return isText(value.sourceId, 64) && isText(value.summary, OBSERVATION_SUMMARY_MAX) && isText(value.sessionRef, SESSION_REF_MAX);
}

/** 判断提交只含白名单字段；多出任何字段都拒绝，不忽略未知内容。 */
function hasOnlyAllowedFields(value: Record<string, unknown>): boolean {
  return Object.keys(value).every(/** 只接受已登记字段。 */ (key) => allowedFields.includes(key));
}

/** 校验提交形状：字段集合、协议版本、事件种类、顺序、时间、摘要与会话引用都在白名单内。 */
function readSubmission(value: unknown): ObservationInput | null {
  if (!isRecord(value)) return null;
  if (!hasOnlyAllowedFields(value)) return null;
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

/** 处理一次观察提交：逐项校验边界与身份，落盘后才回复成功。 */
async function handle(database: ServiceDatabase, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const route = checkRoute(request);
  if (route) {
    respond(response, route.status, { ok: false, error: route.error });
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
  const submission = readSubmission(parseJson(body));
  if (!submission) {
    respond(response, 400, { ok: false, error: "INVALID_INPUT" });
    return;
  }
  const identity = readIdentityHeader(request);
  if (identity === null) {
    respond(response, 403, { ok: false, error: "PERMISSION_DENIED" });
    return;
  }
  const verdict = verifyIdentity(database, submission.sourceId, identity);
  if (!verdict.ok) {
    respond(response, 403, { ok: false, error: verdict.reason });
    return;
  }
  try {
    const outcome = database.transact(/** 观察记录与重复计数在同一事务内提交。 */ () => storeObservation(database, submission));
    respond(response, 200, { ok: true, observationId: outcome.observationId, pendingReview: outcome.pendingReview,
      duplicate: outcome.duplicate });
  } catch {
    respond(response, 503, { ok: false, error: "STORAGE_UNAVAILABLE" });
  }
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

/** 启动受限接收入口；只监听 127.0.0.1 的动态端口，不监听外部网卡、不改防火墙。 */
export function startIngress(database: ServiceDatabase): Promise<Ingress> {
  const server = createServer(/** 每个请求独立处理，未预料的失败只回稳定编号。 */ (request, response) => {
    handle(database, request, response).catch(/** 未预料的失败不输出异常正文。 */ () => {
      if (!response.headersSent) respond(response, 503, { ok: false, error: "SERVICE_UNAVAILABLE" });
    });
  });
  server.setTimeout(requestTimeoutMs, /** 超时的连接直接断开，不阻塞宿主。 */ (socket) => socket.destroy());
  return listen(server);
}
