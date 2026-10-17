import assert from 'node:assert/strict';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, limits, workspace, wait,
  openPlugin, candidateSession } from './fixture.mjs';

const checks = [];

/** Fail fixture setup after five seconds; never wait indefinitely for a product defect. */
async function until(condition) {
  const end = performance.now() + 5000;
  while (!condition() && performance.now() < end) await wait(10);
  assert.ok(condition(), 'Fixture condition timed out');
}

/** Hold an initial or nested pointer read and verify disposal prevents helper creation. */
async function readDisposal(heldRead) {
  const ws = workspace(`read-dispose-${heldRead}`);
  const runtime = api.createRuntime(helper, ws.base, limits);
  const originalRead = fsp.readFile;
  const originalSpawn = childProcess.spawn;
  let calls = 0;
  let release;
  let lateSpawns = 0;
  const gate = new Promise(/** Save the held read's release. */ done => { release = done; });
  fsp.readFile = /** Hold the selected pointer read. */ async (path, options) => {
    if (resolve(path) === resolve(ws.pointer) && ++calls === heldRead) await gate;
    return originalRead(path, options);
  };
  childProcess.spawn = /** Count helper starts after disposal. */ (...args) => {
    if (runtime.disposed) lateSpawns += 1;
    return originalSpawn(...args);
  };
  syncBuiltinESMExports();
  try {
    api.requestRefresh(runtime);
    await until(/** Reach the selected waiting point. */ () => calls === heldRead);
    api.disposeRuntime(runtime);
    const io = runtime.ioCalls;
    release();
    await api.awaitRefresh(runtime);
    assert.equal(lateSpawns, 0);
    assert.equal(runtime.ioCalls, io);
    assert.equal(runtime.snapshot, null);
    checks.push({ id: `L01-read-${heldRead}`, pass: true, lateSpawns, extraIo: 0 });
  } finally {
    release();
    api.disposeRuntime(runtime);
    fsp.readFile = originalRead;
    childProcess.spawn = originalSpawn;
    syncBuiltinESMExports();
  }
}

/** Verify a late candidate cannot change counters or health after disposal. */
async function candidateDisposal() {
  const f = await openPlugin('candidate-disposal');
  const originalRead = fsp.readFile;
  const originalFetch = globalThis.fetch;
  let entered = false;
  let finished = false;
  let requests = 0;
  let release;
  const gate = new Promise(/** Save the candidate's release. */ done => { release = done; });
  fsp.readFile = /** Hold its freshness read. */ async (path, options) => {
    if (resolve(path) === resolve(f.ws.pointer)) { entered = true; await gate; }
    const result = await originalRead(path, options);
    finished = true;
    return result;
  };
  globalThis.fetch = /** Count synthetic sends only. */ async () => { requests += 1; return { ok: true }; };
  syncBuiltinESMExports();
  try {
    f.events.get('session/created')(candidateSession());
    await until(/** Wait for the candidate's read. */ () => entered);
    api.disposeRuntime(f.runtime);
    const before = JSON.stringify({ counters: f.runtime.counters, dirty: f.runtime.healthDirty });
    release();
    await until(/** Confirm the held read returned. */ () => finished);
    await wait(30);
    assert.equal(JSON.stringify({ counters: f.runtime.counters, dirty: f.runtime.healthDirty }), before);
    assert.equal(requests, 0);
    checks.push({ id: 'L01-candidate', pass: true, requests, countersUnchanged: true });
  } finally {
    release();
    api.disposeRuntime(f.runtime);
    fsp.readFile = originalRead;
    globalThis.fetch = originalFetch;
    syncBuiltinESMExports();
  }
}

/** Hold diagnostic mkdir, then verify unloading prevents starting a new write. */
async function directoryDisposal() {
  const runtime = api.createRuntime(helper, workspace('directory-disposal').base, limits);
  const originalMkdir = fsp.mkdir;
  const originalWrite = fsp.writeFile;
  let entered = false;
  let release;
  let lateWrites = 0;
  const gate = new Promise(/** Save mkdir release. */ done => { release = done; });
  fsp.mkdir = /** Hold the diagnostic directory operation. */ async (path, options) => {
    if (resolve(path).startsWith(resolve(process.env.LOCALAPPDATA))) { entered = true; await gate; }
    return originalMkdir(path, options);
  };
  fsp.writeFile = /** Count writes newly submitted after disposal. */ async (...args) => {
    if (runtime.disposed) lateWrites += 1;
    return originalWrite(...args);
  };
  syncBuiltinESMExports();
  try {
    api.noteEvent(runtime, 'dropped', 'synthetic');
    await until(/** Wait for mkdir to start. */ () => entered);
    api.disposeRuntime(runtime);
    release();
    await until(/** Wait for the old writer to unwind. */ () => !runtime.healthWriting);
    assert.equal(lateWrites, 0);
    checks.push({ id: 'L02-directory-disposal', pass: true, newWritesAfterDispose: lateWrites });
  } finally {
    release();
    api.disposeRuntime(runtime);
    fsp.mkdir = originalMkdir;
    fsp.writeFile = originalWrite;
    syncBuiltinESMExports();
  }
}

