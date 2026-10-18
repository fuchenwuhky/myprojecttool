import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanText } from '../../scripts/quality/secret-rules.mjs';

test('凭证格式检查只返回类别和次数，不泄漏样例原文', /** 用组合的无效合成标记检查检测与输出脱敏，原文不写进仓库。 */ () => {
  const synthetic = 'ghp_' + 'A'.repeat(36);
  const result = scanText(synthetic);
  assert.deepEqual(result, [{ rule: 'github-token', count: 1 }]);
  assert.equal(JSON.stringify(result).includes(synthetic), false);
});

test('带身份网址和私钥格式被识别，明确无效占位值不会误报', /** 检查其他禁止格式及已声明的无效占位边界。 */ () => {
  const url = 'https://' + 'EXAMPLE_USER:EXAMPLE_INVALID_PASSWORD@example.invalid/path';
  const key = '-----BEGIN ' + 'PRIVATE KEY-----';
  assert.equal(scanText(url)[0].rule, 'credential-url');
  assert.equal(scanText(key)[0].rule, 'private-key');
  assert.deepEqual(scanText('api_key = "EXAMPLE_INVALID_NOT_A_SECRET"'), []);
});
