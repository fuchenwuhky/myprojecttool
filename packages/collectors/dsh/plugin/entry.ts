import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { ProtectedConfig } from "../../windows/config-store.js";
import { loadLatestCollectorConfig, resolveConfigRoots } from "../config/read.js";
import { projectEvent, toolNameToCategory, type RawSessionEvent } from "../projection/project.js";
import { ObservationQueue, SEND_TIMEOUT_MS, type SendOutcome } from "../transport/queue.js";

/** 插件在 dsh 中的名称；与 bundle patch 的行 id 保持唯一。 */
export const name = "myprojecttool-c01-collector";

/** 只依赖会话服务；不注入管理接口，也不调用批准、验收或 Git 操作。 */
export const inject = ["sessions"];

/** 观察提交路径；与业务进程接收入口一致。 */
const observationPath = "/v1/observation";
/** 候选会话提交路径；与业务进程接收入口一致。 */
const candidatePath = "/v1/session-candidate";
/** 受保护配置的缓存时长；避免每个事件都启动一次固定助手，同时让绑定变化尽快生效。 */
const configCacheMs = 2000;

/** 插件行配置：只带本项目受保护配置根引用与非秘密来源编号。 */
export interface CollectorPluginConfig {
  readonly configRef?: unknown;
  readonly sourceId?: unknown;
}

/** 插件最小上下文：只用事件订阅与可选日志，不接触其他服务。 */
export interface PluginContext {
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  logger?: { warn(message: string): void };
}

/** 会话 header 的白名单读取结果；缺失或类型不符都返回 null，不猜测。 */
interface SessionFacts {
  readonly id: string;
  readonly cwd: string;
  readonly createdAt: string;
  readonly subsession: boolean;
}

/** 插件运行状态：受保护配置缓存与其读取时刻。 */
interface CollectorState {
  config: ProtectedConfig | null;
  readAt: number;
}

/** 判断文本字段是否为非空且不超长的字符串；类型不符或超长都不接受。 */
function isBoundedText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength;
}

/** 把会话创建时间统一成 ISO 文本：接受 ISO 文本、毫秒或秒时间戳与日期对象，其他视为缺失。 */
function readCreatedAt(value: unknown): string | null {
  if (typeof value === "string") return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value) ? value : null;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 100000000000 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  }
  return null;
}

/** 记录一条事件被丢弃的原因；只记稳定分类与会话编号，不含事件内容。 */
function noteDrop(kind: string | null, sessionRef: string | null, reason: string, confirmed: readonly string[]): void {
  writeHealth({ sessionRef, lastEvent: { kind, sessionRef, dropped: reason, confirmedCount: confirmed.length,
    confirmedSample: confirmed.slice(0, 3) } });
}

/** 取出事件处理所需的会话事实与当前配置；任一项不可用即记下丢弃原因并返回 null。 */
function resolveEventContext(deps: { readonly state: CollectorState; readonly helperScript: string;
  readonly configRef: string }, session: unknown, event: unknown): { readonly facts: SessionFacts;
  readonly current: ProtectedConfig; readonly kind: string | null } | null {
  const facts = readSessionFacts(session);
  const current = currentConfig(deps.state, deps.helperScript, deps.configRef);
  const kind = readEventType(event);
  if (facts === null || current === null || !current.confirmedSessions.includes(facts.id)) {
    noteDrop(kind, facts?.id ?? null, facts === null ? "facts" : current === null ? "config" : "not-confirmed",
      current?.confirmedSessions ?? []);
    return null;
  }
  return { facts, current, kind };
}

/** 处理一条会话事件：核对会话与配置、投影后交给有界队列；每一步的丢弃原因都记入健康标记。 */
function handleSessionEvent(deps: { readonly state: CollectorState; readonly queue: ObservationQueue;
  readonly helperScript: string; readonly configRef: string }, session: unknown, event: unknown): void {
  const context = resolveEventContext(deps, session, event);
  if (context === null) return;
  const { facts, current, kind } = context;
  const raw = readEventFacts(event, facts.id);
  if (raw === null) {
    noteDrop(kind, facts.id, "kind-missing", current.confirmedSessions);
    return;
  }
  const projected = projectEvent(raw, facts.id);
  if (!projected.allowed) {
    noteDrop(kind, facts.id, projected.reason, current.confirmedSessions);
    return;
  }
  const payload = serialize({ protocolVersion: "C01/1", sourceId: current.sourceId, ...projected.observation,
    sessionRef: facts.id, bindingVersion: current.bindingVersions[facts.id] ?? null });
  const accepted = deps.queue.enqueue({ eventIdentity: `${facts.id}:${projected.observation.eventSequence ?? "unknown"}`,
    payload });
  writeHealth({ sessionRef: facts.id, lastEvent: { kind, sent: true, queued: accepted,
    sequence: projected.observation.eventSequence } });
  void deps.queue.drain();
}

