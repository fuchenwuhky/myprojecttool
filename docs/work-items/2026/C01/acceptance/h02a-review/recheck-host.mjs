import assert from 'node:assert/strict';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join, resolve } from 'node:path';
import { commit, root, sourceHashes, helper, runtimeApi as api, limits, workspace, wait,
  openPlugin, candidateSession } from './fixture.mjs';

const findings = [];

/** Verify whether synchronous filesystem reads still occur before the host callback returns. */
async function callbackIo() {
  const fixture = await openPlugin('callback-io');
  const originalRead = fs.readFileSync;
  const originalFetch = globalThis.fetch;
  let insideCallback = false;
  let reads = 0;
  fs.readFileSync = /** Count only fixture pointer reads performed inside the host callback stack. */ (path, options) => {
    if (insideCallback && resolve(path) === resolve(fixture.ws.pointer)) reads += 1;
    return originalRead(path, options);
  };
  globalThis.fetch = /** Resolve a synthetic HTTP acknowledgment; never contact a server. */ async () => ({ ok: true });
  syncBuiltinESMExports();
  try {
    insideCallback = true;
    fixture.events.get('session/created')(candidateSession());
    insideCallback = false;
    await wait(10);
    assert.ok(reads > 0);
    findings.push({ id: 'A01-callback-io', requiredBoundaryPass: false, synchronousPointerReads: reads });
  } finally {
    insideCallback = false;
    api.disposeRuntime(fixture.runtime);
    fs.readFileSync = originalRead;
    globalThis.fetch = originalFetch;
    syncBuiltinESMExports();
  }
}

/** Hold a synthetic HTTP request in flight, unload the plugin, and inspect the request's abort signal. */
async function requestCancellation() {
  const fixture = await openPlugin('request-cancellation');
  const originalFetch = globalThis.fetch;
  let signal;
  let finish;
  globalThis.fetch = /** Capture the exact plugin signal and wait for explicit fixture completion. */ (_url, options) => {
    signal = options.signal;
    return new Promise(/** Keep the fake response pending without making any network request. */ resolveResponse => {
      finish = resolveResponse;
    });
  };
  try {
    fixture.events.get('session/created')(candidateSession());
    await wait(10);
    assert.ok(signal);
    fixture.events.get('dispose')();
    await wait(10);
    assert.equal(signal.aborted, false);
    finish({ ok: true });
    await wait(10);
    assert.equal(fixture.runtime.counters.sent, 1);
    findings.push({ id: 'A02-request-cancellation', requiredBoundaryPass: false,
      disposed: fixture.runtime.disposed, requestAborted: false, sentCounterAfterDispose: 1 });
  } finally {
    finish?.({ ok: true });
    api.disposeRuntime(fixture.runtime);
    globalThis.fetch = originalFetch;
  }
}

/** Simulate a slow diagnostic write and observe whether the same-thread host heartbeat can proceed. */
async function slowDiagnosticWrite() {
  const ws = workspace('slow-health');
  const runtime = api.createRuntime(helper, ws.base, limits);
  const original = fs.mkdirSync;
  let injected = false;
  fs.mkdirSync = /** Inject a 100 ms disk stall only into this fixture's diagnostic directory. */ (path, options) => {
    if (resolve(path).startsWith(resolve(process.env.LOCALAPPDATA))) {
      injected = true;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
    return original(path, options);
  };
  syncBuiltinESMExports();
  try {
    const started = performance.now();
    const heartbeat = new Promise(/** Measure an independent host heartbeat due in ten milliseconds. */ done => {
      setTimeout(/** Return actual elapsed time when the event loop is available. */ () => done(performance.now() - started), 10);
    });
    api.noteEvent(runtime, 'dropped', 'synthetic');
    const elapsed = await heartbeat;
    assert.equal(injected, true);
    assert.ok(elapsed >= 90);
    findings.push({ id: 'A03-health-main-thread', requiredBoundaryPass: false,
      injectedDiskDelayMs: 100, heartbeatDueMs: 10, heartbeatActualMs: Math.round(elapsed) });
  } finally {
    api.disposeRuntime(runtime);
    fs.mkdirSync = original;
    syncBuiltinESMExports();
  }
}

await callbackIo();
await requestCancellation();
await slowDiagnosticWrite();
const result = { commit, recordedAt: new Date().toISOString(), node: process.version, sourceHashes,
  scope: 'Fixed plugin entry with fake host, helper and HTTP; injected disk latency is not an observed real dsh benchmark.',
  harnessAssertions: 'Expected defects reproduced; zero exit is not a product pass.', findings };
fs.writeFileSync(join(root, 'host-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify({ root, ...result }, null, 2)}\n`);
