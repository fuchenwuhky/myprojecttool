import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';

/** 以 UTF-8 读取受控项目文件；底层读取失败交给入口报告，避免输出文件内容。 */
export function readText(path) {
  return readFileSync(path, 'utf8');
}

/** 判定直属手写代码及带执行命令的包配置；锁文件按已登记的 npm 生成来源排除。 */
export function isAuthoredCode(file, policy) {
  if (policy.generatedFiles.includes(file)) return false;
  if (file === 'package.json') return true;
  return policy.authoredExtensions.includes(extname(file).toLowerCase());
}

/** 遍历自有目录并收集文件及 README；拒绝目录链接，不读取排除目录或跳出根目录。 */
export function collectTree(root, policy) {
  const result = { files: [], directories: 0, issues: [] };
  collectDirectory(root, root, policy, result);
  return result;
}

/** 收集一个目录的直属文件并检查数量和说明；有意义的子目录继续独立检查。 */
function collectDirectory(root, directory, policy, result) {
  result.directories += 1;
  const local = relative(root, directory).replaceAll('\\', '/');
  if (!existsSync(join(directory, 'README.md'))) result.issues.push({ file: local || '.', rule: 'readme' });
  let codeCount = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    const file = relative(root, path).replaceAll('\\', '/');
    if (isExcluded(file, policy)) continue;
    if (entry.isSymbolicLink()) {
      result.issues.push({ file, rule: 'linked-authored-path' });
      continue;
    }
    if (entry.isDirectory()) collectDirectory(root, path, policy, result);
    else {
      result.files.push(file);
      if (isAuthoredCode(file, policy)) codeCount += 1;
    }
  }
  if (codeCount > policy.maxFiles) result.issues.push({ file: local || '.', rule: 'directory-files', actual: codeCount, limit: policy.maxFiles });
}

/** 根元数据文件与明确的生成目录才可排除；不会按子目录同名自动排除手写材料。 */
function isExcluded(file, policy) {
  return policy.excludedDirectories.includes(file) || file === '.git';
}
