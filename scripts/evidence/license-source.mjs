import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const directory = fileURLToPath(new URL('../../docs/work-items/2026/C01/delivery/S01/', import.meta.url));
const declarations = JSON.parse(readFileSync(join(directory, 'license-declarations.json'), 'utf8')).records;
const standards = JSON.parse(readFileSync(join(directory, 'license-standard-texts.json'), 'utf8')).standards;

/** 计算精确发布声明、包元信息或标准正文的字节指纹，不改动或补写其内容。 */
function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** 核对精确版本的发布声明与当前锁定包；作者信息保留原样，不推定为版权所有者。 */
function verifyDeclaration(declaration, expected) {
  const published = declaration.publishedDeclaration;
  if (published.name !== expected.name || published.version !== expected.version) throw new Error('LICENSE_IDENTITY_MISMATCH');
  if (published.license !== expected.license || declaration.licenseId !== expected.license) throw new Error('LICENSE_DECLARATION_MISMATCH');
  if (published.integrity !== expected.integrity || declaration.integrity !== expected.integrity) throw new Error('LICENSE_INTEGRITY_MISMATCH');
  if (digest(JSON.stringify(published)) !== declaration.publishedDeclarationSha256) throw new Error('LICENSE_DECLARATION_CHANGED');
  const source = `https://registry.npmjs.org/${encodeURIComponent(expected.name)}/${expected.version}`;
  if (declaration.source !== source) throw new Error('LICENSE_SOURCE_MISMATCH');
}

/** 核对下载包实际元信息与保存的发布证据；包内容变化不能沿用另一版本的许可关联。 */
function verifyPackage(declaration, bytes) {
  if (digest(bytes) !== declaration.packageJsonSha256) throw new Error('PACKAGE_METADATA_CHANGED');
  const actual = JSON.parse(bytes.toString('utf8'));
  if (actual.name !== declaration.name || actual.version !== declaration.version) throw new Error('PACKAGE_IDENTITY_MISMATCH');
  if (actual.license !== declaration.licenseId) throw new Error('PACKAGE_LICENSE_CHANGED');
}

/** 核对有正式发布声明的 MIT／BSD 标准正文；不得把通用正文误标为上游独立 LICENSE。 */
function verifyStandard(declaration, standard) {
  if (!['MIT', 'BSD-2-Clause'].includes(declaration.licenseId)) throw new Error('STANDARD_LICENSE_NOT_SUPPORTED');
  if (standard.licenseId !== declaration.licenseId) throw new Error('STANDARD_LICENSE_MISMATCH');
  if (digest(standard.text) !== standard.sha256) throw new Error('STANDARD_LICENSE_CHANGED');
  if (!/^[0-9a-f]{40}$/i.test(standard.commit)) throw new Error('STANDARD_REFERENCE_INVALID');
  const source = `https://github.com/spdx/license-list-data/blob/${standard.commit}/json/details/${standard.licenseId}.json`;
  if (standard.source !== source) throw new Error('STANDARD_SOURCE_INVALID');
}

/** 将发布声明、原始包字节、锁定身份与标准正文一起核对；任一不符就失败，不静默放行。 */
export function validateLicenseEvidence(declaration, standard, bytes, expected) {
  verifyDeclaration(declaration, expected);
  verifyPackage(declaration, bytes);
  verifyStandard(declaration, standard);
}

/** 为明确审阅的精确发布包提供标准许可材料；无声明的包仍缺项，不生成假授权或版权。 */
export function declaredStandardNotice(packageDirectory, expected) {
  const declaration = declarations.find(/** 只选择相同包与精确版本的实际发布记录。 */ (item) => item.name === expected.name && item.version === expected.version);
  if (!declaration) return null;
  const standard = standards.find(/** 标准标识必须与发布者声明相同。 */ (item) => item.licenseId === declaration.licenseId);
  if (!standard) throw new Error('STANDARD_LICENSE_NOT_FOUND');
  const bytes = readFileSync(join(packageDirectory, 'package.json'));
  validateLicenseEvidence(declaration, standard, bytes, expected);
  return { file: `SPDX-${standard.licenseId}`, bytes: Buffer.byteLength(standard.text),
    sha256: standard.sha256, text: standard.text, source: standard.source,
    recordScope: '精确 npm 发布声明明确采用的 SPDX 标准正文；不是上游独立 LICENSE 文件',
    publishedDeclaration: declaration.publishedDeclaration, declarationSource: declaration.source,
    packageJsonSha256: declaration.packageJsonSha256, providedAuthor: declaration.providedAuthor,
    copyrightNotice: declaration.copyrightNotice, copyrightStatus: declaration.copyrightStatus };
}
