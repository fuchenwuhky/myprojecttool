import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

export const commit = '4715d4ee12b88cfc9043935f50b1afa5d30166c2';
const repo = resolve(process.argv[2]);
const output = resolve(process.argv[3]);
fs.mkdirSync(output, { recursive: true });
export const root = fs.mkdtempSync(join(output, 'h02a3-review-'));
process.env.LOCALAPPDATA = join(root, 'local-app-data');
delete process.env.PSModulePath;
fs.writeFileSync(join(root, 'package.json'), '{"type":"module"}\n');
export const sourceHashes = {};
const modules = ['dsh/plugin/runtime', 'dsh/plugin/entry', 'dsh/config/read',
  'dsh/transport/queue', 'dsh/projection/project', 'windows/config-store', 'windows/config-protection'];
for (const name of modules) {
  const path = `packages/collectors/${name}.ts`;
  const source = execFileSync('git', ['-C', repo, 'show', `${commit}:${path}`], { encoding: 'utf8' });
  const target = join(root, `packages/collectors/${name}.js`);
  fs.mkdirSync(dirname(target), { recursive: true });
  fs.writeFileSync(target, stripTypeScriptTypes(source, { mode: 'transform' }));
  sourceHashes[path] = createHash('sha256').update(source).digest('hex');
}
export const helper = join(root, 'stub-helper.ps1');
fs.writeFileSync(helper, execFileSync('git', ['-C', repo, 'show',
  `${commit}:tests/collector/lag/stub-helper.ps1`], { encoding: 'utf8' }));
fs.copyFileSync(helper, join(root, 'packages/collectors/dsh/plugin/protect.ps1'));

/** Import only the fixed-source compiled fixture modules. */
async function moduleAt(name) {
  return import(pathToFileURL(join(root, `packages/collectors/${name}.js`)).href);
}
export const runtimeApi = await moduleAt('dsh/plugin/runtime');
export const configApi = await moduleAt('dsh/config/read');
export const storeApi = await moduleAt('windows/config-store');
export const pluginApi = await moduleAt('dsh/plugin/entry');
export const queueApi = await moduleAt('dsh/transport/queue');
export const limits = { ...pluginApi.runtimeLimits, healthMinIntervalMs: 1, healthFailureBackoffMs: 1000 };

/** Wait a bounded test interval, without operating any real host. */
export function wait(ms) {
  return new Promise(/** Resolve the fixture timer after the requested interval. */ done => setTimeout(done, ms));
}

/** Create synthetic configuration; identity and session fields contain no real credentials or user data. */
function config(sourceId) {
  return { protocolVersion: 'C01/1', sourceId, sourceIdentity: 'TEST_ONLY_NOT_A_REAL_IDENTITY', port: 1,
    allowedRoot: null, confirmedSessions: ['synthetic-confirmed'], bindingVersions: {},
    issuedAt: '2026-10-15T00:00:00.000Z', expiresAt: '2099-01-01T00:00:00.000Z' };
}

/** Create two independent config versions and point to the older one for controlled switching tests. */
export function workspace(name) {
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

/** Start the real plugin entry against a fake host and fake config helper; retain only callback handles. */
export async function openPlugin(name) {
  const ws = workspace(name);
  const events = new Map();
  const runtime = pluginApi.apply({ on: /** Capture a host subscription for isolated invocation. */ (event, listener) => {
    events.set(event, listener);
  } }, { configRef: ws.base });
  await runtimeApi.awaitRefresh(runtime);
  if (runtimeApi.currentConfig(runtime) === null) throw new Error('Fixture configuration unavailable');
  return { ws, runtime, events };
}

/** Provide a minimal unconfirmed session with synthetic metadata. */
export function candidateSession() {
  return { header: { id: 'synthetic-candidate', cwd: root, createdAt: new Date().toISOString() } };
}
