import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, limits, workspace, wait,
  openPlugin, candidateSession } from './fixture.mjs';

const checks = [];

/** Bound fixture setup waits independently of the product's timeout implementation. */
async function until(condition) {
  const end = performance.now() + 5000;
  while (!condition() && performance.now() < end) await wait(10);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Observe refresh state while a chosen pointer read remains unfinished beyond the deadline. */
async function heldRoundRead(heldRead) {
  const ws = workspace(`deadline-read-${heldRead}`);
  const budget = heldRead === 3 ? 2500 : 80;
  const runtime = api.createRuntime(helper, ws.base,
    { ...limits, scan: { ...limits.scan, roundDeadlineMs: budget } });
  const original = fsp.readFile;
  let calls = 0;
  let release;
  let settled = false;
  const gate = new Promise(/** Retain the held read release. */ done => { release = done; });
  fsp.readFile = /** Hold the initial, nested or final pointer read. */ async (path, options) => {
    if (resolve(path) === resolve(ws.pointer) && ++calls === heldRead) await gate;
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    const start = performance.now();
    api.requestRefresh(runtime);
    const waiting = api.awaitRefresh(runtime).then(/** Record consumer settlement. */ () => { settled = true; });
    await until(/** Ensure the selected read was reached within its budget. */ () => calls === heldRead);
    await wait(Math.max(0, start + budget + 150 - performance.now()));
    const beforeRelease = { elapsedMs: Math.round(performance.now() - start), settled,
      refreshing: runtime.refreshing !== null, lastError: runtime.lastError,
      failures: runtime.failures, nextAttemptAt: runtime.nextAttemptAt };
    for (let i = 0; i < 10; i += 1) api.requestRefresh(runtime, { force: true });
    release();
    await waiting;
    await wait(100);
    checks.push({ id: `L03-round-read-${heldRead}`, pass: beforeRelease.settled,
      budgetMs: budget, beforeRelease, attemptsAfterTenExtraRequests: runtime.attempts,
      afterRelease: { lastError: runtime.lastError, failures: runtime.failures },
      scope: 'Injected asynchronous file delay; heartbeat continues, not proof of real-host UI blocking.' });
  } finally {
    release();
    api.disposeRuntime(runtime);
    await api.awaitRefresh(runtime);
    await wait(100);
    fsp.readFile = original;
    syncBuiltinESMExports();
  }
}

/** Build a held-read observer for one pointer; release remains available for deterministic cleanup. */
function readProbe(pointer, original) {
  let release;
  const state = { active: 0, peak: 0 };
  const gate = new Promise(/** Hold all freshness reads until cleanup. */ done => { release = done; });
  const read = /** Measure actual concurrent file operations for this synthetic pointer. */ async (path, options) => {
    if (resolve(path) !== resolve(pointer)) return original(path, options);
    state.active += 1;
    state.peak = Math.max(state.peak, state.active);
    await gate;
    const result = await original(path, options);
    state.active -= 1;
    return result;
  };
  return { state, read, release };
}

/** Repeated candidates should share bounded freshness work rather than pile up held file reads. */
async function candidateReadFanout() {
  const f = await openPlugin('freshness-fanout');
  f.runtime.limits = { ...f.runtime.limits, staleCheckTimeoutMs: 80, scan: { ...f.runtime.limits.scan, roundDeadlineMs: 80 } };
  const original = fsp.readFile;
  const originalFetch = globalThis.fetch;
  const probe = readProbe(f.ws.pointer, original);
  let requests = 0;
  fsp.readFile = probe.read;
  globalThis.fetch = /** Count synthetic requests; never open a socket. */ async () => { requests += 1; return { ok: true }; };
  syncBuiltinESMExports();
  try {
    for (let i = 0; i < 20; i += 1) f.events.get('session/created')(candidateSession());
    await until(/** Wait until at least one read is pending. */ () => probe.state.active > 0);
    await wait(240);
    const beforeDispose = { activeReads: probe.state.active, peakReads: probe.state.peak, requests,
      seen: f.runtime.counters.seen, refreshAttempts: f.runtime.attempts };
    api.disposeRuntime(f.runtime);
    probe.release();
    await until(/** Drain fixture reads after release. */ () => probe.state.active === 0);
    await wait(30);
    checks.push({ id: 'L03-freshness-fanout', pass: beforeDispose.seen > 0,
      candidates: 20, budgetMs: 80, observedHoldMs: 240, beforeDispose,
      sendsAfterDispose: requests, scope: 'Twenty controlled callbacks; resource fanout evidence, not a host load benchmark.' });
  } finally {
    probe.release();
    api.disposeRuntime(f.runtime);
    fsp.readFile = original;
    globalThis.fetch = originalFetch;
    syncBuiltinESMExports();
  }
}

await heldRoundRead(1);
await heldRoundRead(2);
await heldRoundRead(3);
await candidateReadFanout();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Isolated synthetic file waits; no real dsh or network.',
  exitMeaning: 'Zero means probes completed; inspect pass fields, not the process exit, for product acceptance.', checks };
fs.writeFileSync(join(root, 'deadline-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
