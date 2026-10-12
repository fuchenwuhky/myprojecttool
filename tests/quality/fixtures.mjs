import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, relative, isAbsolute } from 'node:path';

/** 在独立临时目录生成纯数据样例及目录说明；只返回本次创建的目录，样例永不执行。 */
export function createFixture(files, withReadme = true) {
  const root = mkdtempSync(join(tmpdir(), 'myprojecttool-S01-'));
  if (withReadme) writeFileSync(join(root, 'README.md'), '# 无敏感结构检查样例\n');
  for (const [file, source] of Object.entries(files)) {
    const target = resolve(root, file);
    const child = relative(root, target);
    if (child.startsWith('..') || isAbsolute(child)) throw new Error('FIXTURE_OUTSIDE_ROOT');
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, source, 'utf8');
  }
  return root;
}

/** 仅删除本次测试创建的临时目录；删除前校验绝对范围和专用名称，不处理项目数据。 */
export function removeFixture(root) {
  const target = resolve(root);
  const child = relative(resolve(tmpdir()), target);
  if (!child.startsWith('myprojecttool-S01-') || child.includes('..') || isAbsolute(child)) throw new Error('FIXTURE_CLEANUP_DENIED');
  rmSync(target, { recursive: true, force: false });
}

/** 生成指定行数的函数体纯文本；声明名称互异，避免语法错误掩盖行数规则。 */
export function functionLines(count) {
  const lines = ['/** 验证函数行数边界的无执行样例。 */', 'function measured() {'];
  for (let index = 0; index < count - 2; index += 1) lines.push(`  const value${index} = ${index};`);
  lines.push('}');
  return lines.join('\n');
}
