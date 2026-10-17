import fs from 'node:fs';
import { dirname, join } from 'node:path';
import { commit, output, h, setup, discover, readSourceConfig, observe } from './fixture.mjs';

const checks = [];

/** Exercise real directory validation with positive controls and a revoked grant that still exists. */
function directoryAuthority() {
  const f = setup('synthetic-directory');
  const child = join(f.workspace, 'permitted-child');
  const other = fs.mkdtempSync(join(dirname(f.workspace), 'ungranted-'));
  fs.mkdirSync(child);
  const link = join(f.workspace, 'directory-link');
  fs.symlinkSync(other, link, 'junction');
  const register = /** Register one source through the same service entry used by the product. */ allowedRoot =>
    h.call(f.deps, 'source.register', { projectId: f.projectId, toolName: 'synthetic-tool',
      toolVersion: 'test', entryKind: 'desktop-plugin', allowedRoot });
  const count = /** Count only sources in the isolated project. */ () =>
    f.deps.database.get('SELECT COUNT(*) AS n FROM source WHERE project_id = ?', [f.projectId]).n;
  try {
    for (const [name, path, allowed] of [['within', child, true], ['outside', other, false],
      ['parent', dirname(f.workspace), false], ['junction', link, false], ['absent', join(child, 'absent'), false]]) {
      const before = count();
      const result = register(path);
      checks.push({ id: `F04a-${name}`, pass: result.ok === allowed && count() === before + Number(allowed),
        accepted: result.ok, error: result.error ?? null, sourceDelta: count() - before });
    }
    f.deps.database.run('UPDATE directory_grant SET revoked_at = ? WHERE id = (SELECT directory_grant_id FROM project WHERE id = ?)',
      [new Date().toISOString(), f.projectId]);
    const before = count();
    const result = register(child);
    checks.push({ id: 'F04a-revoked', pass: !result.ok && count() === before,
      accepted: result.ok, error: result.error ?? null, sourceDelta: count() - before,
      boundary: 'Grant row still exists with revoked_at set; not a deleted row.' });
  } finally { f.deps.database.close(); }
}

/** Check declared runs at both config export and the independent receiver, then compare a verified positive control. */
async function receiverAuthority() {
  const f = setup('synthetic-declared');
  try {
    const bound = h.expectSuccess(h.call(f.deps, 'run.bind', f.target));
    const config = readSourceConfig(f.deps.collector);
    const excluded = !config.confirmedSessions.includes(f.target.sessionRef) && !config.bindingVersions[f.target.sessionRef];
    const received = await observe(f, bound, 1);
    checks.push({ id: 'F04b-config-exclusion', pass: bound.run.sessionCheck === 'declared' && excluded,
      sessionCheck: bound.run.sessionCheck, excluded });
    checks.push({ id: 'F04b-receiver-recheck', pass: received.status !== 200 ||
      (received.pendingReview === true && !received.taskAttributed && !received.bindingAttributed), ...received,
      boundary: 'Authenticated minimal input carries declared run binding IDs; must not acquire confirmed attribution.' });
    discover(f);
    const verified = h.expectSuccess(h.call(f.deps, 'run.bind', { ...f.target, stageId: f.plan.stageIds[1] },
      { expectedRevision: bound.run.revision }));
    const good = await observe(f, verified, 2);
    checks.push({ id: 'F04b-verified-positive', pass: verified.run.sessionCheck === 'verified' && good.status === 200
      && !good.pendingReview && good.taskAttributed && good.bindingAttributed, ...good });
    const switched = h.expectSuccess(h.call(f.deps, 'run.bind', { ...f.target, stageId: f.plan.stageIds[2] },
      { expectedRevision: verified.run.revision }));
    checks.push({ id: 'F05-confirmation-retained', pass: switched.run.sessionCheck === 'verified',
      before: verified.run.sessionCheck, after: switched.run.sessionCheck });
  } finally { f.deps.database.close(); }
}

/** Expire an unconfirmed candidate without invoking the optional list cleanup before binding it. */
function expiredCandidate() {
  const f = setup('synthetic-expired-candidate');
  try {
    discover(f);
    f.deps.database.run('UPDATE source SET discovery_expires_at = ? WHERE id = ?', ['2000-01-01T00:00:00.000Z', f.sourceId]);
    f.deps.database.run('UPDATE ingress_session_candidate SET window_expires_at = ? WHERE source_id = ?',
      ['2000-01-01T00:00:00.000Z', f.sourceId]);
    const before = f.deps.database.get('SELECT confirmed_at FROM ingress_session_candidate WHERE source_id = ?', [f.sourceId]);
    const result = h.call(f.deps, 'run.bind', f.target);
    const config = readSourceConfig(f.deps.collector);
    const row = f.deps.database.get('SELECT confirmed_at FROM ingress_session_candidate WHERE source_id = ?', [f.sourceId]);
    const promoted = row?.confirmed_at != null;
    const included = config.confirmedSessions.includes(f.target.sessionRef);
    checks.push({ id: 'F04b-expired-candidate', pass: !promoted && !included,
      wasUnconfirmed: before.confirmed_at === null, bindAccepted: result.ok,
      sessionCheck: result.ok ? result.data.run.sessionCheck : null, promoted, included,
      boundary: 'Both stored expiry fields precede now; no source.read call to mask missing validation on bind.' });
  } finally { f.deps.database.close(); }
}

directoryAuthority();
await receiverAuthority();
expiredCandidate();
const report = { commit, recordedAt: new Date().toISOString(), node: process.version, checks,
  scope: 'Independent compiled snapshot, fresh synthetic data, real service/SQLite/loopback HTTP; no real host, credentials or external network.' };
fs.writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
