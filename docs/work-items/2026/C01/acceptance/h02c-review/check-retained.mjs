import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, configApi, storeApi,
  limits, workspace, wait, openPlugin, candidateSession } from './fixture.mjs';

const checks = [];

/** Wait until a fixture condition is true, with a fixed upper bound. */
async function until(condition) {
  const deadline = performance.now() + 5000;
  while (!condition() && performance.now() < deadline) await wait(10);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Recheck cancellation while the controlled helper is running. */
async function disposal() {
  const ws = workspace('dispose');
  fs.writeFileSync(join(ws.base, 'stub-hang.txt'), '1');
  const runtime = api.createRuntime(helper, ws.base, limits);
  api.requestRefresh(runtime);
  await until(/** The helper log proves it has started before disposal. */ () => fs.existsSync(join(ws.base, 'stub-starts.log')));
  api.disposeRuntime(runtime);
  api.disposeRuntime(runtime);
  await api.awaitRefresh(runtime);
  assert.equal(runtime.snapshot, null);
  checks.push({ id: 'D01-helper-pending', pass: true });
}

/** Invalid pointers must not select a still-valid older configuration. */
async function invalidPointer() {
  const ws = workspace('invalid-pointer');
  fs.unlinkSync(ws.pointer);
  const missing = await configApi.loadCurrentConfig(helper, ws.base, new Date(), { limits: limits.scan });
  fs.writeFileSync(ws.pointer, '{broken');
  const corrupt = await configApi.loadCurrentConfig(helper, ws.base, new Date(), { limits: limits.scan });
  storeApi.writeCurrentRunPointer(ws.base, join(ws.base, 'run-missing'));
  const target = await configApi.loadCurrentConfig(helper, ws.base, new Date(), { limits: limits.scan });
  assert.deepEqual([missing.ok, corrupt.ok, target.ok], [false, false, false]);
  checks.push({ id: 'D02-invalid-pointer', pass: true, cases: 3 });
}

/** A switch after the helper starts must discard the older result. */
async function switchDuringRead() {
  const ws = workspace('switch');
  fs.writeFileSync(join(ws.base, 'stub-hang.txt'), '1');
  const runtime = api.createRuntime(helper, ws.base, limits);
  api.requestRefresh(runtime);
  await until(/** Wait for the old run to enter the helper. */ () => fs.existsSync(join(ws.base, 'stub-starts.log')));
  storeApi.writeCurrentRunPointer(ws.base, ws.newer);
  await api.awaitRefresh(runtime);
  assert.equal(runtime.snapshot, null);
  assert.equal(runtime.lastError, 'CONFIG_CHANGED_DURING_READ');
  checks.push({ id: 'D03-switch', pass: true });
  api.disposeRuntime(runtime);
}

/** Deleting a pointer after a successful refresh must be recognized as stale. */
async function deletion() {
  const ws = workspace('delete');
  const runtime = api.createRuntime(helper, ws.base, limits);
  api.requestRefresh(runtime);
  await api.awaitRefresh(runtime);
  assert.notEqual(api.currentConfig(runtime), null);
  fs.unlinkSync(ws.pointer);
  assert.equal(await api.isSnapshotStale(runtime), true);
  checks.push({ id: 'D04-staleness', pass: true, scope: 'staleness predicate only' });
  api.disposeRuntime(runtime);
}

/** Async diagnostic failures must enter backoff despite further events. */
async function healthRetry() {
  const runtime = api.createRuntime(helper, workspace('health-failure').base, limits);
  const original = fsp.mkdir;
  let attempts = 0;
  fsp.mkdir = /** Inject rejection only into the fixture diagnostic path. */ async (path, options) => {
    if (resolve(path).startsWith(resolve(process.env.LOCALAPPDATA))) {
      attempts += 1;
      throw new Error('SYNTHETIC_WRITE_FAILURE');
    }
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    api.noteEvent(runtime, 'dropped', 'test');
    await until(/** Await the first recorded failure. */ () => runtime.healthFailures === 1);
    for (let index = 0; index < 20; index += 1) api.noteEvent(runtime, 'dropped', 'test');
    await wait(50);
    assert.equal(attempts, 1);
    checks.push({ id: 'D05-failure-backoff', pass: true, attempts });
  } finally {
    api.disposeRuntime(runtime);
    fsp.mkdir = original;
    syncBuiltinESMExports();
  }
}

/** Forced refresh requests must still respect failed-config backoff. */
async function forcedBackoff() {
  const ws = workspace('force');
  fs.writeFileSync(join(ws.base, 'stub-fail.flag'), '');
  const runtime = api.createRuntime(helper, ws.base, limits);
  api.requestRefresh(runtime);
  await api.awaitRefresh(runtime);
  const attempts = runtime.attempts;
  for (let index = 0; index < 20; index += 1) api.requestRefresh(runtime, { force: true });
  assert.equal(runtime.attempts, attempts);
  checks.push({ id: 'failed-config-force-backoff', pass: true });
  api.disposeRuntime(runtime);
}

/** Direct callback stack must not synchronously read the pointer; this does not cover later background work. */
async function directCallback() {
  const fixture = await openPlugin('callback');
  const originalRead = fs.readFileSync;
  let inside = false;
  let reads = 0;
  fs.readFileSync = /** Count only pointer reads before the callback returns. */ (path, options) => {
    if (inside && resolve(path) === resolve(fixture.ws.pointer)) reads += 1;
    return originalRead(path, options);
  };
  syncBuiltinESMExports();
  try {
    inside = true;
    fixture.events.get('session/created')(candidateSession());
    inside = false;
    assert.equal(reads, 0);
    checks.push({ id: 'A01-direct-stack-only', pass: true, synchronousReads: 0 });
  } finally {
    inside = false;
    api.disposeRuntime(fixture.runtime);
    await api.awaitRefresh(fixture.runtime);
    fs.readFileSync = originalRead;
    syncBuiltinESMExports();
  }
}

/** Candidate HTTP receives lifecycle cancellation, and a late response does not increment sent. */
async function candidateCancellation() {
  const fixture = await openPlugin('request');
  const original = globalThis.fetch;
  let signal;
  let finish;
  globalThis.fetch = /** Hold a fake response without using the network. */ (_url, options) => {
    signal = options.signal;
    return new Promise(/** Save the fixture completion function. */ done => { finish = done; });
  };
  try {
    fixture.events.get('session/created')(candidateSession());
    await until(/** Wait for a real request attempt by the plugin. */ () => signal !== undefined);
    fixture.events.get('dispose')();
    assert.equal(signal.aborted, true);
    finish({ ok: true });
    await wait(10);
    assert.equal(fixture.runtime.counters.sent, 0);
    checks.push({ id: 'A02-candidate-only', pass: true, aborted: true, sentAfterDispose: 0 });
  } finally {
    finish?.({ ok: true });
    api.disposeRuntime(fixture.runtime);
    globalThis.fetch = original;
  }
}

/** Hold async diagnostic mkdir and verify heartbeat progress before allowing the operation to complete. */
async function slowDiagnostic() {
  const runtime = api.createRuntime(helper, workspace('slow-health').base, limits);
  const original = fsp.mkdir;
  let release;
  let entered = false;
  const gate = new Promise(/** Store release for the controlled async write. */ done => { release = done; });
  fsp.mkdir = /** Hold only the fixture diagnostic directory operation. */ async (path, options) => {
    if (resolve(path).startsWith(resolve(process.env.LOCALAPPDATA))) { entered = true; await gate; }
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    api.noteEvent(runtime, 'dropped', 'test');
    await until(/** Wait until the async file operation is held. */ () => entered);
    await wait(20);
    checks.push({ id: 'A03-held-async-write', pass: true, heartbeatProgressBeforeRelease: true });
    release();
    await until(/** Wait for the completed write to clear dirty state. */ () => !runtime.healthDirty);
  } finally {
    release();
    api.disposeRuntime(runtime);
    fsp.mkdir = original;
    syncBuiltinESMExports();
  }
}

await disposal();
await invalidPointer();
await switchDuringRead();
await deletion();
await healthRetry();
await forcedBackoff();
await directCallback();
await candidateCancellation();
await slowDiagnostic();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Nine specific isolated behaviors; not whole H02-A or C01 acceptance.', checks };
fs.writeFileSync(join(root, 'fix-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
