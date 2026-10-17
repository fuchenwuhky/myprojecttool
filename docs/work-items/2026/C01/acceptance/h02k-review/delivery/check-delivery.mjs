import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(process.argv[2]);
const candidate = resolve(process.argv[3]);
const repo = resolve(process.argv[4]);
const commit = '0699a0bf2d6d83c6e6e66f443b07bf8f2bfb7ca4';
assert.ok(root.startsWith('D:\\myprojecttool-local\\C01\\acceptance\\20261017-h02k-review\\'));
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
  const rebuilt = join(root, 'out/collector-plugin/myprojecttool-c01-collector-0.2.5.tgz');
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
  const checkoutHelper = Buffer.from(helperBlob.toString('utf8').replace(/\r?\n/g, '\r\n'));
  assert.equal(hashes['protect.ps1'], hash(checkoutHelper));
  const manifest = JSON.parse(fs.readFileSync('candidate-extract/package/package.json', 'utf8'));
  const entry = await import(pathToFileURL(join(root, 'candidate-extract/package/index.js')).href);
  assert.equal(manifest.version, '0.2.5');
  assert.equal(typeof entry.apply, 'function');
  assert.deepEqual(entry.inject, ['sessions']);
  return { pass: true, candidateBytes: delivered.length, candidateSha256: hash(delivered),
    rebuiltByteIdentical: true, files: hashes, helperMatchesCanonicalGitBlob: false,
    helperMatchesGitWithWindowsCrlf: true, canonicalHelperSha256: hash(helperBlob),
    lockSha256: hash(fs.readFileSync('package-lock.json')), exportForm: 'apply', inject: entry.inject,
    entryApplied: false, node: process.version, npm: '11.9.0', vite: '8.3.4', typescript: '7.0.2' };
}

/** Send synthetic summaries directly to the receiver, retaining only statuses and persistence facts. */
async function probeSummaries(context) {
  const summaries = ['会话开始', '等待说明（人工来源）'];
  for (const category of ['read', 'search', 'edit', 'shell', 'other']) {
    summaries.push(`工具活动（类别 ${category}）`, `工具活动（类别 ${category}），结果异常`);
  }
  const invalid = ['SYNTHETIC_BODY_NOT_A_WHITELIST_SUMMARY', '工具活动（类别 invalid）',
    '会话开始 SYNTHETIC_EXTRA_BODY', '工具活动（类别 read）\nSYNTHETIC_BODY'];
  const cases = [];
  for (const [index, summary] of [...summaries, ...invalid].entries()) {
    const valid = index < summaries.length;
    const response = await fetch(`http://127.0.0.1:${context.port}/v1/observation`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-c01-source-identity': context.identity },
      body: JSON.stringify({ protocolVersion: 'C01/1', sourceId: context.sourceId,
        sessionRef: 'synthetic-unconfirmed', kind: 'tool_activity', eventSequence: index,
        occurredAt: new Date().toISOString(), summary, bindingVersion: null })
    });
    const body = await response.text();
    cases.push({ id: `${valid ? 'allowed' : 'rejected'}-${index}`, status: response.status,
      pass: response.status === (valid ? 200 : 400), rejectedInputNotEchoed: valid || !body.includes(summary) });
  }
  return { cases, expectedStored: summaries.length };
}

/** Exercise real loopback HTTP and SQLite with a synthetic source and no real host session. */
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
    const result = await probeSummaries({ port: ingress.port, sourceId, identity: config.sourceIdentity });
    const page = h.expectSuccess(h.call(fixture.deps, 'observation.list', { projectId }));
    const unassigned = page.items.every(/** Check absence of automatic attribution. */ row =>
      row.taskId === null && row.bindingId === null && row.runId === null && row.pendingReview);
    return { ...result, storedCount: page.items.length, allUnassignedPendingReview: unassigned,
      pass: result.cases.every(/** Combine only observed receiver results. */ item => item.pass && item.rejectedInputNotEchoed)
        && page.items.length === result.expectedStored && unassigned,
      scope: 'Actual loopback HTTP and SQLite, synthetic source; no dsh or external network.' };
  } finally {
    await ingress.close();
    fixture.deps.database.close();
  }
}

const result = { commit, recordedAt: new Date().toISOString(), package: await checkPackage(),
  receiver: await checkIngress() };
fs.writeFileSync(join(root, 'delivery-results.json'), `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
