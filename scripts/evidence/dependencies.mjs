import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { declaredStandardNotice } from './license-source.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const supplementPath = join(root, 'docs/work-items/2026/C01/delivery/S01/license-supplements.json');
const supplements = existsSync(supplementPath) ? JSON.parse(readFileSync(supplementPath, 'utf8')).records : [];

/** 读取本工程的 JSON 数据；失败交给入口统一报类别，不回显文件内容。 */
function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** 对实际字节生成完整性指纹；哈希只用于核对，不作为来源可信性或授权证明。 */
function hash(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** 收集已安装包根目录内许可证和必要声明，保留原文与指纹；不遍历用户文件。 */
function licenseTexts(directory) {
  const documents = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !/^(LICEN[SC]E|COPYING|NOTICE)([.-].*)?$/i.test(entry.name)) continue;
    const bytes = readFileSync(join(directory, entry.name));
    if (bytes.length > 2 * 1024 * 1024) throw new Error('LICENSE_TOO_LARGE');
    documents.push({ file: entry.name, bytes: bytes.length, sha256: hash(bytes), text: bytes.toString('utf8') });
  }
  return documents;
}

/** 合并随包原文和已核对的固定源码许可；补充材料校验不符即失败，不编造缺失原文。 */
function packageNotices(directory, identity) {
  const documents = licenseTexts(directory);
  for (const supplement of supplements) {
    if (`${supplement.name}@${supplement.version}` !== identity) continue;
    if (hash(Buffer.from(supplement.text, 'utf8')) !== supplement.sha256) throw new Error('SUPPLEMENT_INTEGRITY');
    documents.push({ ...supplement, recordScope: '固定上游版本的原始许可' });
  }
  return documents;
}

/** 记录锁定包的精确来源、许可与当前平台安装状态；未安装包不伪造其许可原文。 */
function describePackage(path, entry) {
  const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
  const directory = join(root, path);
  const present = existsSync(join(directory, 'package.json'));
  const installed = present ? readJson(join(directory, 'package.json')) : null;
  const expected = { name, version: entry.version, integrity: entry.integrity,
    license: installed?.license ?? entry.license ?? null };
  return {
    path, name, version: entry.version, resolved: entry.resolved ?? null,
    integrity: entry.integrity ?? null, declaredLicense: expected.license,
    optional: entry.optional === true, development: entry.dev === true,
    installed: present, installedVersion: installed?.version ?? null,
    notices: present ? allNotices(directory, expected) : [],
    recordScope: present ? '下载包的实际许可与声明' : '锁定但当前平台未安装；打包前复核是否进入产物'
  };
}

/** 优先保留上游原文；只有已核对发布声明的标准许可可关联 SPDX 正文，未声明仍失败。 */
function allNotices(directory, expected) {
  const notices = packageNotices(directory, `${expected.name}@${expected.version}`);
  if (notices.length) return notices;
  const standard = declaredStandardNotice(directory, expected);
  if (standard) notices.push(standard);
  return notices;
}

/** 核查根直接依赖与锁定版本，并逐包检查完整性及许可声明；不把安装元数据当运行成功。 */
function validateInventory(manifest, lock, records) {
  const issues = [];
  const direct = { ...manifest.dependencies, ...manifest.devDependencies };
  for (const [name, version] of Object.entries(direct)) {
    if (lock.packages[`node_modules/${name}`]?.version !== version) issues.push({ name, rule: 'direct-version' });
  }
  for (const record of records) {
    issues.push(...validateRecord(record));
  }
  return issues;
}

/** 核对单个包的来源、许可和当前平台安装一致性；缺项保留明确类别。 */
function validateRecord(record) {
  const issues = [];
  if (!record.integrity || !record.resolved?.startsWith('https://registry.npmjs.org/')) issues.push({ name: record.name, rule: 'source-integrity' });
  if (!record.declaredLicense) issues.push({ name: record.name, rule: 'license-declaration' });
  if (!record.installed && !record.optional) issues.push({ name: record.name, rule: 'required-package-missing' });
  if (record.installed && record.installedVersion !== record.version) issues.push({ name: record.name, rule: 'installed-version' });
  return issues;
}

/** 标出已安装但没有取得完整许可文本的包；许可名称不能冒充完整文本和必要声明。 */
function validateNotices(records) {
  const issues = [];
  for (const record of records) {
    if (record.installed && record.notices.length === 0) issues.push({ name: record.name, version: record.version, rule: 'license-text-missing' });
  }
  return issues;
}

/** 生成可复核第三方来源和完整许可索引；缺项失败，缺少随包许可文本另列待复核数量。 */
function main() {
  try {
    const manifest = readJson(join(root, 'package.json'));
    const lockBytes = readFileSync(join(root, 'package-lock.json'));
    const lock = JSON.parse(lockBytes.toString('utf8'));
    const records = [];
    for (const [path, entry] of Object.entries(lock.packages)) {
      if (path) records.push(describePackage(path, entry));
    }
    const issues = [...validateInventory(manifest, lock, records), ...validateNotices(records)];
    const data = { format: 'C01-S01/1', generator: 'scripts/evidence/dependencies.mjs',
      lockSha256: hash(lockBytes), direct: { ...manifest.dependencies, ...manifest.devDependencies }, records, issues };
    const output = join(root, 'docs/work-items/2026/C01/delivery/S01/THIRD_PARTY_NOTICES.json');
    writeFileSync(output, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    const missingTexts = records.filter(/** 只统计已安装且未带根许可文本的包。 */ (record) => record.installed && record.notices.length === 0).length;
    process.stdout.write(`${JSON.stringify({ packages: records.length, missingTexts, issues })}\n`);
    process.exitCode = issues.length ? 1 : 0;
  } catch {
    process.stderr.write('DEPENDENCY_INVENTORY_UNAVAILABLE\n');
    process.exitCode = 1;
  }
}

main();