/** Intercept health writes with independently releasable promises, optionally failing them. */
function writerProbe(original, rejectWrites = false) {
  const jobs = [];
  const write = /** Hold only the isolated health file. */ async (path, data, options) => {
    if (resolve(path) !== resolve(api.healthFilePath())) return original(path, data, options);
    const job = { release: null, finished: false };
    const gate = new Promise(/** Save this write's release. */ done => { job.release = done; });
    jobs.push(job);
    await gate;
    if (rejectWrites) throw new Error('SYNTHETIC_WRITE_FAILURE');
    await original(path, data, options);
    job.finished = true;
  };
  return { jobs, write };
}

/** New changes during a held write must coalesce into one subsequent latest-state write. */
async function singleWriter() {
  const runtime = api.createRuntime(helper, workspace('single-writer').base, limits);
  const original = fsp.writeFile;
  const probe = writerProbe(original);
  fsp.writeFile = probe.write;
  syncBuiltinESMExports();
  try {
    api.noteEvent(runtime, 'dropped', 'first');
    await until(/** Wait for the first held write. */ () => probe.jobs.length === 1);
    api.noteEvent(runtime, 'dropped', 'second');
    api.noteEvent(runtime, 'dropped', 'third');
    await wait(40);
    assert.equal(probe.jobs.length, 1);
    probe.jobs[0].release();
    await until(/** Wait for the coalesced follow-up write. */ () => probe.jobs.length === 2);
    assert.equal(probe.jobs[0].finished, true);
    probe.jobs[1].release();
    await until(/** Wait for the latest state to settle. */ () => !runtime.healthDirty && !runtime.healthWriting);
    assert.equal(JSON.parse(fs.readFileSync(api.healthFilePath(), 'utf8')).counters.seen, 3);
    checks.push({ id: 'L02-single-writer', pass: true, maxOutstandingWrites: 1, totalWrites: 2, finalSeen: 3 });
  } finally {
    for (const job of probe.jobs) job.release();
    api.disposeRuntime(runtime);
    fsp.writeFile = original;
    syncBuiltinESMExports();
  }
}

/** Return business bookkeeping, excluding the expected release of the in-flight flag. */
function bookkeeping(runtime) {
  return { savedSequence: runtime.healthSavedSequence, failures: runtime.healthFailures,
    nextAttemptAt: runtime.healthNextAttemptAt, dirty: runtime.healthDirty };
}

/** Record whether an already-submitted write's success or failure mutates a disposed runtime. */
async function lateWrite(rejectWrites) {
  const runtime = api.createRuntime(helper, workspace(`late-write-${rejectWrites}`).base, limits);
  const original = fsp.writeFile;
  const probe = writerProbe(original, rejectWrites);
  fsp.writeFile = probe.write;
  syncBuiltinESMExports();
  try {
    api.noteEvent(runtime, 'dropped', 'synthetic');
    await until(/** Hold a submitted write before unloading. */ () => probe.jobs.length === 1);
    api.disposeRuntime(runtime);
    const before = bookkeeping(runtime);
    probe.jobs[0].release();
    await until(/** Observe the old write's completion handling. */ () => !runtime.healthWriting);
    const after = bookkeeping(runtime);
    checks.push({ id: `L02-late-write-${rejectWrites ? 'failure' : 'success'}`,
      pass: JSON.stringify(before) === JSON.stringify(after), before, after,
      scope: 'Already-issued OS write may finish; requirement concerns late bookkeeping, not retracting disk I/O.' });
  } finally {
    for (const job of probe.jobs) job.release();
    api.disposeRuntime(runtime);
    fsp.writeFile = original;
    syncBuiltinESMExports();
  }
}

await readDisposal(1);
await readDisposal(2);
await candidateDisposal();
await directoryDisposal();
await singleWriter();
await lateWrite(false);
await lateWrite(true);
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Synthetic paths and helper; no real dsh, profile, network, credentials or model.',
  exitMeaning: 'Zero means probes completed; inspect each pass field for acceptance.', checks };
fs.writeFileSync(join(root, 'lifecycle-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
