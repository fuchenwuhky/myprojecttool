import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, existsSync, mkdirSync, writeFileSync, lstatSync } from 'node:fs';
import { join, dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../../', import.meta.url));
const evidenceRoot = 'D:/myprojecttool-local/C01/evidence';
const stageCommands = {
  S01: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'check:licenses', 'check:secrets'],
  S02: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets'],
  S03: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets'],
  S06: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets'],
  S07: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets'],
  S08: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets'],
  S04: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets'],
  S05: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets'],
  S09: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets'],
  R01: ['deps:install', 'typecheck', 'check:structure', 'test:unit', 'test:integration', 'check:licenses', 'check:secrets']
};

/** 取得只读 Git 状态；不把错误消息、身份材料或配置写入证明。 */
function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** 生成实际字节的证明指纹；不输出待检查日志原文。 */
function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** 从自有检查的输出抽取结构化计数或 Node 汇总；不保存第三方日志或测试输入原文。 */
function summarize(name, output) {
  if (name.startsWith('test:')) {
    const summary = {};
    for (const key of ['tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo']) {
      const match = output.match(new RegExp(`(?:#|ℹ)\\s*${key}\\s+(\\d+)`));
      if (match) summary[key] = Number(match[1]);
    }
    if (Object.keys(summary).length > 0) return summary;
    return { scope: '本组没有可解析的用例计数，退出码是唯一结果依据' };
  }
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith('{') || !line.endsWith('}')) continue;
    try { return JSON.parse(line); } catch { return { category: 'SUMMARY_PARSE_FAILED' }; }
  }
  return { scope: '退出码证明此检查结果；没有原始输出入库' };
}

/** 在确定候选上执行一个项目入口，捕获退出码和脱敏汇总；失败不冒充通过。 */
function runCheck(name) {
  const npmCli = join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
  if (!existsSync(npmCli)) throw new Error('NPM_CLI_NOT_AVAILABLE');
  const startedAt = new Date().toISOString();
  const result = spawnSync(process.execPath, [npmCli, 'run', name], {
    cwd: root, encoding: 'utf8', windowsHide: true, timeout: 240000, maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, NODE_DISABLE_COLORS: '1' }
  });
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  return { command: `npm run ${name}`, startedAt, finishedAt: new Date().toISOString(),
    exitCode: result.status, processError: result.error?.code ?? null,
    stdoutSha256: sha256(stdout), stderrSha256: sha256(stderr),
    observations: summarize(name, stdout), passed: result.status === 0 };
}

/** 为本次候选建立新的受控证明目录；拒绝链接、越界和覆盖既有材料。 */
function prepareOutput(stage, commit) {
  const base = resolve(evidenceRoot);
  const directory = resolve(base, stage, commit);
  const child = relative(base, directory);
  if (child.startsWith('..') || isAbsolute(child)) throw new Error('EVIDENCE_SCOPE_DENIED');
  for (const path of [base, join(base, stage), directory]) {
    if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw new Error('EVIDENCE_LINK_DENIED');
  }
  mkdirSync(directory, { recursive: true });
  const path = join(directory, `checks-${new Date().toISOString().replaceAll(/[:.]/g, '-')}.json`);
  if (existsSync(path)) throw new Error('EVIDENCE_ALREADY_EXISTS');
  return path;
}

/** 在干净的 backend/C01 候选上留证；每项真实执行，任一项失败使整体失败且不关闭阶段。 */
function main() {
  try {
    const stage = process.argv[2];
    const commands = stageCommands[stage];
    if (!commands) throw new Error('STAGE_NOT_SUPPORTED');
    if (git(['branch', '--show-current']) !== 'backend/C01') throw new Error('BRANCH_MISMATCH');
    if (git(['status', '--porcelain=v1'])) throw new Error('DIRTY_CANDIDATE');
    const commit = git(['rev-parse', 'HEAD']);
    const checks = [];
    for (const name of commands) checks.push(runCheck(name));
    const sourceUnchanged = git(['status', '--porcelain=v1']) === '';
    const data = { format: 'C01-BE-CHECKS/1', stage, executor: 'Codex，用户在本次会话指定的后端工程师',
      timezone: 'Asia/Shanghai', category: '自动检查及受控模拟边界测试', branch: 'backend/C01', codeCommit: commit,
      sourceUnchanged, developmentNode: process.version, npm: '11.9.0', protocol: 'C01/1',
      lockSha256: sha256(readFileSync(join(root, 'package-lock.json'))),
      modelVerificationInstructionsUsed: 0, newlyPurchasedServices: 0,
      productInstallOrRealDshVerification: '未执行，不能用本记录代替', checks };
    const output = `${JSON.stringify(data, null, 2)}\n`;
    const path = prepareOutput(stage, commit);
    writeFileSync(path, output, { encoding: 'utf8', flag: 'wx' });
    const passed = sourceUnchanged && checks.every(/** 全部必需检查成功才可判本次整体成功。 */ (check) => check.passed);
    process.stdout.write(`${JSON.stringify({ path, bytes: Buffer.byteLength(output), sha256: sha256(output), stage, codeCommit: commit, passed })}\n`);
    process.exitCode = passed ? 0 : 1;
  } catch {
    process.stderr.write('EVIDENCE_RECORD_UNAVAILABLE\n');
    process.exitCode = 1;
  }
}

main();
