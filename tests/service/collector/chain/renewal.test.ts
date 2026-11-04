import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, helperScriptPath, openHarness, prepareProject, prepareSource } from "../../harness.js";
import { loadCollectorConfig } from "../../../../packages/collectors/dsh/config/read.js";
import { prepareConfigRoot, writeProtectedConfig } from "../../../../packages/collectors/windows/config-store.js";
import { CONFIG_VALIDITY_MS, disableSourceConfig, readSourceConfig, writeSourceConfig }
  from "../../../../packages/service/observations/config.js";
import { recordCollectorHealth, renewDueConfigs } from "../../../../packages/service/collector/renewal.js";
import { restoreEnabledSources } from "../../../../packages/service/sources/source.js";
import type { SourceRow } from "../../../../packages/service/permissions/rows.js";

/** 取一行来源记录；不存在直接失败。 */
function sourceRow(deps: Parameters<typeof prepareSource>[0], sourceId: string): SourceRow {
  const row = deps.database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (!row) throw new Error("SOURCE_MISSING");
  return row;
}

/** 审计里动作与原因都匹配的条数。 */
function auditCount(deps: Parameters<typeof prepareSource>[0], action: string, reason: string): number {
  const row = deps.database.get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_record WHERE action = ? AND reason = ?",
    [action, reason]);
  return row?.n ?? 0;
}

test("G1a 过期配置被插件判为 CONFIG_EXPIRED，服务侧没有任何重写记录", /** 复现断链反例之一。 */ () => {
  const harness = openHarness();
  try {
    const helper = helperScriptPath();
    const roots = prepareConfigRoot(helper, join(harness.workspace, "expired-config"));
    const past = new Date(Date.now() - 60_000).toISOString();
    writeProtectedConfig(helper, roots, { protocolVersion: "C01/1", sourceId: "s-expired", sourceIdentity: "secret",
      port: 0, allowedRoot: null, confirmedSessions: [], bindingVersions: {}, issuedAt: past, expiresAt: past });
    const loaded = loadCollectorConfig(helper, roots, new Date());
    assert.equal(loaded.ok, false);
    assert.equal(loaded.ok === false ? loaded.reason : "", "CONFIG_EXPIRED");
    assert.equal(auditCount(harness.deps, "collector.renew", "CONFIG_EXPIRED"), 0);
  } finally {
    closeHarness(harness);
  }
});

test("G1b 空身份配置让插件判为 IDENTITY_MISSING，重写后才恢复", /** 复现断链反例之二。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId);
    const row = sourceRow(harness.deps, sourceId);
    const helper = helperScriptPath();
    disableSourceConfig(harness.deps.collector!, harness.deps.database, { id: row.id, allowed_root: row.allowed_root });
    const disabled = loadCollectorConfig(helper, harness.deps.collector!.roots, new Date());
    assert.equal(disabled.ok === false ? disabled.reason : "", "IDENTITY_MISSING");
    writeSourceConfig(harness.deps.collector!, harness.deps.database, row, { secret: "reissued-secret" });
    const restored = loadCollectorConfig(helper, harness.deps.collector!.roots, new Date());
    assert.equal(restored.ok, true);
  } finally {
    closeHarness(harness);
  }
});

test("G2 临期续期：issuedAt 变新、expiresAt 后延，未临期不写", /** 验证运行期续期。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId);
    const before = readSourceConfig(harness.deps.collector!);
    const now = Date.now() + 7 * 60 * 60 * 1000;
    const result = renewDueConfigs(harness.deps.database, harness.deps.collector, now);
    assert.deepEqual(result.renewed, [sourceId]);
    assert.equal(result.failed.length, 0);
    const after = readSourceConfig(harness.deps.collector!);
    assert.equal(after.issuedAt > before.issuedAt, true);
    assert.equal(after.expiresAt > before.expiresAt, true);
    assert.equal(Date.parse(after.expiresAt) - Date.parse(after.issuedAt), CONFIG_VALIDITY_MS);
    const again = renewDueConfigs(harness.deps.database, harness.deps.collector, now + 60_000);
    assert.equal(again.due, 0);
    assert.equal(again.renewed.length, 0);
  } finally {
    closeHarness(harness);
  }
});

test("G2 续期失败留下可查原因，修好后下一次仍能续", /** 验证失败可见且不阻断重试。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId);
    const before = readSourceConfig(harness.deps.collector!);
    const broken = { ...harness.deps.collector!, helperScript: join(harness.workspace, "missing-helper.ps1") };
    const now = Date.now() + 7 * 60 * 60 * 1000;
    const failedRun = renewDueConfigs(harness.deps.database, broken, now);
    assert.deepEqual(failedRun.failed, [sourceId]);
    assert.equal(failedRun.renewed.length, 0);
    assert.equal(auditCount(harness.deps, "collector.renew", "CONFIG_RENEW_FAILED"), 1);
    assert.equal(readSourceConfig(harness.deps.collector!).issuedAt, before.issuedAt);
    const retry = renewDueConfigs(harness.deps.database, harness.deps.collector, now);
    assert.deepEqual(retry.renewed, [sourceId]);
  } finally {
    closeHarness(harness);
  }
});

test("G4 建上下文失败留下稳定原因，成功时不多写", /** 验证失败可见。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    prepareSource(harness.deps, projectId);
    renewDueConfigs(harness.deps.database, null);
    assert.equal(auditCount(harness.deps, "collector.renew", "COLLECTOR_CONTEXT_MISSING"), 1);
    restoreEnabledSources(harness.deps.database, null);
    assert.equal(auditCount(harness.deps, "collector.unavailable", "COLLECTOR_CONTEXT_MISSING"), 1);
    const before = auditCount(harness.deps, "collector.renew", "COLLECTOR_CONTEXT_MISSING");
    renewDueConfigs(harness.deps.database, harness.deps.collector, Date.now());
    assert.equal(auditCount(harness.deps, "collector.renew", "COLLECTOR_CONTEXT_MISSING"), before);
  } finally {
    closeHarness(harness);
  }
});

test("G5 断链汇总落到审计，数值变化才新写一条", /** 验证插件健康汇总可见且跟着变。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c01-health-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    prepareSource(harness.deps, projectId);
    const path = join(root, "plugin-health.json");
    writeFileSync(path, JSON.stringify({ sent: 0, dropped: 1403, lastError: "IDENTITY_MISSING", refreshFailures: 210 }), "utf8");
    const state: { value: string | null } = { value: null };
    assert.equal(recordCollectorHealth(harness.deps.database, path, state), true);
    const first = harness.deps.database.get<{ reason: string; result: string }>(
      "SELECT reason, result FROM audit_record WHERE action = 'collector.health' ORDER BY rowid DESC LIMIT 1");
    assert.equal(first?.reason, "sent=0;dropped=1403;lastError=IDENTITY_MISSING;refreshFailures=210");
    assert.equal(first?.result, "failed");
    assert.equal(recordCollectorHealth(harness.deps.database, path, state), false);
    writeFileSync(path, JSON.stringify({ sent: 9, dropped: 0, lastError: "NONE", refreshFailures: 0 }), "utf8");
    assert.equal(recordCollectorHealth(harness.deps.database, path, state), true);
    const latest = harness.deps.database.get<{ reason: string; result: string }>(
      "SELECT reason, result FROM audit_record WHERE action = 'collector.health' ORDER BY rowid DESC LIMIT 1");
    assert.equal(latest?.reason, "sent=9;dropped=0;lastError=NONE;refreshFailures=0");
    assert.equal(latest?.result, "succeeded");
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
