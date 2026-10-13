import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";
import type { Method, RequestEnvelope } from "../../contracts/common/protocol.js";
import { PROTOCOL_VERSION } from "../../contracts/common/protocol.js";
import type { ObservationInput } from "../observations/observation.js";
import { storeObservation } from "../observations/observation.js";
import type { TrustedContext } from "../permissions/context.js";
import { dispatch, type ServiceDeps } from "../runtime/dispatch.js";
import { schemaVersion } from "../storage/database.js";

/** 规模样本的构造参数；数量与种子固定，便于复现同一样本集。 */
export interface ScaleConfig {
  readonly tasks: number;
  readonly stagesPerTask: number;
  readonly observations: number;
  readonly samplesPerCategory: number;
  readonly warmupPerCategory: number;
}

/** 批准规模：100 个任务、每任务 10 个阶段（共 1,000 阶段）、100,000 条最小合法观察。 */
export const APPROVED_SCALE: ScaleConfig = { tasks: 100, stagesPerTask: 10, observations: 100000,
  samplesPerCategory: 100, warmupPerCategory: 10 };

/** 一类查询的测量结果；失败单列，不藏进缺失样本。 */
export interface CategoryResult {
  readonly category: string;
  readonly method: Method;
  readonly samples: number;
  readonly failures: number;
  readonly warmupMs: readonly number[];
  readonly p95Ms: number;
  readonly minMs: number;
  readonly maxMs: number;
  readonly meanMs: number;
}

/** 规模测量的完整报告；样本集事实、环境与四类查询结果都在同一份里。 */
export interface ScaleReport {
  readonly config: ScaleConfig;
  readonly facts: { readonly tasks: number; readonly stages: number; readonly observations: number;
    readonly runs: number; readonly schemaVersion: number };
  readonly environment: { readonly nodeVersion: string; readonly electronVersion: string; readonly servicePid: number };
  readonly categories: readonly CategoryResult[];
  readonly ingest: { readonly accepted: boolean; readonly persistMs: number };
}

/** 构造一条真实请求信封；请求编号逐条生成，与页面调用同一入口。 */
function envelope(method: Method, params: Record<string, unknown>, expectedRevision?: number): RequestEnvelope {
  return expectedRevision === undefined
    ? { protocolVersion: PROTOCOL_VERSION, requestId: randomUUID(), method, params }
    : { protocolVersion: PROTOCOL_VERSION, requestId: randomUUID(), method, params, expectedRevision };
}

/** 调用真实派发入口并取出数据；失败直接抛出，避免把失败样本当成成功样本计时。 */
function must<T>(deps: ServiceDeps, context: TrustedContext, method: Method, params: Record<string, unknown>): T {
  const result = dispatch(deps, envelope(method, params), context);
  if (!result.ok) throw new Error(`SCALE_SETUP_FAILED:${method}:${result.error}`);
  return result.data as T;
}

/** 构造固定规模样本集：项目、任务、阶段、角色、任职、来源与运行；每条观察都有有效归属。 */
function buildSamples(deps: ServiceDeps, context: TrustedContext, config: ScaleConfig): { observations: number; runs: number } {
  const chosen = dispatch(deps, envelope("system.chooseProjectDirectory", { purpose: "project-directory" }), context);
  if (!chosen.ok) throw new Error("SCALE_SETUP_FAILED:grant");
  const grant = (chosen.data as { grant: { id: string } }).grant.id;
  const existing = dispatch(deps, envelope("project.read", {}), context);
  const project = existing.ok
    ? existing.data as { project: { id: string }; cycles: readonly { id: string }[] }
    : must<{ project: { id: string }; cycles: readonly { id: string }[] }>(deps, context, "project.save",
      { name: "规模验证项目", remoteKind: "none", remoteUrl: null, directoryGrantId: grant,
        cycleLabel: "第一周期" });
  const projectId = project.project.id;
  const cycleId = project.cycles[0]?.id ?? "";
  const role = must<{ id: string }>(deps, context, "role.save",
    { projectId, name: "规模验证角色", description: "规模样本专用角色", enabled: true });
  const source = must<{ id: string }>(deps, context, "source.register", { projectId, toolName: "规模验证来源",
    toolVersion: "0.0.0-scale", entryKind: "scale-sample", allowedRoot: null, discoverySeconds: null });
  const enabled = dispatch(deps, envelope("source.setEnabled", { projectId, sourceId: source.id, enabled: true }, 1), context);
  if (!enabled.ok) throw new Error("SCALE_SETUP_FAILED:source.setEnabled");
  const stages = Array.from({ length: config.stagesPerTask }, /** 逐阶段生成固定文字。 */ (_item, index) => ({
    name: `阶段 ${index + 1}`, sourceLocation: `规模样本原文 第 ${index + 1} 段`,
    completionCondition: `阶段 ${index + 1} 完成条件` }));
  const perRun = Math.ceil(config.observations / config.tasks);
  let written = 0;
  for (let index = 0; index < config.tasks; index += 1) {
    const task = must<{ id: string }>(deps, context, "task.save", { projectId, cycleId, name: `规模任务 ${index + 1}`,
      taskType: "feature", scope: "规模验证范围", dependsOnTaskIds: [] });
    const plan = must<{ id: string; stages: readonly { id: string }[] }>(deps, context, "plan.saveRevision",
      { taskId: task.id, documentId: `PLN-SCALE-${index + 1}`, versionLabel: "v0.1", content: `规模样本计划 ${index + 1}`,
        originNote: "规模样本生成", parentRevisionId: null, stages });
    const assignment = must<{ assignment: { id: string } }>(deps, context, "assignment.save", { projectId,
      taskId: task.id, roleId: role.id,
      actor: { displayName: `规模执行者 ${index + 1}`, tool: "规模样本", model: "scale", environment: "隔离目录" },
      scope: "规模验证范围", grantedBasis: "规模样本生成", startsAt: "2000-01-01T00:00:00.000Z", endsAt: null,
      predecessorId: null });
    const run = must<{ run: { id: string }; bindings: readonly { id: string }[] }>(deps, context, "run.bind",
      { projectId, taskId: task.id, sourceId: source.id, sessionRef: `规模会话 ${index + 1}`,
        planRevisionId: plan.id, stageId: plan.stages[0]?.id ?? "", assignmentId: assignment.assignment.id });
    const bindingId = run.bindings[0]?.id ?? "";
    written += fillObservations(deps, { sourceId: source.id, sessionRef: `规模会话 ${index + 1}`,
      runId: run.run.id, bindingId, perRun, already: written });
  }
  return { observations: written, runs: config.tasks };
}

