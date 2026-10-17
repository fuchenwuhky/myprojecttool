import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { getEventListeners } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, limits, workspace, wait, openPlugin } from '../fixture.mjs';

const checks = [];

/** Give synthetic cleanup a finite limit without masking the product's resource count. */
async function until(condition) {
  const end = performance.now() + 5000;
  while (!condition() && performance.now() < end) await wait(5);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Hold the known second read (the first nested load); later reads may legitimately be initial or final. */
function nestedProbe(pointer) {
  const original = fsp.readFile;
  const state = { calls: 0, active: 0, peak: 0 };
  let release;
  const gate = new Promise(/** Retain one release for every held nested operation. */ done => { release = done; });
  fsp.readFile = /** Hold only the first nested read; detect additional nested loads using helper ownership separately. */ async (path, options) => {
    if (resolve(path) !== resolve(pointer)) return original(path, options);
    state.calls += 1;
    if (state.calls !== 2) return original(path, options);
    state.active += 1;
    state.peak = Math.max(state.peak, state.active);
    try {
      await gate;
      return await original(path, options);
    } finally {
      state.active -= 1;
    }
  };
  syncBuiltinESMExports();
  return { state, release, restore: /** Restore the native reader after all controlled operations drain. */ () => {
    fsp.readFile = original;
    syncBuiltinESMExports();
  } };
}

/** Exercise cross-round admission through the real inner read, not the product's unused test hook. */
async function nestedAccumulation() {
  const ws = workspace('nested-accumulation');
  const runtime = api.createRuntime(helper, ws.base, { ...limits,
    failureBackoffMs: 20, maxFailureBackoffMs: 20, scan: { ...limits.scan, roundDeadlineMs: 150 } });
  const probe = nestedProbe(ws.pointer);
  const rounds = [];
  try {
    for (let i = 0; i < 5; i += 1) {
      api.requestRefresh(runtime, { force: true });
      await api.awaitRefresh(runtime);
      rounds.push({ attempts: runtime.attempts, failures: runtime.failures,
        activeActualReads: probe.state.active, reportedPointerReads: runtime.pointerReadsInFlight, reportedHelperTasks: runtime.helpersInFlight });
      await wait(Math.max(0, runtime.nextAttemptAt - runtime.clock()) + 10);
    }
    const result = { id: 'D07-nested-read-ownership', pass: probe.state.peak === 1 && probe.state.calls === 6 && runtime.helpersInFlight === 1,
      measuredPeak: probe.state.peak, reportedHelperTasks: runtime.helpersInFlight, totalPointerReadCalls: probe.state.calls, rounds,
      scope: '150ms rounds with 20ms capped backoff; initial reads finish, nested file reads remain held.' };
    const failures = runtime.failures;
    api.disposeRuntime(runtime);
    probe.release();
    await until(/** Completion, rather than outer timeout, releases the internal task slot. */ () => runtime.helpersInFlight === 0);
    result.afterRelease = { actualReads: probe.state.active, helpers: runtime.helpersInFlight,
      failuresUnchanged: runtime.failures === failures, snapshotAbsent: runtime.snapshot === null };
    result.pass &&= result.afterRelease.actualReads === 0 && result.afterRelease.failuresUnchanged && result.afterRelease.snapshotAbsent;
    checks.push(result);
  } finally {
    api.disposeRuntime(runtime);
    probe.release();
    await until(/** Drain every actual held read before removing instrumentation. */ () => probe.state.active === 0);
    await wait(50);
    probe.restore();
  }
}

/** Successful waits should remove their cancellation callbacks when they finish. */
async function cancellationListeners() {
  const f = await openPlugin('listener-retention');
  const signal = f.runtime.lifecycle.signal;
  const samples = [{ completed: 0, listeners: getEventListeners(signal, 'abort').length }];
  try {
    for (let i = 1; i <= 30; i += 1) {
      assert.equal(await api.isSnapshotStale(f.runtime), false);
      if (i % 10 === 0) samples.push({ completed: i, listeners: getEventListeners(signal, 'abort').length });
    }
    checks.push({ id: 'D10-finished-wait-listener-release',
      pass: samples.at(-1).listeners === samples[0].listeners, samples,
      scope: 'Actual completed freshness reads, no pending file operation and no network.' });
  } finally {
    api.disposeRuntime(f.runtime);
  }
}

/** Verify the claimed read gate is invoked and really holds work before trusting its assertions. */
async function gateConnected() {
  const runtime = api.createRuntime(helper, workspace('gate-wiring').base, limits);
  let calls = 0;
  let release;
  const gate = new Promise(/** Retain cleanup for the deliberately closed hook. */ done => { release = done; });
  runtime.readGate = /** Record invocation and hold only if production actually uses this hook. */ async () => {
    calls += 1;
    await gate;
  };
  try {
    api.requestRefresh(runtime);
    await Promise.race([api.awaitRefresh(runtime), wait(1000)]);
    const result = { id: 'D11-read-gate-and-counter-wiring', pass: calls > 0 && runtime.pointerReadsInFlight === 1,
      gateCalls: calls, reportedInFlight: runtime.pointerReadsInFlight,
      snapshotReadyWhileGateClosed: api.currentConfig(runtime) !== null,
      scope: 'Gate remains unresolved at observation; no product source edits.' };
    api.disposeRuntime(runtime);
    release();
    await until(/** The count must return to zero only after the held read completes. */ () => runtime.pointerReadsInFlight === 0);
    result.afterRelease = { inFlight: runtime.pointerReadsInFlight, snapshotAbsent: runtime.snapshot === null };
    result.pass &&= !result.snapshotReadyWhileGateClosed && result.afterRelease.snapshotAbsent;
    checks.push(result);
  } finally {
    api.disposeRuntime(runtime);
    release();
    await api.awaitRefresh(runtime);
    await wait(30);
  }
}

await nestedAccumulation();
await cancellationListeners();
await gateConnected();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Isolated fixed source with synthetic paths and helper; no real dsh, model or external network.',
  exitMeaning: 'Zero means the probes finished; inspect each pass field.', checks };
fs.writeFileSync(join(root, 'ownership-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
