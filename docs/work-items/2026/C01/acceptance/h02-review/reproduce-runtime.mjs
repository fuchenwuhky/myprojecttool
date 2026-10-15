import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { stripTypeScriptTypes, syncBuiltinESMExports } from 'node:module';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

// Fixed-source isolated review. Never imports or changes the installed dsh plugin.
const commit = 'c39177fe7d942a83a370022492df3ecb5f9f52be';
const repo = resolve(process.argv[2]);
const output = resolve(process.argv[3]);
fs.mkdirSync(output, { recursive: true });
const root = fs.mkdtempSync(join(output, 'runtime-review-'));
process.env.LOCALAPPDATA = join(root, 'local-app-data');
delete process.env.PSModulePath;
fs.writeFileSync(join(root, 'package.json'), '{"type":"module"}\n');
const sourceHashes = {};
const files = ['dsh/plugin/runtime', 'dsh/config/read', 'windows/config-store', 'windows/config-protection'];
for (const file of files) {
  const path = `packages/collectors/${file}.ts`;
  const source = execFileSync('git', ['-C', repo, 'show', `${commit}:${path}`], { encoding: 'utf8' });
  const target = join(root, `packages/collectors/${file}.js`);
  fs.mkdirSync(dirname(target), { recursive: true });
  fs.writeFileSync(target, stripTypeScriptTypes(source, { mode: 'strip' }));
  sourceHashes[path] = createHash('sha256').update(source).digest('hex');
}
const stub = join(root, 'stub-helper.ps1');
fs.writeFileSync(stub, execFileSync('git', ['-C', repo, 'show',
  `${commit}:tests/collector/lag/stub-helper.ps1`], { encoding: 'utf8' }));
const runtimeApi = await import(pathToFileURL(join(root, 'packages/collectors/dsh/plugin/runtime.js')).href);
const configApi = await import(pathToFileURL(join(root, 'packages/collectors/dsh/config/read.js')).href);
const storeApi = await import(pathToFileURL(join(root, 'packages/collectors/windows/config-store.js')).href);
const limits = { successTtlMs: 60000, failureBackoffMs: 5000, maxFailureBackoffMs: 60000,
  healthMinIntervalMs: 10000, healthMaxBytes: 65536,
  scan: { candidateLimit: 3, helperTimeoutMs: 4000, roundDeadlineMs: 8000 } };
const findings = [];

/** Create synthetic configuration only; the identity is an explicit placeholder, never a real credential. */
function config(sourceId) {
  return { protocolVersion: 'C01/1', sourceId, sourceIdentity: 'TEST_ONLY_NOT_A_REAL_IDENTITY', port: 1,
    allowedRoot: null, confirmedSessions: ['synthetic-session'], bindingVersions: {},
    issuedAt: '2026-10-15T00:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z' };
}

/** Create a separate fixture with two versions of the configuration and an explicit current pointer. */
function workspace(name) {
  const base = join(root, name);
  const older = join(base, 'run-001');
  const newer = join(base, 'run-002');
  fs.mkdirSync(older, { recursive: true });
  fs.mkdirSync(newer);
  fs.writeFileSync(join(older, 'plugin-config.dat'), JSON.stringify(config('synthetic-old')));
  fs.writeFileSync(join(newer, 'plugin-config.dat'), JSON.stringify(config('synthetic-new')));
  storeApi.writeCurrentRunPointer(base, older);
  return { base, older, newer, pointer: join(base, 'current-run.json') };
}

/** Record only stable test facts; false means the original required boundary is not satisfied. */
function record(id, actual) {
  findings.push({ id, requiredBoundaryPass: false, actual });
}

/** Prove that a refresh started before disposal can restore a usable snapshot after disposal. */
async function disposalRace() {
  const ws = workspace('dispose');
  fs.writeFileSync(join(ws.base, 'stub-hang.txt'), '1');
  const runtime = runtimeApi.createRuntime(stub, ws.base, limits);
  runtimeApi.requestRefresh(runtime);
  runtimeApi.disposeRuntime(runtime);
  assert.equal(runtimeApi.currentConfig(runtime), null);
  await runtimeApi.awaitRefresh(runtime);
  assert.equal(runtime.disposed, true);
  assert.equal(runtimeApi.currentConfig(runtime)?.sourceId, 'synthetic-old');
  record('H02-D01', { disposed: true, configReadableAfterRefresh: true });
}

