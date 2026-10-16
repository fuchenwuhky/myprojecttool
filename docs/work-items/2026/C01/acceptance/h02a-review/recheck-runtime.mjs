import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, configApi, storeApi,
  limits, workspace, wait } from './fixture.mjs';

const checks = [];

/** Recheck disposal while a helper is pending; the old result must not restore the snapshot. */
async function disposal() {
  const ws = workspace('dispose');
  fs.writeFileSync(join(ws.base, 'stub-hang.txt'), '1');
  const runtime = api.createRuntime(helper, ws.base, limits);
  api.requestRefresh(runtime);
  await wait(150);
  api.disposeRuntime(runtime);
  api.disposeRuntime(runtime);
  await api.awaitRefresh(runtime);
  assert.equal(api.currentConfig(runtime), null);
  checks.push({ id: 'D01-snapshot', pass: true, disposed: runtime.disposed, snapshotRestored: false });
}

/** Missing, corrupt and missing-target pointers must never select the older still-valid config. */
async function invalidPointer() {
  const ws = workspace('invalid-pointer');
  fs.unlinkSync(ws.pointer);
  const missing = await configApi.loadCurrentConfig(helper, ws.base, new Date(), { limits: limits.scan });
  fs.writeFileSync(ws.pointer, '{broken');
  const corrupt = await configApi.loadCurrentConfig(helper, ws.base, new Date(), { limits: limits.scan });
  storeApi.writeCurrentRunPointer(ws.base, join(ws.base, 'run-missing'));
  const target = await configApi.loadCurrentConfig(helper, ws.base, new Date(), { limits: limits.scan });
  assert.deepEqual([missing.ok, corrupt.ok, target.ok], [false, false, false]);
  checks.push({ id: 'D02-invalid-pointer', pass: true, oldConfigSelected: false, cases: 3 });
}

/** Switching the pointer during a slow read must discard the result of the older run. */
async function switchDuringRead() {
  const ws = workspace('switch');
  fs.writeFileSync(join(ws.base, 'stub-hang.txt'), '1');
  const runtime = api.createRuntime(helper, ws.base, limits);
  api.requestRefresh(runtime);
  storeApi.writeCurrentRunPointer(ws.base, ws.newer);
  await api.awaitRefresh(runtime);
  assert.equal(api.currentConfig(runtime), null);
  assert.equal(runtime.lastError, 'CONFIG_CHANGED_DURING_READ');
  checks.push({ id: 'D03-switch', pass: true, error: runtime.lastError });
  api.disposeRuntime(runtime);
}

/** A pointer removed after successful refresh must be recognized as stale. */
async function deletion() {
  const ws = workspace('delete');
  const runtime = api.createRuntime(helper, ws.base, limits);
  api.requestRefresh(runtime);
  await api.awaitRefresh(runtime);
  assert.notEqual(api.currentConfig(runtime), null);
  fs.unlinkSync(ws.pointer);
  assert.equal(api.isSnapshotStale(runtime), true);
  checks.push({ id: 'D04-staleness', pass: true, stale: true, scope: 'staleness predicate only' });
  api.disposeRuntime(runtime);
}

/** Diagnostic failures must be throttled even if many more events arrive during the backoff. */
async function healthRetry() {
  const ws = workspace('health-failure');
  const runtime = api.createRuntime(helper, ws.base, limits);
  const original = fs.mkdirSync;
  let attempts = 0;
  fs.mkdirSync = /** Inject failure only inside this fixture's diagnostic directory. */ (path, options) => {
    if (resolve(path).startsWith(resolve(process.env.LOCALAPPDATA))) {
      attempts += 1;
      throw new Error('SYNTHETIC_WRITE_FAILURE');
    }
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    api.noteEvent(runtime, 'dropped', 'test');
    await wait(50);
    assert.equal(attempts, 1);
    for (let index = 0; index < 20; index += 1) api.noteEvent(runtime, 'dropped', 'test');
    await wait(50);
    assert.equal(attempts, 1);
    checks.push({ id: 'D05-failed-write-backoff', pass: true, attempts });
  } finally {
    api.disposeRuntime(runtime);
    fs.mkdirSync = original;
    syncBuiltinESMExports();
  }
}

/** Forced requests must not skip failure backoff. */
async function forcedBackoff() {
  const ws = workspace('force');
  fs.writeFileSync(join(ws.base, 'stub-fail.flag'), '');
  const runtime = api.createRuntime(helper, ws.base, limits);
  api.requestRefresh(runtime);
  await api.awaitRefresh(runtime);
  const attempts = runtime.attempts;
  for (let index = 0; index < 20; index += 1) api.requestRefresh(runtime, { force: true });
  assert.equal(runtime.attempts, attempts);
  checks.push({ id: 'failure-backoff', pass: true, forcedRequests: 20, extraAttempts: 0 });
  api.disposeRuntime(runtime);
}

await disposal();
await invalidPointer();
await switchDuringRead();
await deletion();
await healthRetry();
await forcedBackoff();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Synthetic helper and fixed source; checks cover only the named behaviors, not whole D01-D05 acceptance.', checks };
fs.writeFileSync(join(root, 'runtime-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
