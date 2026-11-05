import { stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ProtectedConfig } from "../../windows/config-store.js";
import { projectEvent, toolNameToCategory, type RawSessionEvent } from "../projection/project.js";
import { toIsoTime } from "../projection/time.js";
import { ObservationQueue, SEND_TIMEOUT_MS, type QueuedObservation, type SendOutcome } from "../transport/queue.js";
import { createSpool } from "../transport/spool.js";
import { createRuntime, currentConfig, disposeRuntime, isSnapshotStale, noteEvent, noteHealth, noteIo, requestRefresh,
  registerCleanup, scheduleHealthFlush, awaitRefresh, type PluginRuntime, type RuntimeLimits } from "./runtime.js";

/** 插件在 dsh 中的名称；与 bundle patch 的行 id 保持唯一。 */
export const name = "myprojecttool-c01-collector";

/** 只依赖会话服务；不注入管理接口，也不调用批准、验收或 Git 操作。 */
export const inject = ["sessions"];

/** 观察提交路径；与业务进程接收入口一致。 */
const observationPath = "/v1/observation";
/** 候选会话提交路径；与业务进程接收入口一致。 */
const candidatePath = "/v1/session-candidate";

/**
 * 运行时预算：成功缓存从刷新完成时刻起算 60 秒；失败退避 5 秒起、封顶 60 秒；
 * 健康记录每 10 秒最多写一次、写失败再退避 15 秒、单份不超过 64 KiB；
 * 单次助手等待 4 秒、整轮时限 8 秒。间隔类都用单调时钟，配置绝对到期另按墙上时钟核验。
 * 事件回调不做任何磁盘或进程操作，这些预算只影响后台流程。
 */
export const runtimeLimits: RuntimeLimits = {
  successTtlMs: 60_000,
  failureBackoffMs: 5_000,
  maxFailureBackoffMs: 60_000,
  healthMinIntervalMs: 10_000,
  healthFailureBackoffMs: 15_000,
  healthMaxBytes: 64 * 1024,
  staleCheckTimeoutMs: 1_000,
  scan: { helperTimeoutMs: 4_000, roundDeadlineMs: 8_000 }
};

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

