import fs from 'node:fs';
import path from 'node:path';
import cp from 'node:child_process';
import crypto from 'node:crypto';

const stage = path.resolve(process.argv[2]);
const output = path.resolve(process.argv[3]);
if (!stage.startsWith('D:\\myprojecttool-local\\C01\\acceptance\\')) throw new Error('ISOLATED_STAGE_REQUIRED');
const runtimePath = path.join(stage, 'build/tests/packages/collectors/dsh/plugin/runtime.js');
const testPath = path.join(stage, 'build/tests/tests/collector/lag/config-boundary.test.js');
const runtime = fs.readFileSync(runtimePath);
const test = fs.readFileSync(testPath);
const env = { ...process.env, LOCALAPPDATA: path.join(stage, 'test-local'), TEMP: path.join(stage, 'test-temp'), TMP: path.join(stage, 'test-temp') };
delete env.PSModulePath;
fs.mkdirSync(env.TEMP, { recursive: true });

/** Hash evidence without printing source or configuration contents. */
function hash(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }

/** Run only the named isolated test; retain its complete output and exit code. */
function run(name) {
  const result = cp.spawnSync(process.execPath, ['--test', '--test-name-pattern=读取期间运行切换时丢弃旧轮次结果', testPath],
    { cwd: stage, env, encoding: 'utf8', timeout: 60000 });
  fs.writeFileSync(path.join(output, name + '.log'), (result.stdout ?? '') + (result.stderr ?? ''));
  return { exitCode: result.status, signal: result.signal, error: result.error?.code ?? null };
}

/** Temporarily retain the stale result in compiled snapshot only, then compare current and restored assertions. */
function compare() {
  const text = runtime.toString();
  const at = text.indexOf('function applyRound(runtime, read)');
  if (at < 0) throw new Error('APPLY_ROUND_NOT_FOUND');
  const head = text.slice(0, at);
  const tail = text.slice(at);
  const old = 'runtime.snapshot = null;';
  if (!tail.includes(old)) throw new Error('SNAPSHOT_RESET_NOT_FOUND');
  fs.writeFileSync(runtimePath, head + tail.replace(old, 'runtime.snapshot = read.result.ok ? read.result.config : null;'));
  const current = run('guard-current-mutant');
  const testText = test.toString();
  const anchor = '        const error = runtime.lastError;';
  if (testText.split(anchor).length !== 2) throw new Error('TEST_ANCHOR_NOT_UNIQUE');
  fs.writeFileSync(testPath, testText.replace(anchor, '        assert.equal(runtime.snapshot === null, true, "old result must be discarded before disposal");\n' + anchor));
  const restored = run('guard-restored-mutant');
  return { current, restored, currentMissedMutation: current.exitCode === 0,
    restoredAssertionCaughtMutation: restored.exitCode !== null && restored.exitCode !== 0 };
}

fs.mkdirSync(output, { recursive: true });
let checks;
try { checks = compare(); }
finally { fs.writeFileSync(runtimePath, runtime); fs.writeFileSync(testPath, test); }
const report = { commit: '0699a0bf2d6d83c6e6e66f443b07bf8f2bfb7ca4', checks,
  originalsRestored: fs.readFileSync(runtimePath).equals(runtime) && fs.readFileSync(testPath).equals(test),
  originalHashes: { runtime: hash(runtime), test: hash(test) },
  scope: 'Mutation only in disposable compiled archive; product worktree untouched. This tests assertion strength, not a current production failure.' };
fs.writeFileSync(path.join(output, 'test-guard-results.json'), JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
