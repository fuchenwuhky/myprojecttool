import fs from 'node:fs';
import cp from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';

const repo = 'D:/myprojecttool';
const raw = 'D:/myprojecttool-local/C01/acceptance/20261017-h02l-review';
const stage = raw + '/source-1548f01';
const head = '1548f018273e3e12e8d08474124125834c46e785';
const previous = repo + '/docs/work-items/2026/C01/acceptance/h02k-review';
const oldManifest = JSON.parse(fs.readFileSync(previous + '/manifest.json', 'utf8'));
const oldApp = JSON.parse(fs.readFileSync(previous + '/delivery/application-inspection.json', 'utf8'));
const candidate = 'D:/myprojecttool-local/C01/evidence/F09/myprojecttool-c01-collector-0.2.5.tgz';

/** Hash a supplied artifact without executing or installing it. */
function inspect(file) {
  const bytes = fs.readFileSync(file);
  return { path: file, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}

/** Record exact changed inputs between prior validated source and this fixed submission. */
function diff(base, inputs) {
  return cp.execFileSync('git', ['-C', repo, 'diff', '--name-only', base + '..' + head, '--', ...inputs],
    { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
}

/** Validate the archive name list before extracting to a fresh isolated directory; compare all four file hashes. */
function inspectCandidate() {
  const expected = oldManifest.checks.package;
  const archive = inspect(candidate);
  const names = cp.execFileSync('tar', ['-tf', candidate], { encoding: 'utf8' }).trim().split(/\r?\n/).sort();
  const allowed = Object.keys(expected.files).map(/** Fixed relative names only. */ name => 'package/' + name).sort();
  if (JSON.stringify(names) !== JSON.stringify(allowed)) throw Error('CANDIDATE_ENTRIES_CHANGED');
  const extract = fs.mkdtempSync(path.join(stage, 'candidate-verify-'));
  cp.execFileSync('tar', ['-xf', candidate, '-C', extract]);
  const files = Object.keys(expected.files).map(/** Compare file bytes with prior independently rebuilt package. */ name => {
    const item = inspect(extract + '/package/' + name);
    return { ...item, name, pass: item.sha256 === expected.files[name] };
  });
  const manifest = JSON.parse(fs.readFileSync(extract + '/package/package.json', 'utf8'));
  return { ...archive, version: manifest.version, names, files, pass: archive.bytes === expected.candidateBytes
    && archive.sha256 === expected.candidateSha256 && manifest.version === '0.2.5'
    && files.every(/** Require every package file. */ item => item.pass), extractedAt: extract };
}

const pluginInputs = diff('0699a0b', ['packages/collectors', 'scripts/verification/plugin/build-plugin.mjs',
  'package.json', 'package-lock.json']);
const applicationInputs = diff('f78fc8f', ['packages', 'apps', 'package.json', 'package-lock.json']);
const integrationInputs = diff('0699a0b', ['packages', 'tests/service', 'tests/collector', 'scripts/verification/run-tests.mjs']);
const appFiles = [[oldApp.app, oldApp], [oldApp.protectionHelper.path, oldApp.protectionHelper],
  [oldApp.executable.path, oldApp.executable]].map(/** Compare delivered app, helper and executable with last independent review. */
  ([file, expected]) => { const item = inspect(file); return { ...item, pass: item.bytes === expected.bytes && item.sha256 === expected.sha256 }; });
const candidateResult = inspectCandidate();
const report = { sourceCommit: head, previousIndependentReview: '0699a0bf2d6d83c6e6e66f443b07bf8f2bfb7ca4',
  applicationDeclaredBuild: 'f78fc8fd93e46c536732e9f157ff253ba7b9cdb2', pluginInputs, applicationInputs, integrationInputs,
  candidate: candidateResult, appFiles, pass: pluginInputs.length === 0 && applicationInputs.length === 0
    && integrationInputs.length === 0 && candidateResult.pass && appFiles.every(/** Require every delivered app file. */ item => item.pass),
  rebuiltThisRound: false, appliedOrInstalled: false, note: 'Inputs and delivered bytes unchanged; retain prior rebuild and integration evidence per RWK v1.13.' };
fs.writeFileSync(raw + '/artifacts.json', JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify({ pass: report.pass, pluginInputs, applicationInputs, integrationInputs,
  candidate: candidateResult.sha256, appFiles }, null, 2) + '\n');
if (!report.pass) process.exitCode = 1;
