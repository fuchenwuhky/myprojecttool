/**
 * @file structure.test.ts
 * @description 代码结构与治理规范自动化合规测试 (500 行限制、5 代码文件限制、UTF-8 检查)。
 */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const CODE_EXTENSIONS = new Set(['.ts', '.js', '.css', '.html', '.json']);

/** 检查目录项是否为 README 说明文件。 */
function isReadmeEntry(e: fs.Dirent): boolean {
  return e.isFile() && e.name.toLowerCase() === 'readme.md';
}

/** 检查目录项是否属于受控代码文件。 */
function isCodeFileEntry(e: fs.Dirent): boolean {
  if (!e.isFile()) return false;
  const ext = path.extname(e.name).toLowerCase();
  return CODE_EXTENSIONS.has(ext);
}

/** 提取目录项名称字符串。 */
function getEntryName(e: fs.Dirent): string {
  return e.name;
}

/**
 * 递归检查目录与文件合规性。
 * @param dir 当前检查目录
 */
export function checkDirectoryCompliance(dir: string): void {
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  // 1. 检查 README.md 是否存在
  const hasReadme = entries.some(isReadmeEntry);
  assert.ok(hasReadme, `目录 ${dir} 必须包含 README.md`);

  // 2. 检查直属代码文件数量是否 <= 5
  const codeFiles = entries.filter(isCodeFileEntry);
  assert.ok(
    codeFiles.length <= 5,
    `目录 ${dir} 直属自有代码文件为 ${codeFiles.length} 个，超过 5 个上限！[${codeFiles.map(getEntryName).join(', ')}]`
  );

  // 3. 检查每个文件的物理行数与编码
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      checkDirectoryCompliance(fullPath);
    } else if (entry.isFile() && (isCodeFileEntry(entry) || entry.name.toLowerCase() === 'readme.md')) {
      const buffer = fs.readFileSync(fullPath);
      // 检查 UTF-8 乱码
      assert.ok(!buffer.includes(Buffer.from([0xef, 0xbf, 0xbd])), `文件 ${fullPath} 包含 UTF-8 乱码字符 (\\ufffd)`);

      // 检查物理行数 <= 500
      const lines = buffer.toString('utf-8').split('\n').length;
      assert.ok(lines <= 500, `文件 ${fullPath} 物理行数为 ${lines}，超过 500 行上限！`);
    }
  }
}

/**
 * 执行结构合规自动化测试套件。
 */
export function runStructureTests(): void {
  const uiRoot = path.resolve(import.meta.dirname, '..');
  checkDirectoryCompliance(uiRoot);
  console.log('✔ [PASS] Structure compliance (<=5 files, <=500 lines, UTF-8) tests passed');
}
