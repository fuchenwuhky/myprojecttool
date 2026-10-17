import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { commit, stage, output, h, setup, discover, readSourceConfig } from './fixture.mjs';

const { restoreEnabledSources } = await import(pathToFileURL(join(stage, 'build/tests/packages/service/sources/source.js')));
const store = await import(pathToFileURL(join(stage, 'build/tests/packages/collectors/windows/config-store.js')));

/** Lock only a synthetic encrypted file: reads remain possible, replacement fails until stdin releases it. */
async function lockSyntheticFile(file) {
  const script = join(stage, 'hold-synthetic-config.ps1');
  fs.writeFileSync(script, 'param([string]$Target)\n$handle=[IO.File]::Open($Target,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)\ntry { [Console]::WriteLine("READY"); [Console]::ReadLine() | Out-Null } finally { $handle.Dispose() }\n');
  const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-File', script, file],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  await new Promise(/** Require a successful lock before probing; timeout only terminates this owned helper. */ (resolve, reject) => {
    const timer = setTimeout(/** Stop a helper that failed to become ready. */ () => { child.kill(); reject(Error('LOCK_TIMEOUT')); }, 10000);
    child.stdout.once('data', /** Accept only the fixed ready marker. */ data => {
      clearTimeout(timer); data.toString().includes('READY') ? resolve() : reject(Error('LOCK_NOT_READY'));
    });
    child.once('error', /** Surface helper startup failure. */ error => { clearTimeout(timer); reject(error); });
  });
  return child;
}

/** Release the owned helper normally and wait until the operating system lock is gone. */
async function unlock(child) {
  const closed = new Promise(/** Observe only this helper's exit. */ resolve => child.once('close', resolve));
  child.stdin.end('\n');
  await closed;
}

/** Report permission facts and audit counts without retaining the configuration identity. */
function facts(f) {
  const db = f.deps.database;
  const config = readSourceConfig(f.deps.collector);
  return {
    enabled: db.get('SELECT enabled FROM source WHERE id = ?', [f.sourceId]).enabled === 1,
    activeIdentities: db.get('SELECT COUNT(*) n FROM source_identity WHERE source_id = ? AND revoked_at IS NULL', [f.sourceId]).n,
    configActive: config.sourceIdentity.length > 0 && Date.parse(config.expiresAt) > Date.now(),
    confirmedCount: config.confirmedSessions.length,
    failedWrites: db.get("SELECT COUNT(*) n FROM audit_record WHERE action = 'source.configInvalidated' AND result = 'failed'").n,
    successfulWrites: db.get("SELECT COUNT(*) n FROM audit_record WHERE action = 'source.configInvalidated' AND result = 'succeeded'").n
  };
}

/** Reproduce a real replacement failure, remove it, then test ordinary reconciliation and explicit recovery separately. */
async function checkRetry() {
  const f = setup('synthetic-write-retry');
  let locker;
  try {
    discover(f);
    const bound = h.expectSuccess(h.call(f.deps, 'run.bind', f.target));
    locker = await lockSyntheticFile(join(f.deps.collector.roots.run, 'plugin-config.dat'));
    f.deps.database.run('UPDATE directory_grant SET revoked_at = ? WHERE id = (SELECT directory_grant_id FROM project WHERE id = ?)',
      [new Date().toISOString(), f.projectId]);
    const request = { ...f.target, stageId: f.plan.stageIds[1] };
    const first = h.call(f.deps, 'run.bind', request, { expectedRevision: bound.run.revision });
    const blocked = facts(f);
    await unlock(locker); locker = undefined;
    const second = h.call(f.deps, 'run.bind', request, { expectedRevision: bound.run.revision });
    const retried = facts(f);
    restoreEnabledSources(f.deps.database, f.deps.collector);
    const recovered = facts(f);
    return [
      { id: 'V04-write-failure-visible-and-database-revoked', pass: first.error === 'SERVICE_UNAVAILABLE'
        && !blocked.enabled && blocked.activeIdentities === 0 && blocked.configActive && blocked.failedWrites > 0,
        error: first.error, ...blocked },
      { id: 'V05-next-write-reconciles-after-lock-release', pass: !retried.configActive && retried.confirmedCount === 0,
        error: second.error, ...retried },
      { id: 'explicit-same-context-recovery', pass: !recovered.configActive && recovered.confirmedCount === 0, ...recovered }
    ];
  } finally {
    if (locker) await unlock(locker);
    f.deps.database.close();
  }
}

