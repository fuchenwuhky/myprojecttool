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

/** 写一份与盘上真实插件同形状的健康文件：counters 在里层，另带 queue／snapshotAgeMs 等字段。 */
function realHealth(counters: { sent: number; dropped: number; config: number }, lastError: string): string {
  return JSON.stringify({ activated: true, name: "myprojecttool-c01-collector", inject: ["sessions"],
    configRefLength: 63, helperExists: true, configState: "unavailable", lastError,
    lastErrorAt: "2026-11-04T13:06:58.559Z", sourceId: null, confirmedSessions: 0, snapshotAgeMs: null,
    refreshing: false, refreshAttempts: 497, refreshFailures: 497, nextAttemptInMs: 11125,
    healthAttempts: 706, healthFailures: 0, healthOversized: false,
    counters: { seen: counters.dropped + counters.sent, dropped: counters.dropped, sent: counters.sent,
      failed: 0, queued: 0, byReason: { config: counters.config } },
    updatedAt: "2026-11-04T13:07:47.434Z" });
}

/** 审计里动作与原因都匹配的条数。 */
function auditCount(deps: Parameters<typeof prepareSource>[0], action: string, reason: string): number {
  const row = deps.database.get<{ n: number }>("SELECT COUNT(*) AS n FROM audit_record WHERE action = ? AND reason = ?",
    [action, reason]);
  return row?.n ?? 0;
}

test("G1a 过期配置被插件判为 CONFIG_EXPIRED", /** 复现断链反例之一。 */ () => {
  const harness = openHarness();
  try {
    const helper = helperScriptPath();
    const roots = prepareConfigRoot(helper, join(harness.workspace, "expired-config"));
    const past = new Date(Date.now() - 60_000).toISOString();
    writeProtectedConfig(helper, roots, { protocolVersion: "C01/1", sourceId: "s-expired", sourceIdentity: "secret",
      port: 0, allowedRoot: null, confirmedSessions: [], bindingVersions: {}, issuedAt: past, expiresAt: past });
    const loaded = loadCollectorConfig(helper, roots, new Date());
    assert.equal(loaded.ok === false ? loaded.reason : "", "CONFIG_EXPIRED");
  } finally {
    closeHarness(harness);
  }
});

test("G1b 空身份配置让插件判为 IDENTITY_MISSING，重写后才恢复", /** 复现断链反例之二（配置层）。 */ () => {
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
    assert.equal(loadCollectorConfig(helper, harness.deps.collector!.roots, new Date()).ok, true);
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
    const after = readSourceConfig(harness.deps.collector!);
    assert.equal(after.issuedAt > before.issuedAt, true);
    assert.equal(Date.parse(after.expiresAt) - Date.parse(after.issuedAt), CONFIG_VALIDITY_MS);
    assert.equal(renewDueConfigs(harness.deps.database, harness.deps.collector, now + 60_000).due, 0);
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
    assert.deepEqual(renewDueConfigs(harness.deps.database, broken, now).failed, [sourceId]);
    assert.equal(auditCount(harness.deps, "collector.renew", "CONFIG_RENEW_FAILED"), 1);
    assert.equal(readSourceConfig(harness.deps.collector!).issuedAt, before.issuedAt);
    assert.deepEqual(renewDueConfigs(harness.deps.database, harness.deps.collector, now).renewed, [sourceId]);
  } finally {
    closeHarness(harness);
  }
});

test("G4 无上下文只留一条可查原因，且不随定时器堆叠", /** 验证失败记录挂到项目、无上下文不反复记录。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    prepareSource(harness.deps, projectId);
    for (let index = 0; index < 3; index += 1) renewDueConfigs(harness.deps.database, null);
    assert.equal(auditCount(harness.deps, "collector.renew", "COLLECTOR_CONTEXT_MISSING"), 0);
    restoreEnabledSources(harness.deps.database, null);
    assert.equal(auditCount(harness.deps, "collector.unavailable", "COLLECTOR_CONTEXT_MISSING"), 1);
    const row = harness.deps.database.get<{ project_id: string | null }>(
      "SELECT project_id FROM audit_record WHERE action = 'collector.unavailable' ORDER BY rowid DESC LIMIT 1");
    assert.equal(row?.project_id, projectId);
    const before = auditCount(harness.deps, "collector.renew", "COLLECTOR_CONTEXT_MISSING");
    renewDueConfigs(harness.deps.database, harness.deps.collector, Date.now());
    assert.equal(auditCount(harness.deps, "collector.renew", "COLLECTOR_CONTEXT_MISSING"), before);
  } finally {
    closeHarness(harness);
  }
});

test("G5 按真实 counters 结构判断链，计数增长不重复写、恢复后翻转", /** 验证 R1／R3 的读取与去重口径。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c01-health-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    prepareSource(harness.deps, projectId);
    const path = join(root, "plugin-health.json");
    writeFileSync(path, realHealth({ sent: 0, dropped: 1403, config: 1403 }, "IDENTITY_MISSING"), "utf8");
    const state: { signal: string | null } = { signal: null };
    assert.equal(recordCollectorHealth(harness.deps.database, path, state), true);
    const first = harness.deps.database.get<{ reason: string; result: string; project_id: string | null }>(
      "SELECT reason, result, project_id FROM audit_record WHERE action = 'collector.health' ORDER BY rowid DESC LIMIT 1");
    assert.equal(first?.reason, "sent=0;dropped=1403;lastError=IDENTITY_MISSING;refreshFailures=497;byReasonConfig=1403");
    assert.equal(first?.result, "failed");
    assert.equal(first?.project_id, projectId);
    writeFileSync(path, realHealth({ sent: 0, dropped: 1600, config: 1600 }, "IDENTITY_MISSING"), "utf8");
    assert.equal(recordCollectorHealth(harness.deps.database, path, state), false);
    writeFileSync(path, realHealth({ sent: 9, dropped: 0, config: 0 }, "NONE"), "utf8");
    assert.equal(recordCollectorHealth(harness.deps.database, path, state), true);
    const latest = harness.deps.database.get<{ result: string }>(
      "SELECT result FROM audit_record WHERE action = 'collector.health' ORDER BY rowid DESC LIMIT 1");
    assert.equal(latest?.result, "succeeded");
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