/** 写出插件健康标记：只记激活、配置是否可读与来源编号，不含任何身份或正文。 */
function writeHealth(patch: Record<string, unknown>): void {
  try {
    const file = join(process.env.LOCALAPPDATA ?? ".", "myprojecttool", "C01", "plugin-health.json");
    mkdirSync(dirname(file), { recursive: true });
    const previous = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown> : {};
    const events = { ...(previous.eventsBySession as Record<string, unknown> ?? {}) };
    const key = typeof patch.sessionRef === "string" ? patch.sessionRef : null;
    if (key !== null) {
      events[key] = patch;
      const keys = Object.keys(events);
      // 只保留最近若干会话，避免诊断文件无限增长。
      for (const stale of keys.slice(0, Math.max(0, keys.length - 6))) delete events[stale];
    }
    writeFileSync(file, `${JSON.stringify({ ...previous, ...patch, eventsBySession: events,
      updatedAt: new Date().toISOString() }, null, 2)}\n`, "utf8");
  } catch {
    // 健康标记写不出时不影响采集，也不因诊断失败改变发送行为。
  }
}

/** 从会话对象读取最少元信息；只取 header 的白名单字段，不读日志或正文。 */
function readSessionFacts(session: unknown): SessionFacts | null {
  const record = session as { header?: Record<string, unknown>; cwd?: unknown } | null;
  const header = record?.header;
  if (header === undefined || header === null || typeof header !== "object") {
    writeHealth({ lastSessionShape: "no-header" });
    return null;
  }
  const { id, createdAt, parentSession } = header;
  const meta = header.meta as { cwd?: unknown } | undefined;
  const cwd = header.cwd ?? record?.cwd ?? meta?.cwd;
  writeHealth({ lastSessionShape: { hasId: typeof id === "string", hasCreatedAt: typeof createdAt === "string",
    hasHeaderCwd: typeof header.cwd === "string", hasSessionCwd: typeof record?.cwd === "string",
    headerKeys: Object.keys(header).slice(0, 24) } });
  if (!isBoundedText(id, 200) || !isBoundedText(cwd, 512)) return null;
  const created = readCreatedAt(createdAt);
  if (created === null) return null;
  return { id, cwd, createdAt: created, subsession: parentSession !== undefined && parentSession !== null };
}

/** 读取事件种类；缺失或类型不符返回 null，调用方据此丢弃该事件。 */
function readEventType(event: unknown): string | null {
  const value = (event as { type?: unknown } | null)?.type;
  return typeof value === "string" && value.length > 0 && value.length <= 100 ? value : null;
}