/** 从会话对象读取最少元信息；只取 header 的白名单字段，不读日志或正文，也不做任何 I/O。 */
function readSessionFacts(session: unknown): SessionFacts | null {
  const record = session as { header?: Record<string, unknown>; cwd?: unknown } | null;
  const header = record?.header;
  if (header === undefined || header === null || typeof header !== "object") return null;
  const { id, createdAt, parentSession } = header;
  const meta = header.meta as { cwd?: unknown } | undefined;
  const cwd = header.cwd ?? record?.cwd ?? meta?.cwd;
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

/** 读取事件时间；宿主给 epoch 毫秒数字，统一规范成 ISO 8601 UTC，缺失或非法记为 null。 */
function readEventTime(event: unknown): string | null {
  return toIsoTime((event as { time?: unknown } | null)?.time);
}

/** 读取工具名：按宿主源码里的字段名取 data.name；只取名称，不读取参数、输出或任何正文。 */
function readToolName(event: unknown): string | null {
  const data = (event as { data?: Record<string, unknown> } | null)?.data;
  const value = data?.name;
  return typeof value === "string" && value.length > 0 && value.length <= 100 ? value : null;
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

/** 一次本机提交的目标：入口路径、端口、身份与超时；只由受保护配置提供。 */
interface IngressTarget {
  readonly port: number;
  readonly path: string;
  readonly identity: string;
  readonly timeoutMs: number;
}

/** 用固定超时与插件生命周期信号把已序列化的白名单载荷发到本机入口；
 *  卸载时生命周期信号中止在途请求，只按状态码判断结果，不读取响应正文。 */
async function postPayload(runtime: PluginRuntime, target: IngressTarget, payload: string): Promise<SendOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(/** 超时即中止本次请求，不无限等待。 */ () => controller.abort(), target.timeoutMs);
  const signal = AbortSignal.any([controller.signal, runtime.lifecycle.signal]);
  noteIo(runtime);
  try {
    const response = await fetch(`http://127.0.0.1:${target.port}${target.path}`, { method: "POST", signal,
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

/** 丢弃一条事件并记录稳定原因；需要配置时顺带触发一次后台刷新，绝不等待刷新结果，也不做文件操作。 */
function dropEvent(runtime: PluginRuntime, reason: string, needRefresh: boolean): void {
  noteEvent(runtime, "dropped", reason);
  if (needRefresh) requestRefresh(runtime);
}

/** 记录一次“事件时间不可用”；只累加健康快照里的诊断计数，不影响观察是否发送。 */
function noteTimeUnavailable(runtime: PluginRuntime): void {
  const current = runtime.health.timeUnavailable;
  noteHealth(runtime, { timeUnavailable: (typeof current === "number" ? current : 0) + 1 });
}

/** 投影一条观察并组装提交载荷；种类或字段不合格时记录原因并返回 null。 */
function prepareObservation(runtime: PluginRuntime, config: ProtectedConfig, facts: SessionFacts,
  event: unknown): QueuedObservation | null {
  const raw = readEventFacts(event, facts.id);
  if (raw === null) {
    noteEvent(runtime, "dropped", "kind-missing");
    return null;
  }
  const projected = projectEvent(raw, facts.id);
  if (!projected.allowed) {
    noteEvent(runtime, "dropped", projected.reason);
    return null;
  }
  if (projected.observation.occurredAt === null) noteTimeUnavailable(runtime);
  return { eventIdentity: `${facts.id}:${projected.observation.eventSequence ?? "unknown"}`,
    payload: serialize({ protocolVersion: "C01/1", sourceId: config.sourceId, ...projected.observation,
      sessionRef: facts.id, bindingVersion: config.bindingVersions[facts.id] ?? null }) };
}

/** 处理一条会话事件：只做内存校验、投影与入队；缺配置时触发后台刷新并记为可见缺口。 */
function handleSessionEvent(runtime: PluginRuntime, queue: ObservationQueue, session: unknown, event: unknown): void {
  const facts = readSessionFacts(session);
  if (facts === null) return dropEvent(runtime, "facts", true);
  const config = currentConfig(runtime);
  if (config === null) return dropEvent(runtime, "config", true);
  if (!config.confirmedSessions.includes(facts.id)) {
    // 未确认会话仍记 not-confirmed；同时按最小间隔触发一次有界刷新：配置补上该会话后，
    // 后续事件才可能入队。刷新只越过成功缓存，仍受失败退避与限频约束，不补发已丢掉的条目。
    noteEvent(runtime, "dropped", "not-confirmed");
    requestRefresh(runtime, { force: true, throttle: true });
    return;
  }
  const item = prepareObservation(runtime, config, facts, event);
  if (item === null) return;
  const accepted = queue.enqueue(item);
  noteEvent(runtime, accepted ? "queued" : "dropped", accepted ? undefined : "queue-full");
  noteHealth(runtime, { queue: queue.state });
  void queue.drain().finally(/** 发送结束后再次记录队列事实，使失败与缺口在诊断中可见。 */ () => {
    noteHealth(runtime, { queue: queue.state });
  });
}

/** 配置可能已过期时，先触发并在有界时限内等待一次刷新，再取最新快照；只在异步路径调用。 */
async function freshConfig(runtime: PluginRuntime): Promise<ProtectedConfig | null> {
  if (!(await isSnapshotStale(runtime))) return currentConfig(runtime);
  requestRefresh(runtime, { force: true });
  await awaitRefresh(runtime);
  return currentConfig(runtime);
}

/** 上报一个新会话作为候选；先用内存快照，过期则在有界时限内刷新后再决定是否上报。 */
async function handleSessionCreated(runtime: PluginRuntime, session: unknown): Promise<void> {
  const facts = readSessionFacts(session);
  if (facts === null) return dropEvent(runtime, "facts", true);
  const config = await freshConfig(runtime);
  if (config === null) return dropEvent(runtime, "config", true);
  if (config.confirmedSessions.includes(facts.id)) return dropEvent(runtime, "already-confirmed", false);
  const payload = serialize({ protocolVersion: "C01/1", sourceId: config.sourceId, sessionRef: facts.id,
    normalizedCwd: facts.cwd, createdAt: facts.createdAt, origin: facts.subsession ? "subsession" : "created" });
  const outcome = await postPayload(runtime, { port: config.port, path: candidatePath,
    identity: config.sourceIdentity, timeoutMs: SEND_TIMEOUT_MS }, payload);
  if (runtime.disposed) return;
  noteEvent(runtime, outcome === "sent" ? "sent" : "failed", outcome === "sent" ? undefined : `candidate-${outcome}`);
}

/** 隔离测试可覆盖的运行时参数：宿主不传，生产路径始终使用固定预算与随包助手。 */
export interface ApplyOptions {
  readonly limits?: RuntimeLimits;
  readonly helperScript?: string;
}

/** 激活配置里的来源编号：只接受有界文本，缺省或类型不符返回 null（旧装仍读旧单槽位）。 */
function pluginSourceId(config: CollectorPluginConfig | undefined): string | null {
  const value = config?.sourceId;
  return typeof value === "string" && value.length > 0 && value.length <= 100 ? value : null;
}

/**
 * 安装采集插件：订阅会话创建与事件，只用内存快照校验并交给有界队列异步发送。
 * 返回运行时句柄供隔离测试与受控复验读取刷新计数与快照状态；宿主忽略该返回值。
 */
export function apply(ctx: PluginContext, config: CollectorPluginConfig, options?: ApplyOptions): PluginRuntime {
  const helperScript = options?.helperScript ?? join(dirname(fileURLToPath(import.meta.url)), "protect.ps1");
  const configRef = typeof config?.configRef === "string" ? config.configRef : "";
  const runtime = createRuntime(helperScript, configRef, options?.limits ?? runtimeLimits);
  runtime.sourceId = pluginSourceId(config);
  noteHealth(runtime, { activated: true, name, inject, configRefLength: configRef.length });
  void stat(helperScript).then(/** 助手存在性异步记录；失败按不存在处理，不影响采集。 */ () => {
    noteHealth(runtime, { helperExists: true });
  }, /** 助手不可读时记录为不存在。 */ () => {
    noteHealth(runtime, { helperExists: false });
  });
  scheduleHealthFlush(runtime);
  /** 落盘队列放在受保护配置根的同级目录；没有配置根时退化为纯内存队列。 */
  const spool = configRef.length > 0 ? createSpool(join(dirname(configRef), "plugin-spool")) : undefined;
  const queue = new ObservationQueue(/** 发送前确认快照未过期：过期则在有界时限内刷新一次再发送。 */ async (payload) => {
    const current = await freshConfig(runtime);
    // 配置暂时不可读按可重试处理：接收端重启或来源重启用后配置会重写，事件应留在队列里等待补送。
    if (current === null) return "retry";
    if (runtime.disposed) return "failed";
    return postPayload(runtime, { port: current.port, path: observationPath, identity: current.sourceIdentity,
      timeoutMs: SEND_TIMEOUT_MS }, payload);
  }, spool === undefined ? {} : { spool });
  const restored = spool?.load() ?? [];
  if (restored.length > 0) {
    queue.restore(restored);
    void queue.drain();
  }
  ctx.on("session/created", /** 只上报新会话的最少元信息作为候选；子会话标记为 subsession。 */ (session: unknown) => {
    void handleSessionCreated(runtime, session).catch(/** 候选上报失败只记缺口，不向宿主抛出异常。 */ () => {
      noteEvent(runtime, "failed", "candidate-failed");
    });
  });
  ctx.on("session/event", /** 转交会话事件处理；事件路径只做内存操作，不读文件也不启动助手。 */ (session: unknown, event: unknown) => {
    handleSessionEvent(runtime, queue, session, event);
  });
  registerCleanup(runtime, /** 卸载时关闭队列：清空待发并阻止后续新发送。 */ () => queue.close());
  ctx.on("dispose", /** 插件卸载时释放后台任务、取消在途请求与快照；不等待队列清空，也不阻塞宿主。 */ () => {
    disposeRuntime(runtime);
  });
  requestRefresh(runtime);
  return runtime;
}
