import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, storeApi, queueApi,
  limits, workspace, wait, openPlugin, candidateSession } from './fixture.mjs';

const checks = [];

/** Wait for a controlled observation, failing after a bounded fixture timeout. */
async function until(condition) {
  const deadline = performance.now() + 5000;
  while (!condition() && performance.now() < deadline) await wait(10);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Count real starts recorded by the fake configuration helper. */
function helperStarts(base) {
  return (fs.readFileSync(join(base, 'stub-starts.log'), 'utf8').match(/^start /gm) ?? []).length;
}

/** Exercise the real entry with three unchanged, successful candidate requests. */
async function successCache() {
  const fixture = await openPlugin('success-cache');
  const original = globalThis.fetch;
  globalThis.fetch = /** Acknowledge without any network access. */ async () => ({ ok: true });
  try {
    const before = fixture.runtime.attempts;
    const startsBefore = helperStarts(fixture.ws.base);
    for (let index = 1; index <= 3; index += 1) {
      fixture.events.get('session/created')(candidateSession());
      await until(/** Await each candidate before generating another. */ () => fixture.runtime.counters.sent === index);
    }
    const extra = fixture.runtime.attempts - before;
    const extraStarts = helperStarts(fixture.ws.base) - startsBefore;
    assert.equal(extra, 0);
    assert.equal(extraStarts, 0);
    checks.push({ id: 'B01-success-cache', pass: true, candidates: 3, extraRefreshes: extra, extraHelperStarts: extraStarts });
  } finally {
    api.disposeRuntime(fixture.runtime);
    globalThis.fetch = original;
  }
}

/** Hold a lower-level pointer read and observe heartbeat progress and actual synchronous calls. */
async function completeReadChain() {
  const ws = workspace('complete-read');
  const runtime = api.createRuntime(helper, ws.base, limits);
  const originalSync = fs.readFileSync;
  const originalAsync = fsp.readFile;
  let syncReads = 0;
  let asyncReads = 0;
  let release;
  const gate = new Promise(/** Save release for the controlled lower-level read. */ done => { release = done; });
  fs.readFileSync = /** Count actual synchronous pointer reads. */ (path, options) => {
    if (resolve(path) === resolve(ws.pointer)) syncReads += 1;
    return originalSync(path, options);
  };
  fsp.readFile = /** Hold the config loader's read rather than only the outer runtime reads. */ async (path, options) => {
    if (resolve(path) === resolve(ws.pointer) && ++asyncReads === 2) await gate;
    return originalAsync(path, options);
  };
  syncBuiltinESMExports();
  try {
    api.requestRefresh(runtime);
    await until(/** Confirm the nested read has reached its held state. */ () => asyncReads === 2);
    await wait(20);
    assert.notEqual(runtime.refreshing, null);
    release();
    await api.awaitRefresh(runtime);
    assert.equal(syncReads, 0);
    assert.notEqual(api.currentConfig(runtime), null);
    checks.push({ id: 'B02-complete-read-chain', pass: true, synchronousReads: syncReads,
      asyncPointerReads: asyncReads, heartbeatBeforeRelease: true });
  } finally {
    release();
    api.disposeRuntime(runtime);
    fs.readFileSync = originalSync;
    fsp.readFile = originalAsync;
    syncBuiltinESMExports();
  }
}

/** Compare validators on normal directories and a junction confined to the isolated root. */
async function junctionValidation() {
  const ws = workspace('junction');
  assert.notEqual(storeApi.readCurrentRunPointerState(ws.base), null);
  assert.notEqual(await storeApi.readCurrentRunPointerStateAsync(ws.base), null);
  const target = join(root, 'synthetic-junction-target');
  const link = join(ws.base, 'run-link');
  fs.mkdirSync(target);
  fs.symlinkSync(target, link, 'junction');
  storeApi.writeCurrentRunPointer(ws.base, link);
  assert.equal(storeApi.readCurrentRunPointerState(ws.base), null);
  assert.equal(await storeApi.readCurrentRunPointerStateAsync(ws.base), null);
  checks.push({ id: 'B03-junction', pass: true, normalAccepted: true, junctionRejectedByBoth: true });
}

/** Test each late outcome with a second pending item, repeated close and a fresh enqueue attempt. */
async function lateQueueResult(outcome) {
  let finish;
  let sends = 0;
  const queue = new queueApi.ObservationQueue(/** Hold the first send; no HTTP is performed. */ () => {
    sends += 1;
    return new Promise(/** Save completion for the held send. */ done => { finish = done; });
  });
  queue.enqueue({ eventIdentity: 'synthetic-first', payload: '{}' });
  queue.enqueue({ eventIdentity: 'synthetic-second', payload: '{}' });
  const draining = queue.drain();
  queue.close();
  queue.close();
  const afterClose = { ...queue.state };
  finish(outcome);
  await draining;
  assert.deepEqual(queue.state, afterClose);
  assert.equal(queue.state.bytes, 0);
  assert.equal(sends, 1);
  assert.equal(queue.enqueue({ eventIdentity: 'synthetic-third', payload: '{}' }), false);
  return { outcome, sends, state: queue.state };
}

/** Pause the final verification read, dispose, then inspect raw state after completion. */
async function finalReadDisposal() {
  const ws = workspace('final-read');
  const runtime = api.createRuntime(helper, ws.base, limits);
  const original = fsp.readFile;
  let calls = 0;
  let release;
  const gate = new Promise(/** Retain release for the final verification read. */ done => { release = done; });
  fsp.readFile = /** The fixed source has three async pointer reads, with final validation third. */ async (path, options) => {
    if (resolve(path) === resolve(ws.pointer) && ++calls === 3) await gate;
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    api.requestRefresh(runtime);
    await until(/** Ensure disposal occurs at the final await, not the helper. */ () => calls === 3);
    api.disposeRuntime(runtime);
    const afterDispose = JSON.stringify({ snapshot: runtime.snapshot, success: runtime.lastSuccessAt, health: runtime.health });
    release();
    await api.awaitRefresh(runtime);
    const unchanged = JSON.stringify({ snapshot: runtime.snapshot, success: runtime.lastSuccessAt, health: runtime.health }) === afterDispose;
    assert.equal(api.currentConfig(runtime), null);
    checks.push({ id: 'B05-final-read-disposal', pass: unchanged, pointerReads: calls, stateUnchanged: unchanged, rawSnapshotRestored: runtime.snapshot !== null, lastSuccessAt: runtime.lastSuccessAt, health: runtime.health });
  } finally {
    release();
    api.disposeRuntime(runtime);
    fsp.readFile = original;
    syncBuiltinESMExports();
  }
}

await successCache();
await completeReadChain();
await junctionValidation();
const queueCases = [];
for (const outcome of ['sent', 'failed', 'retry']) queueCases.push(await lateQueueResult(outcome));
checks.push({ id: 'B04-late-queue-results', pass: true, cases: queueCases });
await finalReadDisposal();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Five prior counterexamples, isolated fixed source; not whole-stage acceptance.', checks };
fs.writeFileSync(join(root, 'boundary-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
