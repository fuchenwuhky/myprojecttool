import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { commit, stage, output, h, setup, discover, observe, readSourceConfig } from './fixture.mjs';

const { restoreEnabledSources } = await import(pathToFileURL(join(stage, 'build/tests/packages/service/sources/source.js')));
const checks = [];

/** Revoke a synthetic existing grant without deleting its history. */
function revoke(f) {
  f.deps.database.run('UPDATE directory_grant SET revoked_at = ? WHERE id = (SELECT directory_grant_id FROM project WHERE id = ?)',
    [new Date().toISOString(), f.projectId]);
}

/** Return only state flags and counts, never the synthetic identity value. */
function facts(f) {
  const row = f.deps.database.get('SELECT enabled, revision, connection_state FROM source WHERE id = ?', [f.sourceId]);
  const config = readSourceConfig(f.deps.collector);
  const identities = f.deps.database.get('SELECT COUNT(*) AS n FROM source_identity WHERE source_id = ? AND revoked_at IS NULL', [f.sourceId]).n;
  return { enabled: row.enabled === 1, revision: row.revision, connection: row.connection_state,
    activeIdentities: identities, configActive: config.sourceIdentity.length > 0 && Date.parse(config.expiresAt) > Date.now(),
    confirmedCount: config.confirmedSessions.length };
}

/** A disabled source must not regain a usable identity/config after its directory grant is revoked. */
function reenable() {
  const f = setup('synthetic-reenable');
  try {
    discover(f);
    h.expectSuccess(h.call(f.deps, 'run.bind', f.target));
    const off = h.expectSuccess(h.call(f.deps, 'source.setEnabled', { projectId: f.projectId, sourceId: f.sourceId, enabled: false },
      { expectedRevision: 2 }));
    const positive = facts(f);
    checks.push({ id: 'normal-disable', pass: !positive.enabled && !positive.configActive && positive.activeIdentities === 0, ...positive });
    revoke(f);
    const result = h.call(f.deps, 'source.setEnabled', { projectId: f.projectId, sourceId: f.sourceId, enabled: true },
      { expectedRevision: off.revision });
    const after = facts(f);
    checks.push({ id: 'V01-reenable-revoked', pass: !result.ok && !after.enabled && !after.configActive && after.activeIdentities === 0,
      accepted: result.ok, error: result.error ?? null, ...after });
  } finally { f.deps.database.close(); }
}

/** A rejected bind must not roll back persistent revocation while leaving file and memory side effects behind. */
function rejectedBind() {
  const f = setup('synthetic-revoked-bind');
  try {
    discover(f);
    const bound = h.expectSuccess(h.call(f.deps, 'run.bind', f.target));
    revoke(f);
    const result = h.call(f.deps, 'run.bind', { ...f.target, stageId: f.plan.stageIds[1] },
      { expectedRevision: bound.run.revision });
    const after = facts(f);
    const audits = f.deps.database.get("SELECT COUNT(*) AS n FROM audit_record WHERE action = 'source.grantRevoked'");
    checks.push({ id: 'V02-rejected-bind-revocation', pass: !result.ok && !after.enabled && after.activeIdentities === 0 && !after.configActive,
      accepted: result.ok, error: result.error ?? null, ...after, revocationAuditCount: audits?.n ?? null });
  } finally { f.deps.database.close(); }
}

/** Receiver-side revocation must invalidate collector configuration too, including after startup recovery. */
async function receiverConfig() {
  const f = setup('synthetic-revoked-http');
  try {
    discover(f);
    const bound = h.expectSuccess(h.call(f.deps, 'run.bind', f.target));
    revoke(f);
    const response = await observe(f, bound, 1);
    const after = facts(f);
    checks.push({ id: 'receiver-rejects-revoked', pass: response.status === 403 && !after.enabled && after.activeIdentities === 0,
      response, ...after });
    checks.push({ id: 'V03-receiver-config-revoked', pass: !after.configActive && after.confirmedCount === 0, ...after });
    const restored = restoreEnabledSources(f.deps.database, f.deps.collector);
    const reopened = facts(f);
    checks.push({ id: 'V03-recovery-config-revoked', pass: !reopened.configActive && reopened.confirmedCount === 0,
      restored, ...reopened });
  } finally { f.deps.database.close(); }
}

reenable();
rejectedBind();
await receiverConfig();
const report = { commit, recordedAt: new Date().toISOString(), checks,
  scope: 'Synthetic grant lifecycle, actual dispatch/SQLite/protected files/loopback receiver; no real host or credentials.' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
