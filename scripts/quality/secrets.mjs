import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanText } from './secret-rules.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));

/** 读取 Git 的受控文本结果；错误输出只在上层转为类别，不显示认证或被检查内容。 */
function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 20 * 1024 * 1024 });
}

/** 检查一个文本版本并累计分类；不在发现凭证时返回匹配文本或行内容。 */
function inspect(source, location, result) {
  result.versions += 1;
  for (const finding of scanText(source)) result.findings.push({ location, ...finding });
}

/** 检查当前受 Git 管理或未忽略的新文件；未提交内容与已提交历史是分开的检查对象。 */
function inspectWorktree(result) {
  const files = git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']).split('\0');
  for (const file of files) {
    if (!file) continue;
    inspect(readFileSync(join(root, file), 'utf8'), file, result);
  }
}

/** 检查准备推送范围内每个完整提交的文件和提交说明；必须先验证两端都是存在的提交。 */
function inspectHistory(range, result) {
  const parts = range.split('..');
  if (parts.length !== 2 || !parts.every(/** 范围只接受明确的完整或缩写提交编号。 */ (part) => /^[0-9a-f]{7,40}$/i.test(part))) throw new Error('INVALID_RANGE');
  for (const part of parts) git(['rev-parse', '--verify', `${part}^{commit}`]);
  const commits = git(['rev-list', '--reverse', range]).trim().split('\n');
  for (const commit of commits) {
    if (!commit) continue;
    result.commits += 1;
    inspect(git(['show', '-s', '--format=%B', commit]), `${commit}:message`, result);
    const files = git(['ls-tree', '-r', '--name-only', '-z', commit]).split('\0');
    for (const file of files) {
      if (file) inspect(git(['show', `${commit}:${file}`]), `${commit}:${file}`, result);
    }
  }
}

/** 执行内容或新增历史凭证检查；失败只返回分类，自动未命中仍须人工复核。 */
function main() {
  try {
    const args = process.argv.slice(2);
    const result = { versions: 0, commits: 0, findings: [] };
    if (args.length === 0) inspectWorktree(result);
    else if (args.length === 2 && args[0] === '--range') inspectHistory(args[1], result);
    else throw new Error('INVALID_ARGUMENT');
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = result.findings.length ? 1 : 0;
  } catch {
    process.stderr.write('SECRET_CHECK_UNAVAILABLE\n');
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
