import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, storeApi, queueApi,
  limits, workspace, wait, openPlugin, candidateSession } from './fixture.mjs';

const findings = [];

/** Wait for a controlled observation with a bounded deadline. */
async function until(condition) {
  const deadline = performance.now() + 5000;
  while (!condition() && performance.now() < deadline) await wait(10);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Exercise repeated successful candidates while the same config is well inside its success TTL. */
async function cacheBypass() {
  const fixture = await openPlugin('cache-bypass');
  const original = globalThis.fetch;
  globalThis.fetch = /** Acknowledge synthetic requests without network access. */ async () => ({ ok: true });
  try {
    const before = fixture.runtime.attempts;
    const startsBefore = (fs.readFileSync(join(fixture.ws.base, 'stub-starts.log'), 'utf8').match(/^start /gm) ?? []).length;
    for (let index = 1; index <= 3; index += 1) {
      fixture.events.get('session/created')(candidateSession());
      await until(/** Await this request's completion before sending the next one. */ () => fixture.runtime.counters.sent === index);
    }
    const extra = fixture.runtime.attempts - before;
    const startsAfter = (fs.readFileSync(join(fixture.ws.base, 'stub-starts.log'), 'utf8').match(/^start /gm) ?? []).length;
    assert.equal(extra, 3);
    assert.equal(startsAfter - startsBefore, 3);
    findings.push({ id: 'B01-success-cache-bypassed', requiredBoundaryPass: false,
      unchangedConfig: true, candidateEvents: 3, extraRefreshes: extra, extraHelperStarts: startsAfter - startsBefore });
  } finally {
    api.disposeRuntime(fixture.runtime);
    globalThis.fetch = original;
  }
}

/** Detect the indirect synchronous read during a complete background refresh, with a synthetic disk delay. */
async function indirectSyncRead() {
  const ws = workspace('indirect-sync');
  const runtime = api.createRuntime(helper, ws.base, limits);
  const original = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = /** Delay only this fixture's pointer read to reveal same-thread blocking. */ (path, options) => {
    if (resolve(path) === resolve(ws.pointer)) {
      reads += 1;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    const started = performance.now();
    const heartbeat = new Promise(/** Observe when the ten-millisecond heartbeat can run. */ done => {
      setTimeout(/** Return measured elapsed time, not a product threshold. */ () => done(performance.now() - started), 10);
    });
    api.requestRefresh(runtime);
    const elapsed = await heartbeat;
    await api.awaitRefresh(runtime);
    assert.equal(reads, 1);
    assert.ok(elapsed >= 90);
    findings.push({ id: 'B02-indirect-sync-read', requiredBoundaryPass: false, pointerReads: reads,
      injectedDelayMs: 100, heartbeatDueMs: 10, heartbeatActualMs: Math.round(elapsed) });
  } finally {
    api.disposeRuntime(runtime);
    fs.readFileSync = original;
    syncBuiltinESMExports();
  }
}

/** Compare synchronous and asynchronous validation of a junction wholly inside the isolated fixture. */
async function junctionValidation() {
  const ws = workspace('junction');
  const external = join(root, 'synthetic-other-root');
  const link = join(ws.base, 'run-link');
  assert.ok(resolve(link).startsWith(resolve(root)) && resolve(external).startsWith(resolve(root)));
  fs.mkdirSync(external);
  fs.symlinkSync(external, link, 'junction');
  storeApi.writeCurrentRunPointer(ws.base, link);
  const sync = storeApi.readCurrentRunPointerState(ws.base);
  const asyncResult = await storeApi.readCurrentRunPointerStateAsync(ws.base);
  assert.equal(sync, null);
  assert.notEqual(asyncResult, null);
  findings.push({ id: 'B03-link-validation-diverged', requiredBoundaryPass: false,
    syncRejected: true, asyncAccepted: true, scope: 'pointer validator only; no real config or transmission' });
}

/** Closing the queue during a send must not let a late result mutate its cleared accounting. */
async function queueCloseResult() {
  let finish;
  const queue = new queueApi.ObservationQueue(/** Hold the in-flight send until after close. */ () => {
    return new Promise(/** Store the fake send completion. */ done => { finish = done; });
  });
  queue.enqueue({ eventIdentity: 'synthetic-event', payload: '{}' });
  const draining = queue.drain();
  queue.close();
  assert.equal(queue.state.bytes, 0);
  finish('sent');
  await draining;
  assert.equal(queue.state.bytes, -2);
  assert.equal(queue.state.sent, 1);
  findings.push({ id: 'B04-queue-close-accounting', requiredBoundaryPass: false, state: queue.state });
}

/** Pause the final async pointer read, dispose, then prove the completion can still restore raw state. */
async function finalReadDisposal() {
  const ws = workspace('final-read');
  const runtime = api.createRuntime(helper, ws.base, limits);
  const original = fsp.readFile;
  let calls = 0;
  let release;
  const gate = new Promise(/** Save the final-read release function. */ done => { release = done; });
  fsp.readFile = /** Hold only the second async pointer read, after the existing generation check. */ async (path, options) => {
    if (resolve(path) === resolve(ws.pointer) && ++calls === 2) await gate;
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    api.requestRefresh(runtime);
    await until(/** Wait for the final verification read to pause. */ () => calls === 2);
    api.disposeRuntime(runtime);
    release();
    await api.awaitRefresh(runtime);
    assert.equal(runtime.disposed, true);
    assert.notEqual(runtime.snapshot, null);
    assert.equal(api.currentConfig(runtime), null);
    findings.push({ id: 'B05-late-refresh-writeback', requiredBoundaryPass: false,
      disposed: true, rawSnapshotRestored: true, publicConfigStillBlocked: true });
  } finally {
    release();
    api.disposeRuntime(runtime);
    fsp.readFile = original;
    syncBuiltinESMExports();
  }
}

await cacheBypass();
await indirectSyncRead();
await junctionValidation();
await queueCloseResult();
await finalReadDisposal();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Isolated fixed source, fake host/helper/HTTP, synthetic delay and test-only junction. No real host access.',
  harnessAssertions: 'Expected defects reproduced; zero exit is not a product pass.', findings };
fs.writeFileSync(join(root, 'regression-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
