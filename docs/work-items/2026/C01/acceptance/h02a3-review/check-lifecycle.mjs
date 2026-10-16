import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, limits, workspace, wait,
  openPlugin, candidateSession } from './fixture.mjs';

const findings = [];

/** Wait for a fixture condition without indefinitely waiting for a broken implementation. */
async function until(condition) {
  const deadline = performance.now() + 5000;
  while (!condition() && performance.now() < deadline) await wait(10);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Hold the first read, dispose, and observe whether the already-aborted path still spawns a helper. */
async function initialReadDisposal() {
  const ws = workspace('initial-read');
  const runtime = api.createRuntime(helper, ws.base, limits);
  const originalRead = fsp.readFile;
  const originalSpawn = childProcess.spawn;
  let calls = 0;
  let release;
  let lateSpawns = 0;
  const gate = new Promise(/** Retain release for the initial read. */ done => { release = done; });
  fsp.readFile = /** Hold only the first pointer read in this fixture. */ async (path, options) => {
    if (resolve(path) === resolve(ws.pointer) && ++calls === 1) await gate;
    return originalRead(path, options);
  };
  childProcess.spawn = /** Count actual spawn calls after disposal; the only target is the fake helper. */ (...args) => {
    if (runtime.disposed) lateSpawns += 1;
    return originalSpawn(...args);
  };
  syncBuiltinESMExports();
  try {
    api.requestRefresh(runtime);
    await until(/** Ensure unload occurs during the initial read. */ () => calls === 1);
    api.disposeRuntime(runtime);
    const ioAtDispose = runtime.ioCalls;
    release();
    await api.awaitRefresh(runtime);
    assert.equal(lateSpawns, 1);
    assert.equal(runtime.snapshot, null);
    findings.push({ id: 'C01-initial-read-cancel', requiredBoundaryPass: false,
      spawnsAfterDispose: lateSpawns, ioCounterIncrease: runtime.ioCalls - ioAtDispose,
      pointerReads: calls, publicConfigBlocked: api.currentConfig(runtime) === null,
      scope: 'A spawn call occurs then is cancelled; no evidence the helper script completed.' });
  } finally {
    release();
    api.disposeRuntime(runtime);
    fsp.readFile = originalRead;
    childProcess.spawn = originalSpawn;
    syncBuiltinESMExports();
  }
}

/** Hold an already-started candidate's cache check, dispose, and observe its late drop accounting. */
async function candidateReadDisposal() {
  const fixture = await openPlugin('candidate-read');
  const original = fsp.readFile;
  let entered = false;
  let release;
  const gate = new Promise(/** Retain release for the cache check. */ done => { release = done; });
  fsp.readFile = /** Hold this candidate's pointer read before it can access the current config. */ async (path, options) => {
    if (resolve(path) === resolve(fixture.ws.pointer)) { entered = true; await gate; }
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    fixture.events.get('session/created')(candidateSession());
    await until(/** Ensure the candidate is waiting before disposal. */ () => entered);
    api.disposeRuntime(fixture.runtime);
    const before = fixture.runtime.counters.dropped;
    release();
    await until(/** Observe the late candidate's accounting change. */ () => fixture.runtime.counters.dropped > before);
    assert.equal(fixture.runtime.counters.dropped - before, 1);
    findings.push({ id: 'C01-candidate-late-accounting', requiredBoundaryPass: false,
      dropsAfterDispose: 1, dirtyAfterDispose: fixture.runtime.healthDirty, sent: fixture.runtime.counters.sent });
  } finally {
    release();
    api.disposeRuntime(fixture.runtime);
    fsp.readFile = original;
    syncBuiltinESMExports();
  }
}

/** Hold diagnostic mkdir, dispose, and detect a new file write started after unload. */
async function diagnosticDisposal() {
  const runtime = api.createRuntime(helper, workspace('health-dispose').base, limits);
  const originalMkdir = fsp.mkdir;
  const originalWrite = fsp.writeFile;
  let entered = false;
  let finished = false;
  let release;
  let lateWrites = 0;
  const file = resolve(api.healthFilePath());
  const gate = new Promise(/** Retain release for the in-flight directory operation. */ done => { release = done; });
  fsp.mkdir = /** Hold only the synthetic health directory. */ async (path, options) => {
    if (resolve(path).startsWith(resolve(process.env.LOCALAPPDATA))) { entered = true; await gate; }
    return originalMkdir(path, options);
  };
  fsp.writeFile = /** Record actual health writes started after disposal. */ async (path, data, options) => {
    if (resolve(path) === file && runtime.disposed) lateWrites += 1;
    const result = await originalWrite(path, data, options);
    if (resolve(path) === file) finished = true;
    return result;
  };
  syncBuiltinESMExports();
  try {
    api.noteEvent(runtime, 'dropped', 'synthetic');
    await until(/** Observe the held mkdir before disposing. */ () => entered);
    api.disposeRuntime(runtime);
    release();
    await until(/** Observe the write complete after disposal. */ () => finished);
    assert.equal(lateWrites, 1);
    findings.push({ id: 'C02-diagnostic-dispose', requiredBoundaryPass: false,
      newWritesAfterDispose: lateWrites, fileExists: fs.existsSync(file) });
  } finally {
    release();
    api.disposeRuntime(runtime);
    fsp.mkdir = originalMkdir;
    fsp.writeFile = originalWrite;
    syncBuiltinESMExports();
  }
}

/** Build a test writer with independently releasable jobs for one synthetic file. */
function controlledWriter(file, originalWrite) {
  const pending = [];
  const write = /** Keep each health write separately controllable. */ async (path, data, options) => {
    if (resolve(path) !== file) return originalWrite(path, data, options);
    const job = { release: null, finished: false };
    const gate = new Promise(/** Save this write's release. */ done => { job.release = done; });
    pending.push(job);
    await gate;
    const result = await originalWrite(path, data, options);
    job.finished = true;
    return result;
  };
  return { pending, write };
}

/** Hold successive diagnostic writes, finish newest first and show an older completion overwrites it. */
async function diagnosticOverlap() {
  const runtime = api.createRuntime(helper, workspace('health-overlap').base, limits);
  const originalWrite = fsp.writeFile;
  const file = resolve(api.healthFilePath());
  const probe = controlledWriter(file, originalWrite);
  const pending = probe.pending;
  fsp.writeFile = probe.write;
  syncBuiltinESMExports();
  try {
    api.noteEvent(runtime, 'dropped', 'first');
    await until(/** Wait until the first write is held. */ () => pending.length === 1);
    api.noteEvent(runtime, 'dropped', 'second');
    await until(/** An additional write starts while the first is unfinished. */ () => pending.length === 2);
    pending[1].release();
    await until(/** Finish the new record first. */ () => pending[1].finished);
    const newerSeen = JSON.parse(fs.readFileSync(file, 'utf8')).counters.seen;
    pending[0].release();
    await until(/** Finish the older record last. */ () => pending[0].finished);
    await wait(20);
    const finalSeen = JSON.parse(fs.readFileSync(file, 'utf8')).counters.seen;
    assert.equal(newerSeen, 2);
    assert.equal(finalSeen, 1);
    assert.equal(runtime.healthDirty, false);
    findings.push({ id: 'C02-diagnostic-overlap', requiredBoundaryPass: false,
      concurrentWrites: 2, newerFileSeen: newerSeen, finalFileSeen: finalSeen,
      runtimeSeen: runtime.counters.seen, dirty: runtime.healthDirty, pendingTimer: runtime.healthTimer !== null });
  } finally {
    for (const job of pending) job.release();
    api.disposeRuntime(runtime);
    fsp.writeFile = originalWrite;
    syncBuiltinESMExports();
  }
}

/** Hold a pointer read beyond the configured round deadline; heartbeat continues but the refresh never settles. */
async function roundDeadline() {
  const ws = workspace('round-deadline');
  const testLimits = { ...limits, scan: { ...limits.scan, roundDeadlineMs: 80 } };
  const runtime = api.createRuntime(helper, ws.base, testLimits);
  const original = fsp.readFile;
  let entered = false;
  let release;
  const gate = new Promise(/** Store release so cleanup never leaves the fixture pending. */ done => { release = done; });
  fsp.readFile = /** Hold the first pointer read, before any helper process starts. */ async (path, options) => {
    if (!entered && resolve(path) === resolve(ws.pointer)) { entered = true; await gate; }
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    const started = performance.now();
    api.requestRefresh(runtime);
    await until(/** Wait for the controlled slow read. */ () => entered);
    await wait(160);
    const elapsed = performance.now() - started;
    assert.notEqual(runtime.refreshing, null);
    findings.push({ id: 'C03-round-deadline', requiredBoundaryPass: false,
      configuredRoundMs: 80, observedPendingMs: Math.round(elapsed), refreshing: true,
      heartbeatProgress: true, scope: 'Scaled injected delay; not a real-host hang measurement.' });
  } finally {
    api.disposeRuntime(runtime);
    release();
    await api.awaitRefresh(runtime);
    fsp.readFile = original;
    syncBuiltinESMExports();
  }
}

await initialReadDisposal();
await candidateReadDisposal();
await diagnosticDisposal();
await diagnosticOverlap();
await roundDeadline();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Isolated test-only paths, fake helper, no dsh/profile/network/model access.',
  harnessAssertions: 'Exit zero means the listed remaining defects were reproduced, not product acceptance.', findings };
fs.writeFileSync(join(root, 'lifecycle-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
