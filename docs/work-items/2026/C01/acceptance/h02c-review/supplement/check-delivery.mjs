import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(process.argv[2]);
const candidate = resolve(process.argv[3]);
const repo = resolve(process.argv[4]);
const commit = 'cfc4cd93dad3bfe4ac366a713a770ca5618ecce1';
assert.ok(root.startsWith('D:\\myprojecttool-local\\C01\\acceptance\\20261017-h02c\\'));
process.chdir(root);
delete process.env.PSModulePath;
process.env.LOCALAPPDATA = join(root, 'supplement-appdata');
process.env.TEMP = join(root, 'supplement-temp');
process.env.TMP = process.env.TEMP;
fs.mkdirSync(process.env.LOCALAPPDATA, { recursive: true });
fs.mkdirSync(process.env.TEMP, { recursive: true });

/** Return only a digest, never file contents. */
function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Import a fixed-source compiled module from the independent snapshot. */
async function moduleAt(name) {
  return import(pathToFileURL(join(root, 'build/tests', name)).href);
}

/** Compare the delivered package with the independent canonical-source rebuild and inspect inert exports. */
async function checkPackage() {
  const rebuilt = join(root, 'out/collector-plugin/myprojecttool-c01-collector-0.2.1.tgz');
  const delivered = fs.readFileSync(candidate);
  assert.ok(delivered.equals(fs.readFileSync(rebuilt)));
  const files = ['index.js', 'package.json', 'protect.ps1', 'cordis.patch.yml'];
  const hashes = {};
  for (const name of files) {
    const bytes = fs.readFileSync(join(root, 'candidate-extract/package', name));
    assert.ok(bytes.equals(fs.readFileSync(join(root, 'out/collector-plugin', name))));
    hashes[name] = hash(bytes);
  }
  const helperBlob = execFileSync('git', ['-C', repo, 'show', `${commit}:packages/collectors/windows/protect.ps1`]);
  assert.equal(hashes['protect.ps1'], hash(helperBlob));
  const manifest = JSON.parse(fs.readFileSync('candidate-extract/package/package.json', 'utf8'));
  const entry = await import(pathToFileURL(join(root, 'candidate-extract/package/index.js')).href);
  assert.equal(manifest.version, '0.2.1');
  assert.equal(typeof entry.apply, 'function');
  assert.deepEqual(entry.inject, ['sessions']);
  return { pass: true, candidateBytes: delivered.length, candidateSha256: hash(delivered),
    rebuiltByteIdentical: true, files: hashes, helperMatchesCanonicalGitBlob: true,
    lockSha256: hash(fs.readFileSync('package-lock.json')), exportForm: 'apply', inject: entry.inject,
    entryApplied: false, node: process.version, npm: '11.9.0', vite: '8.3.4', typescript: '7.0.2' };
}

/** Probe the receiver directly with synthetic text; keep generated test identities only in memory/protected scratch. */
async function checkIngress() {
  const h = await moduleAt('tests/service/harness.js');
  const { startIngress } = await moduleAt('packages/service/observations/ingress.js');
  const { readSourceConfig } = await moduleAt('packages/service/observations/config.js');
  const fixture = h.openHarness();
  const ingress = await startIngress(fixture.deps.database);
  try {
    const { projectId } = h.prepareProject(fixture.deps, fixture.workspace);
    const sourceId = h.prepareSource(fixture.deps, projectId);
    const config = readSourceConfig(fixture.deps.collector);
    const marker = 'SYNTHETIC_BODY_NOT_A_WHITELIST_SUMMARY';
    const response = await fetch(`http://127.0.0.1:${ingress.port}/v1/observation`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-c01-source-identity': config.sourceIdentity },
      body: JSON.stringify({ protocolVersion: 'C01/1', sourceId, sessionRef: 'synthetic-unconfirmed',
        kind: 'tool_activity', eventSequence: 1, occurredAt: new Date().toISOString(), summary: marker,
        bindingVersion: null })
    });
    const page = h.expectSuccess(h.call(fixture.deps, 'observation.list', { projectId }));
    const row = page.items[0];
    return { status: response.status, storedCount: page.items.length,
      syntheticArbitrarySummaryStoredUnchanged: row?.summary === marker,
      taskIdIsNull: row?.taskId === null, bindingIdIsNull: row?.bindingId === null,
      pendingReview: row?.pendingReview, approvalEvidence: 'not included in delivery',
      acceptance: 'Observed behavior only; plugin projection does not prove receiver filtering.',
      scope: 'Actual loopback HTTP and SQLite, synthetic source, no dsh or external network.' };
  } finally {
    await ingress.close();
    fixture.deps.database.close();
  }
}

const result = { commit, recordedAt: new Date().toISOString(), package: await checkPackage(),
  receiver: await checkIngress() };
fs.writeFileSync(join(root, 'supplement-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
