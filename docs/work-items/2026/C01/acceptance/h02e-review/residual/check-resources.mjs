import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, limits, workspace, wait } from '../fixture.mjs';

const checks = [];

/** Bound fixture setup independently of the product timer. */
async function until(condition) {
  const end = performance.now() + 5000;
  while (!condition() && performance.now() < end) await wait(5);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Hold actual pointer operations, retaining the count until their real completion. */
function pointerProbe(pointer, selected = null) {
  const original = fsp.readFile;
  const state = { active: 0, peak: 0, calls: 0 };
  let release;
  const gate = new Promise(/** Keep one deterministic release for all held operations. */ done => { release = done; });
  fsp.readFile = /** Instrument only this synthetic pointer; other file operations remain normal. */ async (path, options) => {
    if (resolve(path) !== resolve(pointer)) return original(path, options);
    state.calls += 1;
    if (selected !== null && state.calls !== selected) return original(path, options);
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
  return { state, release, restore: /** Restore native functions after held work drains. */ () => {
    fsp.readFile = original;
    syncBuiltinESMExports();
  } };
}

/** A timed-out caller must not release the resource slot while the underlying read is still pending. */
async function repeatedTimeouts() {
  const ws = workspace('repeated-timeouts');
  const runtime = api.createRuntime(helper, ws.base, { ...limits,
    failureBackoffMs: 20, maxFailureBackoffMs: 20, scan: { ...limits.scan, roundDeadlineMs: 80 } });
  const probe = pointerProbe(ws.pointer);
  const rounds = [];
  try {
    for (let i = 0; i < 5; i += 1) {
      api.requestRefresh(runtime, { force: true });
      await api.awaitRefresh(runtime);
      rounds.push({ attempts: runtime.attempts, failures: runtime.failures, activeReads: probe.state.active });
      await wait(Math.max(0, runtime.nextAttemptAt - runtime.clock()) + 10);
    }
    checks.push({ id: 'D07-resource-retention', pass: probe.state.peak <= 1,
      declaredGlobalReadLimit: 1, measuredPeakReads: probe.state.peak, rounds,
      scope: 'Five real retries with shortened budgets; unfinished operations remain held throughout.' });
  } finally {
    api.disposeRuntime(runtime);
    probe.release();
    await until(/** Drain every underlying read before restoring instrumentation. */ () => probe.state.active === 0);
    await wait(30);
    probe.restore();
  }
}

/** A late helper path must not settle the same expired round twice. */
async function duplicateSettlement() {
  const ws = workspace('duplicate-settlement');
  const runtime = api.createRuntime(helper, ws.base, { ...limits, scan: { ...limits.scan, roundDeadlineMs: 100 } });
  const probe = pointerProbe(ws.pointer, 2);
  try {
    api.requestRefresh(runtime);
    await until(/** Wait at the nested pointer read, before any helper spawn. */ () => probe.state.active === 1);
    await api.awaitRefresh(runtime);
    const before = { failures: runtime.failures, consecutiveFailures: runtime.consecutiveFailures,
      nextAttemptAt: runtime.nextAttemptAt };
    probe.release();
    await until(/** Let the late nested read return. */ () => probe.state.active === 0);
    await wait(100);
    const after = { failures: runtime.failures, consecutiveFailures: runtime.consecutiveFailures,
      nextAttemptAt: runtime.nextAttemptAt };
    checks.push({ id: 'D08-single-settlement', pass: JSON.stringify(before) === JSON.stringify(after),
      attempts: runtime.attempts, before, after });
  } finally {
    api.disposeRuntime(runtime);
    probe.release();
    probe.restore();
  }
}

/** Disposal should finish a caller waiting on an uncancellable read without waiting for its deadline. */
async function disposalWait() {
  const ws = workspace('dispose-wait');
  const runtime = api.createRuntime(helper, ws.base, { ...limits, scan: { ...limits.scan, roundDeadlineMs: 2000 } });
  const probe = pointerProbe(ws.pointer, 1);
  let settled = false;
  try {
    api.requestRefresh(runtime);
    const waiting = api.awaitRefresh(runtime).then(/** Observe caller completion without releasing the read. */ () => { settled = true; });
    await until(/** Dispose while the initial read remains pending. */ () => probe.state.active === 1);
    api.disposeRuntime(runtime);
    await wait(100);
    checks.push({ id: 'D09-dispose-ends-wait', pass: settled, settledWhileHeld: settled,
      activeReadsWhileHeld: probe.state.active, observationMs: 100, configuredDeadlineMs: 2000 });
    probe.release();
    await waiting;
  } finally {
    api.disposeRuntime(runtime);
    probe.release();
    await until(/** Drain the file read before restoring native functions. */ () => probe.state.active === 0);
    probe.restore();
  }
}

await repeatedTimeouts();
await duplicateSettlement();
await disposalWait();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Fixed-source isolated synthetic paths; no real dsh, model or external network.',
  exitMeaning: 'Zero means the probes finished; inspect each pass field.', checks };
fs.writeFileSync(join(root, 'resource-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
