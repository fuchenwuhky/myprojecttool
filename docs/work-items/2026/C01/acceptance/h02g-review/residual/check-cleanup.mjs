import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getEventListeners } from 'node:events';
import { join } from 'node:path';
import { commit, root, sourceHashes, runtimeApi as api, openPlugin, wait } from '../fixture.mjs';

const checks = [];

/** Bound fixture waiting independently of product deadlines. */
async function until(condition) {
  const end = performance.now() + 3000;
  while (!condition() && performance.now() < end) await wait(5);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Exercise a completed, timed-out, cancelled or rejected freshness wait and observe real listener cleanup. */
async function cleanupPath(mode) {
  const f = await openPlugin(`cleanup-${mode}`);
  const runtime = f.runtime;
  runtime.limits = { ...runtime.limits, staleCheckTimeoutMs: 80 };
  const baseline = getEventListeners(runtime.lifecycle.signal, 'abort').length;
  let release;
  let reject;
  const gate = new Promise(/** Retain explicit success and failure controls for this synthetic read. */ (ok, fail) => {
    release = ok;
    reject = fail;
  });
  runtime.readGate = /** Hold the real pointer-read function before its native I/O. */ () => gate;
  let rejected = false;
  const waiting = api.isSnapshotStale(runtime).catch(/** Observe an injected exception without hiding cleanup failures. */ () => {
    rejected = true;
    return true;
  });
  try {
    await until(/** Positive control: the hook and its cancellation listener are actually active. */ () =>
      runtime.pointerReadsInFlight === 1 && getEventListeners(runtime.lifecycle.signal, 'abort').length > baseline);
    if (mode === 'cancel') api.disposeRuntime(runtime);
    if (mode === 'reject') reject(new Error('SYNTHETIC_READ_FAILURE'));
    if (mode === 'invalid') { fs.writeFileSync(f.ws.pointer, '{}'); release(); }
    const stale = await waiting;
    const listenersAfterWait = getEventListeners(runtime.lifecycle.signal, 'abort').length;
    const readsAfterWait = runtime.pointerReadsInFlight;
    release();
    await until(/** Release must drain the actual resource and shared slot. */ () =>
      runtime.pointerReadsInFlight === 0 && runtime.pointerRead === null);
    checks.push({ id: `D10-${mode}-cleanup`, pass: stale && listenersAfterWait === baseline
      && rejected === (mode === 'reject') && (mode === 'timeout' || mode === 'cancel' ? readsAfterWait === 1 : readsAfterWait === 0),
      baseline, listenersAfterWait, readsAfterWait, readsAfterRelease: runtime.pointerReadsInFlight, rejected });
  } finally {
    release();
    api.disposeRuntime(runtime);
    await waiting;
  }
}

for (const mode of ['timeout', 'cancel', 'reject', 'invalid']) await cleanupPath(mode);
const result = { commit, recordedAt: new Date().toISOString(), sourceHashes, checks,
  scope: 'Fixed source, synthetic pointer failure and gates; no real host or external network.' };
fs.writeFileSync(join(root, 'cleanup-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
