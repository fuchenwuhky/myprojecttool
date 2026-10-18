import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateLicenseEvidence, declaredStandardNotice } from '../../scripts/evidence/license-source.mjs';

const directory = fileURLToPath(new URL('../../docs/work-items/2026/C01/delivery/S01/', import.meta.url));
const declarations = JSON.parse(readFileSync(`${directory}/license-declarations.json`, 'utf8')).records;
const standards = JSON.parse(readFileSync(`${directory}/license-standard-texts.json`, 'utf8')).standards;
const declaration = declarations.find(/** 选择实际下载的 err-code 精确发布证据。 */ (item) => item.name === 'err-code');
const standard = standards.find(/** 选择发布者明确声明的 MIT 标准正文。 */ (item) => item.licenseId === 'MIT');
const packageDirectory = fileURLToPath(new URL('../../node_modules/err-code/', import.meta.url));
const bytes = readFileSync(`${packageDirectory}/package.json`);
const expected = { name: 'err-code', version: '2.0.3', license: 'MIT', integrity: declaration.integrity };

test('正式 SPDX 声明可关联标准正文且保持版权信息真实', /** 证明精确发布证据匹配时补齐正文，并明确区分正文来源与上游文件。 */ () => {
  validateLicenseEvidence(declaration, standard, bytes, expected);
  const notice = declaredStandardNotice(packageDirectory, expected);
  assert.equal(notice.text, standard.text);
  assert.equal(notice.copyrightNotice, null);
  assert.ok(notice.recordScope.includes('不是上游独立 LICENSE'));
});

test('另一锁定完整性不能沿用原许可关联', /** 拒绝同名包却对应其他发布物的证据。 */ () => {
  assert.throws(/** 核验错误完整性会明确拒绝。 */ () => validateLicenseEvidence(declaration, standard, bytes,
    { ...expected, integrity: 'EXAMPLE_INVALID_INTEGRITY' }), /LICENSE_INTEGRITY_MISMATCH/);
});

test('包元信息字节变化使原许可证据失效', /** 防止未核验下载包冒用已保存元信息。 */ () => {
  assert.throws(/** 任何字节变化都会命中对应拒绝。 */ () => validateLicenseEvidence(declaration, standard,
    Buffer.concat([bytes, Buffer.from('\n')]), expected), /PACKAGE_METADATA_CHANGED/);
});

test('标准正文被改写不能报告许可通过', /** 正文必须与固定来源的已核对指纹相同。 */ () => {
  assert.throws(/** 错误正文不能靠相同标准名称蒙混过关。 */ () => validateLicenseEvidence(declaration,
    { ...standard, text: 'EXAMPLE_INVALID_LICENSE_TEXT' }, bytes, expected), /STANDARD_LICENSE_CHANGED/);
});