/** Check recovery after a reported write failure, then after creating a fresh run directory as startup does. */
function checkReportedFailure() {
  const f = setup('synthetic-reported-write-failure');
  try {
    discover(f);
    const bound = h.expectSuccess(h.call(f.deps, 'run.bind', f.target));
    f.deps.database.run('UPDATE directory_grant SET revoked_at = ? WHERE id = (SELECT directory_grant_id FROM project WHERE id = ?)',
      [new Date().toISOString(), f.projectId]);
    const collector = f.deps.collector;
    const broken = { ...f.deps, collector: { ...collector,
      roots: { base: join(f.workspace, 'missing-config-root'), run: join(f.workspace, 'missing-config-root', 'run') } } };
    const request = { ...f.target, stageId: f.plan.stageIds[1] };
    const first = h.call(broken, 'run.bind', request, { expectedRevision: bound.run.revision });
    const initial = facts(f);
    const second = h.call(f.deps, 'run.bind', request, { expectedRevision: bound.run.revision });
    const after = facts(f);
    const nextRoots = store.prepareConfigRoot(collector.helperScript, collector.roots.base);
    const nextContext = { ...collector, roots: nextRoots };
    const restored = restoreEnabledSources(f.deps.database, nextContext);
    const pointer = store.readCurrentRunPointerState(collector.roots.base);
    const pointed = store.readProtectedConfig(collector.helperScript, { base: collector.roots.base, run: pointer.run });
    const pointerActive = pointed.sourceIdentity.length > 0 && Date.parse(pointed.expiresAt) > Date.now();
    return [
      { id: 'reported-failure-keeps-database-revoked', pass: first.error === 'SERVICE_UNAVAILABLE'
        && !initial.enabled && initial.activeIdentities === 0 && initial.failedWrites > 0, error: first.error, ...initial },
      { id: 'V05-retry-after-reported-failure', pass: !after.configActive && after.confirmedCount === 0,
        error: second.error, ...after },
      { id: 'V06-fresh-run-recovery-invalidates-pointed-config', pass: !pointerActive,
        freshRunCreated: nextRoots.run !== collector.roots.run, restored,
        pointerStillOldRun: pointer.run === collector.roots.run, pointerConfigActive: pointerActive,
        pointerConfirmedCount: pointed.confirmedSessions.length }
    ];
  } finally { f.deps.database.close(); }
}

/** Model the previously observed false-success state, which predates the new persistent failure marker. */
function checkLegacyUnmarked() {
  const f = setup('synthetic-legacy-unmarked');
  try {
    discover(f);
    const bound = h.expectSuccess(h.call(f.deps, 'run.bind', f.target));
    const now = new Date().toISOString();
    f.deps.database.run('UPDATE directory_grant SET revoked_at = ? WHERE id = (SELECT directory_grant_id FROM project WHERE id = ?)',
      [now, f.projectId]);
    f.deps.database.run('UPDATE source_identity SET revoked_at = ? WHERE source_id = ?', [now, f.sourceId]);
    f.deps.database.run("UPDATE source SET enabled = 0, connection_state = 'unavailable', config_invalidation_failed = 0 WHERE id = ?",
      [f.sourceId]);
    const before = facts(f);
    const response = h.call(f.deps, 'run.bind', { ...f.target, stageId: f.plan.stageIds[1] },
      { expectedRevision: bound.run.revision });
    const after = facts(f);
    return { id: 'V05-legacy-unmarked-retry', pass: !after.configActive && after.confirmedCount === 0,
      setupOldConfigActive: before.configActive, error: response.error, ...after };
  } finally { f.deps.database.close(); }
}

const report = { commit, recordedAt: new Date().toISOString(), checks: [...await checkRetry(), ...checkReportedFailure(), checkLegacyUnmarked()],
  scope: 'Synthetic lock and missing-context faults; actual dispatch/SQLite/DPAPI. Recovery functions exercised in old and fresh run contexts; no actual application restart.' };
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
