import { resolve, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectTree, isAuthoredCode, readText } from './filesystem.mjs';
import { inspectJavaScript } from './javascript.mjs';
import { inspectPowerShell } from './powershell/bridge.mjs';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const policy = JSON.parse(readText(join(projectRoot, 'scripts/quality/policy.json')));

/** 按批准口径检查完整自有目录；参数只允许显式检查根，不执行根目录中的文件。 */
export function checkStructure(root) {
  const tree = collectTree(root, policy);
  const result = { directories: tree.directories, files: 0, functions: 0, issues: tree.issues, warnings: [] };
  for (const file of tree.files) {
    if (!isAuthoredCode(file, policy)) continue;
    result.files += 1;
    const debt = policy.prototypeDebt?.[file];
    if (debt) {
      // 手工原型按草案来源登记为可见欠账；不冒充生成文件，也不静默豁免为通过。
      result.warnings.push({ file, rule: 'prototype-debt', owner: debt.owner });
      continue;
    }
    const source = readText(join(root, file));
    const lines = source.split(/\r?\n/).length - Number(source.endsWith('\n'));
    if (lines > policy.maxFileLines) result.issues.push({ file, rule: 'file-lines', actual: lines, limit: policy.maxFileLines });
    const inspection = inspectCode(root, file, source);
    result.functions += inspection.functions;
    result.issues.push(...inspection.issues);
    result.warnings.push(...inspection.warnings);
  }
  return result;
}

/** 按语言选择真正解析器；尚无函数解析支持的执行语言明确失败，不默默跳过。 */
function inspectCode(root, file, source) {
  const extension = extname(file).toLowerCase();
  if (['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'].includes(extension)) return inspectJavaScript(file, source, policy);
  if (['.ps1', '.psm1'].includes(extension)) return inspectPowerShell(join(root, file), file, policy);
  if (file === 'package.json' || ['.css', '.scss', '.sql'].includes(extension)) return { functions: 0, issues: [], warnings: [] };
  if (extension === '.html' && !/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(source)) return { functions: 0, issues: [], warnings: [] };
  return { functions: 0, issues: [{ file, rule: 'unsupported-authored-language' }], warnings: [] };
}

/** 运行结构检查并以非零退出表达失败；输出仅含项目相对位置、规则和计数。 */
function main() {
  try {
    const args = process.argv.slice(2);
    if (args.length !== 0 && (args.length !== 2 || args[0] !== '--root')) throw new Error('INVALID_ARGUMENT');
    const root = args.length ? resolve(args[1]) : projectRoot;
    const result = checkStructure(root);
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = result.issues.length ? 1 : 0;
  } catch {
    process.stderr.write('STRUCTURE_CHECK_UNAVAILABLE\n');
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