/** 读取事件顺序；只接受非负安全整数，其他记为顺序未知。 */
function readEventSequence(event: unknown): number | null {
  const value = (event as { seq?: unknown } | null)?.seq;
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** 读取事件时间；只接受字符串，具体格式由投影再校验，其他记为时间未知。 */
function readEventTime(event: unknown): string | null {
  const value = (event as { time?: unknown } | null)?.time;
  return typeof value === "string" ? value : null;
}

/** 读取工具名：按宿主源码里的字段名取 data.name；只取名称，不读取参数、输出或任何正文。 */
function readToolName(event: unknown): string | null {
  const data = (event as { data?: Record<string, unknown> } | null)?.data;
  const name = data?.name;
  return typeof name === "string" && name.length > 0 && name.length <= 100 ? name : null;
}

/** 读取事件是否带失败标记；只接受布尔值，其他记为无失败标记。 */
function readHasError(event: unknown): boolean {
  const value = (event as { data?: { error?: unknown; isError?: unknown } } | null)?.data;
  return value?.isError === true || value?.error !== undefined;
}

/** 从事件对象读取白名单字段；种类缺失即返回 null，其他字段缺失记为未知。 */
function readEventFacts(event: unknown, sessionRef: string): RawSessionEvent | null {
  const kind = readEventType(event);
  if (kind === null) return null;
  return { sessionRef, kind, sequence: readEventSequence(event), occurredAt: readEventTime(event),
    toolCategory: toolNameToCategory(readToolName(event)), hasError: readHasError(event) };
}

/** 在缓存期内复用受保护配置；过期或从未读取时重新读取，失败返回 null 而不匿名退化。 */
function currentConfig(state: CollectorState, helperScript: string, configRef: string): ProtectedConfig | null {
  const now = Date.now();
  if (state.config !== null && now - state.readAt < configCacheMs) return state.config;
  const roots = resolveConfigRoots(configRef);
  if (roots === null) {
    writeHealth({ configRootsFound: false, configRefLength: configRef.length });
    state.config = null;
    state.readAt = now;
    return null;
  }
  // 每次运行都有独立目录，最新目录可能是空的（例如服务刚重启）：按新到旧逐个尝试。
  const loaded = loadLatestCollectorConfig(helperScript, configRef, new Date(now));
  writeHealth(loaded.ok
    ? { configRootsFound: true, configReadable: true, sourceId: loaded.config.sourceId,
      confirmedSessions: loaded.config.confirmedSessions.length }
    : { configRootsFound: true, configReadable: false, reason: loaded.reason });
  state.config = loaded.ok ? loaded.config : null;
  state.readAt = now;
  return state.config;
}

/** 一次本机提交的目标：入口路径、端口、身份与超时；只由受保护配置提供。 */
interface IngressTarget {
  readonly port: number;
  readonly path: string;
  readonly identity: string;
  readonly timeoutMs: number;
}

/** 用固定超时把已序列化的白名单载荷发到本机入口；只按状态码判断结果，不读取响应正文。 */
async function postPayload(target: IngressTarget, payload: string): Promise<SendOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(/** 超时即中止本次请求，不无限等待。 */ () => controller.abort(), target.timeoutMs);
  try {
    const response = await fetch(`http://127.0.0.1:${target.port}${target.path}`, { method: "POST", signal: controller.signal,
      headers: { "content-type": "application/json", "x-c01-source-identity": target.identity }, body: payload });
    if (response.ok) return "sent";
    return response.status >= 500 ? "retry" : "failed";
  } catch {
    return "retry";
  } finally {
    clearTimeout(timer);
  }
}

/** 序列化一条提交；只含白名单字段，不包含任何宿主原始内容。 */
function serialize(body: Record<string, unknown>): string {
  return JSON.stringify(body);
}

/** 安装采集插件：订阅会话创建与事件，读取受保护配置并用有界队列发送白名单摘要。 */
export function apply(ctx: PluginContext, config: CollectorPluginConfig): void {
  const helperScript = join(dirname(fileURLToPath(import.meta.url)), "protect.ps1");
  const configRef = typeof config?.configRef === "string" ? config.configRef : "";
  const state: CollectorState = { config: null, readAt: 0 };
  writeHealth({ activated: true, name, inject, configRefLength: configRef.length, helperExists: existsSync(helperScript) });
  const queue = new ObservationQueue(/** 发送时使用当时有效的端口与身份，配置变化后立即生效。 */ async (payload: string) => {
    const current = currentConfig(state, helperScript, configRef);
    if (current === null) return "failed";
    return postPayload({ port: current.port, path: observationPath, identity: current.sourceIdentity, timeoutMs: SEND_TIMEOUT_MS }, payload);
  });
  ctx.on("session/created", /** 只上报新会话的最少元信息作为候选；子会话标记为 subsession。 */ (session: unknown) => {
    const facts = readSessionFacts(session);
    const current = currentConfig(state, helperScript, configRef);
    if (facts === null || current === null || current.confirmedSessions.includes(facts.id)) return;
    const payload = serialize({ protocolVersion: "C01/1", sourceId: current.sourceId, sessionRef: facts.id,
      normalizedCwd: facts.cwd, createdAt: facts.createdAt, origin: facts.subsession ? "subsession" : "created" });
    void postPayload({ port: current.port, path: candidatePath, identity: current.sourceIdentity, timeoutMs: SEND_TIMEOUT_MS }, payload);
  });
  ctx.on("session/event", /** 转交会话事件处理；丢弃原因与发送结果都记入健康标记。 */ (session: unknown, event: unknown) => {
    handleSessionEvent({ state, queue, helperScript, configRef }, session, event);
  });
}
