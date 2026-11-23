import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { currentConfig, noteIo, type PluginRuntime } from "./runtime.js";

/** 健康记录文件路径；只写本机应用目录，不含身份或正文。 */
export function healthFilePath(): string {
  return join(process.env.LOCALAPPDATA ?? ".", "myprojecttool", "C01", "plugin-health.json");
}

/** 安排一次后台健康写出：同一时刻最多一个定时器，成功与失败都按间隔限频。 */
export function scheduleHealthFlush(runtime: PluginRuntime): void {
  if (runtime.disposed || runtime.healthWriting || runtime.healthTimer !== null || !runtime.healthDirty) return;
  const now = runtime.clock();
  const earliest = Math.max(runtime.healthWrittenAt + runtime.limits.healthMinIntervalMs,
    runtime.healthNextAttemptAt);
  runtime.healthTimer = setTimeout(/** 到点后清空定时器并执行一次受限写出。 */ () => {
    runtime.healthTimer = null;
    void flushHealthNow(runtime);
  }, Math.max(0, earliest - now));
}

/** 执行一次健康写出：成功与失败都记录尝试时间，失败进入退避；任何异常都不向调用方抛出。 */
async function flushHealthNow(runtime: PluginRuntime): Promise<void> {
  if (runtime.disposed || runtime.healthWriting) return;
  runtime.healthWriting = true;
  const sequence = runtime.healthSequence;
  const now = runtime.clock();
  runtime.healthWrittenAt = now;
  runtime.healthAttempts += 1;
  const payload = JSON.stringify({ ...runtime.health, ...snapshotFields(runtime),
    updatedAt: new Date().toISOString() }, null, 2);
  if (Buffer.byteLength(payload) > runtime.limits.healthMaxBytes) {
    runtime.healthOversized = true;
    runtime.healthDirty = false;
    runtime.healthWriting = false;
    return;
  }
  await writeHealthPayload(runtime, payload, sequence, now);
  runtime.healthWriting = false;
  if (runtime.healthDirty) scheduleHealthFlush(runtime);
}

/** 将已序列化的健康记录写入本机文件，并在完成点核对生命周期以决定是否更新保存序号或失败退避。 */
async function writeHealthPayload(runtime: PluginRuntime, payload: string, sequence: number,
  now: number): Promise<void> {
  try {
    const file = healthFilePath();
    noteIo(runtime);
    await mkdir(dirname(file), { recursive: true });
    if (!(await readyToWrite(runtime))) return;
    await writeFile(file, `${payload}\n`, "utf8");
    if (runtime.disposed) return;
    runtime.healthSavedSequence = sequence;
    runtime.healthNextAttemptAt = 0;
    if (runtime.healthSequence === sequence) runtime.healthDirty = false;
  } catch {
    if (runtime.disposed) return;
    runtime.healthFailures += 1;
    runtime.healthNextAttemptAt = now + runtime.limits.healthFailureBackoffMs;
  }
}

/** 当前快照的可核对字段：状态、来源、会话数、刷新与诊断计数；不含身份材料。 */
function snapshotFields(runtime: PluginRuntime): Record<string, unknown> {
  const config = currentConfig(runtime);
  return { configState: config === null ? "unavailable" : "readable", sourceId: config?.sourceId ?? null,
    confirmedSessions: config?.confirmedSessions.length ?? 0,
    snapshotAgeMs: runtime.snapshotAt === 0 ? null : Math.round(runtime.clock() - runtime.snapshotAt),
    refreshing: runtime.refreshing !== null, refreshAttempts: runtime.attempts, refreshFailures: runtime.failures,
    nextAttemptInMs: Math.max(0, Math.round(runtime.nextAttemptAt - runtime.clock())),
    healthAttempts: runtime.healthAttempts, healthFailures: runtime.healthFailures,
    healthOversized: runtime.healthOversized, counters: runtime.counters };
}

/** 写入前的统一准入：先过可注入闸门，再核对生命周期；返回假表示不得写入。 */
async function readyToWrite(runtime: PluginRuntime): Promise<boolean> {
  if (runtime.writeGate !== null) await runtime.writeGate();
  return !runtime.disposed;
}