/** 为一次运行写入分配到的观察条数；事件顺序在同一会话内连续，重复键唯一。 */
function fillObservations(deps: ServiceDeps, input: { sourceId: string; sessionRef: string; runId: string;
  bindingId: string; perRun: number; already: number }): number {
  const count = input.perRun;
  for (let sequence = 1; sequence <= count; sequence += 1) {
    const observation: ObservationInput = { sourceId: input.sourceId, kind: "tool_activity",
      eventSequence: input.already + sequence, occurredAt: "2026-10-13T00:00:00.000Z",
      summary: `规模样本观察 ${input.already + sequence}`, sessionRef: input.sessionRef,
      bindingVersion: { runId: input.runId, bindingId: input.bindingId } };
    storeObservation(deps.database, observation);
  }
  return count;
}

/** 毫秒值统一保留三位小数；同一个取整函数保证分位值不会小于最小值。 */
function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** 按批准的取法算分位值：排序后第 ceil(样本数 × 分位) 个，四舍五入到 0.001 毫秒。 */
function percentile(sorted: readonly number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.max(0, Math.ceil(sorted.length * fraction) - 1);
  return round(sorted[index] ?? 0);
}

/** 一类查询的测量输入：规模配置、方法与参数。 */
interface MeasureQuery {
  readonly config: ScaleConfig;
  readonly method: Method;
  readonly params: Record<string, unknown>;
}

/** 测量一类查询：先记预热，再逐条计时；失败单独计数，不计入成功样本。 */
function measure(deps: ServiceDeps, context: TrustedContext, query: MeasureQuery): CategoryResult {
  const warmupMs: number[] = [];
  for (let index = 0; index < query.config.warmupPerCategory; index += 1) {
    const started = performance.now();
    dispatch(deps, envelope(query.method, query.params), context);
    warmupMs.push(round(performance.now() - started));
  }
  const durations: number[] = [];
  let failures = 0;
  for (let index = 0; index < query.config.samplesPerCategory; index += 1) {
    const started = performance.now();
    const result = dispatch(deps, envelope(query.method, query.params), context);
    const elapsed = performance.now() - started;
    if (result.ok) durations.push(elapsed);
    else failures += 1;
  }
  const sorted = [...durations].sort(/** 升序排列后取分位值。 */ (left, right) => left - right);
  const total = sorted.reduce(/** 累加用于均值。 */ (sum, value) => sum + value, 0);
  return { category: query.method, method: query.method, samples: durations.length, failures, warmupMs,
    p95Ms: percentile(sorted, 0.95), minMs: round(sorted[0] ?? 0), maxMs: round(sorted[sorted.length - 1] ?? 0),
    meanMs: sorted.length === 0 ? 0 : round(total / sorted.length) };
}

/** 建立固定规模样本并测量四类页面查询；返回可直接归档的报告对象。 */
export function runScaleMeasurement(deps: ServiceDeps, context: TrustedContext, config: ScaleConfig): ScaleReport {
  const built = buildSamples(deps, context, config);
  const project = must<{ project: { id: string } }>(deps, context, "project.read", {});
  const projectId = project.project.id;
  const firstTask = must<{ items: readonly { id: string }[] }>(deps, context, "task.list", { projectId, limit: 1 });
  const taskId = firstTask.items[0]?.id ?? "";
  const plan = must<{ id: string }>(deps, context, "plan.read", { taskId });
  const started = performance.now();
  const ingest = storeObservation(deps.database, { sourceId: must<{ sources: readonly { id: string }[] }>(deps, context,
    "source.read", { projectId }).sources[0]?.id ?? "", kind: "tool_activity", eventSequence: config.observations + 1,
    occurredAt: "2026-10-13T00:00:00.000Z", summary: "接收时刻样本", sessionRef: "规模会话 1",
    bindingVersion: null });
  const persistMs = round(performance.now() - started);
  const categories = [
    measure(deps, context, { config, method: "task.list", params: { projectId, limit: 50 } }),
    measure(deps, context, { config, method: "plan.read", params: { taskId, revisionId: plan.id } }),
    measure(deps, context, { config, method: "observation.list", params: { projectId, limit: 50 } }),
    measure(deps, context, { config, method: "audit.list", params: { projectId, limit: 50 } })
  ];
  return { config, facts: { tasks: config.tasks, stages: config.tasks * config.stagesPerTask,
    observations: built.observations + 1, runs: built.runs, schemaVersion: schemaVersion(deps.database) },
    environment: { nodeVersion: process.versions.node, electronVersion: process.versions.electron ?? "未取得",
      servicePid: process.pid },
    categories, ingest: { accepted: ingest.observationId.length > 0, persistMs } };
}