/** Prove that missing and corrupt current pointers may fall back to an unrelated older valid config. */
async function invalidPointerFallback() {
  const ws = workspace('invalid-pointer');
  fs.unlinkSync(join(ws.newer, 'plugin-config.dat'));
  fs.unlinkSync(ws.pointer);
  const missing = await configApi.loadCollectorConfigWithinDeadline(stub, ws.base, new Date(), limits.scan);
  fs.writeFileSync(ws.pointer, '{broken');
  const corrupt = await configApi.loadCollectorConfigWithinDeadline(stub, ws.base, new Date(), limits.scan);
  assert.equal(missing.ok && missing.config.sourceId, 'synthetic-old');
  assert.equal(corrupt.ok && corrupt.config.sourceId, 'synthetic-old');
  record('H02-D02', { missingPointerLoadsOldConfig: true, corruptPointerLoadsOldConfig: true });
}

/** Prove a pointer switch during refresh associates the old result with the new pointer timestamp. */
async function switchRaceAndDeletion() {
  const ws = workspace('switch');
  fs.writeFileSync(join(ws.base, 'stub-hang.txt'), '1');
  const runtime = runtimeApi.createRuntime(stub, ws.base, limits);
  runtimeApi.requestRefresh(runtime);
  storeApi.writeCurrentRunPointer(ws.base, ws.newer);
  const modified = new Date(Date.now() + 2000);
  fs.utimesSync(ws.pointer, modified, modified);
  await runtimeApi.awaitRefresh(runtime);
  assert.equal(runtimeApi.currentConfig(runtime)?.sourceId, 'synthetic-old');
  assert.equal(runtimeApi.isSnapshotStale(runtime), false);
  record('H02-D03', { currentPointer: 'run-002', returnedSource: 'synthetic-old', stale: false });
  fs.unlinkSync(ws.pointer);
  assert.equal(runtimeApi.isSnapshotStale(runtime), false);
  assert.equal(runtimeApi.currentConfig(runtime)?.sourceId, 'synthetic-old');
  record('H02-D04', { pointerDeleted: true, stale: false, oldSnapshotStillReadable: true });
  runtimeApi.disposeRuntime(runtime);
}

/** Inject a diagnostic directory write error and check whether retries respect the ten-second budget. */
function healthFailureRetries() {
  const ws = workspace('health-failure');
  const runtime = runtimeApi.createRuntime(stub, ws.base, limits);
  runtimeApi.noteHealth(runtime, { test: 'diagnostic-write-failure' });
  const original = fs.mkdirSync;
  let attempts = 0;
  fs.mkdirSync = /** Fail only the fixture diagnostic directory; never touch real application storage. */ (path, options) => {
    if (resolve(path).startsWith(resolve(process.env.LOCALAPPDATA))) {
      attempts += 1;
      throw Object.assign(new Error('SYNTHETIC_EACCES'), { code: 'EACCES' });
    }
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    for (let index = 0; index < 20; index += 1) runtimeApi.flushHealth(runtime);
    assert.equal(attempts, 20);
    assert.equal(runtime.healthWrittenAt, 0);
    record('H02-D05', { consecutiveCalls: 20, failedSynchronousWriteAttempts: attempts, healthWrittenAt: 0 });
  } finally {
    fs.mkdirSync = original;
    syncBuiltinESMExports();
    runtimeApi.disposeRuntime(runtime);
  }
}

await disposalRace();
await invalidPointerFallback();
await switchRaceAndDeletion();
healthFailureRetries();
const result = { sourceCommit: commit, recordedAt: new Date().toISOString(), node: process.version,
  scope: 'isolated fixed-source runtime review; no real dsh, DPAPI, HTTP or model invocation',
  harnessAssertions: 'all expected defects reproduced; not a product pass', sourceHashes, findings };
fs.writeFileSync(join(root, 'findings.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
