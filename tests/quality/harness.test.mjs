import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkStructure } from '../../scripts/quality/structure.mjs';
import { createFixture, removeFixture, functionLines } from './fixtures.mjs';
import './secrets.test.mjs';
import './license-source.test.mjs';
import './plugin-restore.test.mjs';

const checker = fileURLToPath(new URL('../../scripts/quality/structure.mjs', import.meta.url));
const described = '/** 返回输入，验证合法函数能通过。 */\nfunction sample(value) { return value; }';
const cases = [
  { name: '缺少说明', files: { 'sample.mjs': 'function missing() {}' }, rule: 'description' },
  { name: '语法错误', files: { 'sample.ts': 'function invalid(' }, rule: 'syntax' },
  { name: '五参数', files: { 'sample.mjs': '/** 仅检查参数上限。 */\nfunction sample(a,b,c,d,e) {}' }, rule: 'function-parameters' },
  { name: '四层嵌套', files: { 'sample.mjs': '/** 仅检查嵌套上限。 */\nfunction sample(v) { if(v) { while(v) { if(v) { while(v) {} } } } }' }, rule: 'function-depth' },
  { name: '复杂度超十', files: { 'sample.mjs': '/** 仅检查复杂度上限。 */\nfunction sample(v) { return v || v || v || v || v || v || v || v || v || v || v; }' }, rule: 'function-complexity' },
  { name: '函数超过六十行', files: { 'sample.mjs': functionLines(61) }, rule: 'function-lines' },
  { name: '文件超过五百行', files: { 'sample.mjs': '// 纯数据行数样例\n'.repeat(501) }, rule: 'file-lines' },
  { name: '目录缺少说明', files: { 'sample.mjs': described }, readme: false, rule: 'readme' },
  { name: '直属六文件', files: { 'a.mjs': described, 'b.mjs': described, 'c.mjs': described,
    'd.mjs': described, 'e.mjs': described, 'f.mjs': described }, rule: 'directory-files' },
  { name: 'PowerShell 参数超限', files: { 'sample.ps1': '# 参数上限的静态样例\nfunction Sample($a,$b,$c,$d,$e) { return 1 }' }, rule: 'function-parameters' },
  { name: 'PowerShell 缺说明', files: { 'sample.ps1': 'function Sample { return 1 }' }, rule: 'description' },
  { name: 'PowerShell 方法缺说明', files: { 'sample.ps1': 'class Example { [int] Read() { return 1 } }' }, rule: 'description' },
  { name: '嵌套同名生成目录不获排除', files: { 'feature/README.md': '# 自有功能\n',
    'feature/node_modules/README.md': '# 自有测试目录\n', 'feature/node_modules/sample.mjs': '// 纯数据样例\n'.repeat(501) }, rule: 'file-lines' }
];

for (const item of cases) {
  test(`${item.name}使完整检查返回失败`, { skip: item.name.includes('PowerShell') && process.platform !== 'win32' ? 'Windows PowerShell 专有' : false }, /** 生成隔离违规文本，检查真实入口的规则及非零退出码。 */ () => {
    const root = createFixture(item.files, item.readme !== false);
    try {
      const execution = spawnSync(process.execPath, [checker, '--root', root], { encoding: 'utf8', windowsHide: true });
      assert.equal(execution.status, 1);
      const result = JSON.parse(execution.stdout);
      assert.ok(result.issues.some(/** 样例必须命中预期规则，不能靠另一故障蒙混过关。 */ (issue) => issue.rule === item.rule));
    } finally {
      removeFixture(root);
    }
  });
}

test('合法 TypeScript 方法、访问器和回调均通过且逐项识别', /** 验证具说明的构造方法、访问器和箭头回调没有漏计。 */ () => {
  const source = `class Example {
  /** 构造无敏感样例。 */
  constructor() {}
  /** 获取固定值，供静态解析。 */
  get value(): number { return 1; }
  /** 对输入增加一，返回数字。 */
  method(input: number): number { return input + 1; }
}
const values = [1].map(/** 将输入原样返回。 */ (value: number) => value);`;
  const root = createFixture({ 'sample.ts': source });
  try {
    const result = checkStructure(root);
    assert.deepEqual(result.issues, []);
    assert.equal(result.functions, 4);
  } finally {
    removeFixture(root);
  }
});

test('直属五文件与五百行达到合法边界', /** 验证目录数量和文件行数的硬边界，不误把等于上限判为失败。 */ () => {
  const root = createFixture({ 'a.mjs': described, 'b.mjs': described, 'c.mjs': described,
    'd.mjs': described, 'e.mjs': '// 无执行文本\n'.repeat(500) });
  try {
    assert.deepEqual(checkStructure(root).issues, []);
  } finally {
    removeFixture(root);
  }
});

test('PowerShell 构造方法、方法与回调逐项识别且合法', { skip: process.platform !== 'win32' ? 'Windows 专有（PowerShell/DPAPI）' : false }, /** 验证 PowerShell 函数、类方法及匿名脚本块不会漏计。 */ () => {
  const source = `class Example {
  # 创建无敏感静态样例
  Example() {}
  # 返回固定数字的静态方法
  [int] Read() { return 1 }
}
$callback =
# 仅解析无执行回调样例
{ param($value) return $value }`;
  const root = createFixture({ 'sample.ps1': source });
  try {
    const result = checkStructure(root);
    assert.deepEqual(result.issues, []);
    assert.equal(result.functions, 3);
  } finally {
    removeFixture(root);
  }
});

test('四十一至六十行只提示目标，六十行为合法硬边界', /** 分别验证目标提示与硬上限，不把目标阈值误当成上限。 */ () => {
  const root = createFixture({ 'sample.mjs': functionLines(60) });
  try {
    const result = checkStructure(root);
    assert.deepEqual(result.issues, []);
    assert.equal(result.warnings[0].actual, 60);
  } finally {
    removeFixture(root);
  }
});

test('PowerShell 多行字符串的空行不计入函数有效行', { skip: process.platform !== 'win32' ? 'Windows 专有（PowerShell/DPAPI）' : false }, /** 核验多行字面量的空行不会被整个令牌跨度误计为代码行。 */ () => {
  const source = '# 校验只含少量有效行的无执行样例\nfunction Sample {\n$value = @"\n' +
    '\n'.repeat(80) + '无敏感文字\n"@\nreturn $value\n}';
  const root = createFixture({ 'sample.ps1': source });
  try {
    const result = checkStructure(root);
    assert.deepEqual(result.issues, []);
    assert.deepEqual(result.warnings, []);
  } finally {
    removeFixture(root);
  }
});

test('连续 else if 同层，子函数复杂度独立', /** 验证分支链及嵌套实现的计数不会污染父函数。 */ () => {
  const source = `/** 执行分支链，并独立定义内层函数。 */
function outer(v) {
  if(v === 1) {} else if(v === 2) {} else if(v === 3) {} else if(v === 4) {}
  /** 独立进行短路判断。 */
  function inner(x) { return x || x || x || x || x || x || x || x; }
}`;
  const root = createFixture({ 'sample.mjs': source });
  try {
    const result = checkStructure(root);
    assert.deepEqual(result.issues, []);
    assert.equal(result.functions, 2);
  } finally {
    removeFixture(root);
  }
});
