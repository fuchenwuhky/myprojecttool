/**
 * @file views.test.ts
 * @description 五大业务视图渲染与无噪点标题、XSS 防御测试。
 */
import assert from 'node:assert';
import { escapeHtml } from '../src/components/common.ts';
import { renderPlanView } from '../src/views/plan.ts';
import { renderRecordsView } from '../src/views/records.ts';
import { renderSetupView } from '../src/views/setup.ts';
import { renderRolesView } from '../src/views/roles.ts';
import { renderSourcesView } from '../src/views/sources.ts';
import { MOCK_PROJECT, MOCK_STEPS, MOCK_RECORDS, MOCK_ROLES, MOCK_SOURCES } from '../src/mock/dataset.ts';

/**
 * 运行五大视图渲染与 XSS 安全防御验证测试。
 */
export function runViewTests(): void {
  // 1. XSS 转义防御测试
  const dangerous = '<script>alert("xss")</script>&foo=\'bar\'';
  const safe = escapeHtml(dangerous);
  assert.ok(!safe.includes('<script>'));
  assert.ok(safe.includes('&lt;script&gt;'));
  assert.ok(safe.includes('&amp;foo='));

  // 2. 工作计划视图测试
  const planHtml = renderPlanView(MOCK_STEPS, MOCK_RECORDS);
  assert.ok(planHtml.includes('<h1 id="plan-heading">工作计划</h1>'));
  assert.ok(!planHtml.includes('<p>第一周期 · 建立项目与开始记录</p>'), '说明性副标题必须彻底移除');
  assert.ok(planHtml.includes('制作桌面安装包与本地存储'));

  // 3. 工作记录视图测试
  const recordsHtml = renderRecordsView(MOCK_RECORDS, 'all');
  assert.ok(recordsHtml.includes('<h1 id="records-heading">工作记录</h1>'));
  assert.ok(!recordsHtml.includes('<p>查看工具做了什么，以及记录属于哪一步。</p>'), '说明性副标题必须彻底移除');
  assert.ok(recordsHtml.includes('执行了一次检查'));

  // 4. 项目文件夹视图测试
  const setupHtml = renderSetupView({ project: MOCK_PROJECT, noticeType: 'conflict' });
  assert.ok(setupHtml.includes('<h1 id="setup-heading">项目文件夹</h1>'));
  assert.ok(!setupHtml.includes('<p>确认当前项目、允许读取位置和仓库登记。</p>'), '说明性副标题必须彻底移除');
  assert.ok(setupHtml.includes('内容已被更新 (409)'));

  // 5. 成员与分工视图测试
  const rolesHtml = renderRolesView(MOCK_ROLES, 'ROLE-001');
  assert.ok(rolesHtml.includes('<h1 id="roles-heading">成员与分工</h1>'));
  assert.ok(!rolesHtml.includes('<p>知道谁负责什么，调整当前人员与智能体安排。</p>'), '说明性副标题必须彻底移除');
  assert.ok(rolesHtml.includes('后端开发'));
  assert.ok(rolesHtml.includes('前端开发'));

  // 6. 工具关联视图测试
  const sourcesHtml = renderSourcesView(MOCK_SOURCES);
  assert.ok(sourcesHtml.includes('<h1 id="sources-heading">工具关联</h1>'));
  assert.ok(!sourcesHtml.includes('<p>知道工具能提供什么，确认会话属于哪项工作。</p>'), '说明性副标题必须彻底移除');
  assert.ok(sourcesHtml.includes('dsh'));
  assert.ok(sourcesHtml.includes('反重力'));

  console.log('✔ [PASS] All 5 view renderers and XSS tests passed');
}
