/**
 * @file views.test.ts
 * @description 五大业务视图渲染与无噪点标题、XSS 防御测试。
 */
import assert from 'node:assert';
import { escapeHtml } from '../src/components/common.js';
import { renderPlanView } from '../src/views/plan.js';
import { renderRecordsView } from '../src/views/records.js';
import { renderSetupView } from '../src/views/setup.js';
import { renderRolesView } from '../src/views/roles.js';
import { renderSourcesView } from '../src/views/sources.js';
import { MOCK_PROJECT, MOCK_STEPS, MOCK_RECORDS, MOCK_ROLES, MOCK_SOURCES } from '../src/mock/dataset.js';

/** 测试 XSS 安全转义与纯文本防护 (A10)。 */
function testSecurityAndEscaping(): void {
  const dangerous = '<script>alert("xss")</script>&foo=\'bar\'';
  const safe = escapeHtml(dangerous);
  assert.ok(!safe.includes('<script>'));
  assert.ok(safe.includes('&lt;script&gt;'));
  assert.ok(safe.includes('&amp;foo='));
}

/** 测试工作计划三阶段展示与原文位置 (A03/A04/A10)。 */
function testPlanView(): void {
  const stepsWithLocation = [
    { ...MOCK_STEPS[0], sourceLocation: 'docs/route/RMP.md#L10' },
    ...MOCK_STEPS.slice(1)
  ];
  const planHtml = renderPlanView(stepsWithLocation, MOCK_RECORDS, '1');
  assert.ok(planHtml.includes('<h1 id="plan-heading">工作计划</h1>'));
  assert.ok(planHtml.includes('查看计划原文'));
  assert.ok(planHtml.includes('docs/route/RMP.md#L10'), '三阶段原文位置必须可读回并正确呈现 (A03)');
}

/** 测试成员分工角色更名、状态与历史归属 (A05)。 */
function testRolesView(): void {
  const rolesHtml = renderRolesView(MOCK_ROLES, 'ROLE-001');
  assert.ok(rolesHtml.includes('<h1 id="roles-heading">成员与分工</h1>'));
  assert.ok(rolesHtml.includes('data-action="edit-role"'), '角色卡片必须包含更名操作按钮 (A05)');
  assert.ok(rolesHtml.includes('data-action="toggle-role"'), '角色卡片必须包含启停操作按钮 (A05)');
  assert.ok(rolesHtml.includes('data-rev="'), '角色操作必须附带当前修订版本号用于并发控制 (A09)');
}

/** 测试其他业务视图渲染正常。 */
function testOtherViews(): void {
  const recordsHtml = renderRecordsView(MOCK_RECORDS, 'all');
  assert.ok(recordsHtml.includes('<h1 id="records-heading">工作记录</h1>'));
  const setupHtml = renderSetupView({ project: MOCK_PROJECT, noticeType: 'conflict' });
  assert.ok(setupHtml.includes('<h1 id="setup-heading">项目文件夹</h1>'));
  const sourcesHtml = renderSourcesView(MOCK_SOURCES);
  assert.ok(sourcesHtml.includes('<h1 id="sources-heading">工具关联</h1>'));
}

/**
 * 运行五大视图渲染与 XSS 安全防御验证测试。
 */
export function runViewTests(): void {
  testSecurityAndEscaping();
  testPlanView();
  testRolesView();
  testOtherViews();
  console.log('✔ [PASS] All 5 view renderers, S03 plan & role assertions, and XSS tests passed');
}
