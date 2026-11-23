import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apply, runtimeLimits } from "../../../../packages/collectors/dsh/plugin/entry.js";
import { awaitRefresh, currentConfig, disposeRuntime, noteEvent, requestRefresh, type PluginRuntime }
  from "../../../../packages/collectors/dsh/plugin/runtime.js";
import { writeProtectedConfig, writeCurrentRunPointer, type ConfigRoots, type ProtectedConfig }
  from "../../../../packages/collectors/windows/config-store.js";
import { helperScriptPath } from "../../harness.js";

/** 与插件同形的受保护配置；身份用占位串。 */
function configFor(identity: string, expiresAt: string): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId: "source-repro", sourceIdentity: identity, port: 1, allowedRoot: null,
    confirmedSessions: [], bindingVersions: {}, issuedAt: "2026-11-04T00:00:00.000Z", expiresAt };
}

/** 建一个运行目录并用真实助手写入受保护配置，返回目录。 */
function runWith(base: string, name: string, config: ProtectedConfig): string {
  mkdirSync(base, { recursive: true });
  const run = join(base, name);
  mkdirSync(run);
  writeProtectedConfig(helperScriptPath(), { base, run } as ConfigRoots, config);
  writeCurrentRunPointer(base, run);
  return run;
}

/** 等待条件成立，超时即失败。 */
async function waitFor(condition: () => boolean, timeoutMs = 8000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !condition()) {
    await new Promise(/** 短暂等待后重试。 */ (resolve) => setTimeout(resolve, 25));
  }
  assert.equal(condition(), true, "等待条件超时");
}

/** 读健康文件里的计数器。 */
function countersOf(path: string): { sent: number; dropped: number; config: number } {
  const parsed = JSON.parse(readFileSync(path, "utf8")) as { counters?: { sent?: number; dropped?: number;
    byReason?: { config?: number } } };
  return { sent: parsed.counters?.sent ?? 0, dropped: parsed.counters?.dropped ?? 0,
    config: parsed.counters?.byReason?.config ?? 0 };
}

test("G1b 真插件入口：空身份时 sent 恒 0、byReason.config 增长，重写后恢复", /** 验证 R4 反例。 */ async () => {
  const root = mkdtempSync(join(tmpdir(), "c01-plugin-repro-"));
  const previousLocal = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = join(root, "local");
  const healthPath = join(root, "local", "myprojecttool", "C01", "plugin-health.json");
  const base = join(root, "collector-config");
  const disabled = runWith(base, "run-2026-11-04T00-00-000-000Z",
    configFor("", "2026-11-04T00:00:00.000Z"));
  const runtime: PluginRuntime = apply({ on: /** 测试不触发宿主事件。 */ () => undefined } as never,
    { configRef: base }, { helperScript: helperScriptPath(),
      limits: { ...runtimeLimits, healthMinIntervalMs: 20, healthFailureBackoffMs: 300 } });
  try {
    await awaitRefresh(runtime);
    requestRefresh(runtime, { force: true });
    await awaitRefresh(runtime);
    await waitFor(/** 等插件认识到身份缺失。 */ () => runtime.lastError === "IDENTITY_MISSING");
    noteEvent(runtime, "dropped", "config");
    noteEvent(runtime, "dropped", "config");
    noteEvent(runtime, "dropped", "config");
    await waitFor(/** 等健康文件写出三条丢弃。 */ () => existsSync(healthPath) && countersOf(healthPath).dropped >= 3);
    const broken = countersOf(healthPath);
    assert.equal(broken.sent, 0);
    assert.equal(broken.config >= 3, true);
    noteEvent(runtime, "dropped", "config");
    noteEvent(runtime, "dropped", "config");
    await waitFor(/** 等丢弃继续增长到五条。 */ () => countersOf(healthPath).dropped >= 5);
    assert.equal(countersOf(healthPath).config >= 5, true);
    runWith(base, "run-2026-11-04T00-00-001-000Z", configFor("A".repeat(43), "2099-01-01T00:00:00.000Z"));
    await awaitRefresh(runtime);
    requestRefresh(runtime, { force: true });
    await awaitRefresh(runtime);
    await waitFor(/** 等配置恢复可读。 */ () => currentConfig(runtime) !== null);
    noteEvent(runtime, "sent");
    await waitFor(/** 等发送计数写入健康文件。 */ () => countersOf(healthPath).sent >= 1);
    assert.equal(countersOf(healthPath).sent, 1);
    rmSync(disabled, { recursive: true, force: true });
  } finally {
    disposeRuntime(runtime);
    if (previousLocal === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previousLocal;
    rmSync(root, { recursive: true, force: true });
  }
});
