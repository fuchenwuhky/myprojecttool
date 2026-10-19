/**
 * @file views.test.ts
 * @description 五大业务视图渲染、无噪点标题回归保护、S03 交互标识及 XSS 防御测试。
 */
import assert from 'node:assert';
import { escapeHtml } from '../src/components/common.js';
import { renderPlanView } from '../src/views/plan.js';
import { renderRecordsView } from '../src/views/records.js';
import { renderSetupView } from '../src/views/setup.js';
import { renderRolesView } from '../src/views/roles.js';
import { renderSourcesView } from '../src/views/sources.js';
import { MOCK_PROJECT, MOCK_STEPS, MOCK_RECORDS, MOCK_ROLES, MOCK_SOURCES } from '../src/mock/dataset.js';
import { buildBindRunModalHtml } from '../../../apps/desktop/renderer/app/modals.js';

/** 测试 XSS 安全转义与纯文本防护 (A10)。 */
function testSecurityAndEscaping(): void {
  const dangerous = '<script>alert("xss")</script>&foo=\'bar\'';
  const safe = escapeHtml(dangerous);
  assert.ok(!safe.includes('<script>'));
  assert.ok(safe.includes('&lt;script&gt;'));
  assert.ok(safe.includes('&amp;foo='));
}

/** 测试工作计划三阶段展示、任务登记与原文位置 (A03/A04/A10)。 */
function testPlanView(): void {
  const stepsWithLocation = [
    { ...MOCK_STEPS[0], sourceLocation: 'docs/route/RMP.md#L10', dependsOn: 'T01 前置任务', taskType: 'feature' },
    ...MOCK_STEPS.slice(1)
  ];
  const planHtml = renderPlanView(stepsWithLocation, MOCK_RECORDS, '1');
  assert.ok(planHtml.includes('<h1 id="plan-heading">工作计划</h1>'));
  assert.ok(!planHtml.includes('<p>第一周期 · 建立项目与开始记录</p>'), '说明性副标题必须彻底移除');
  assert.ok(planHtml.includes('制作桌面安装包与本地存储'));
  assert.ok(planHtml.includes('查看计划原文'));
  assert.ok(planHtml.includes('登记任务'));
  assert.ok(planHtml.includes('提交修订'));
  assert.ok(planHtml.includes('docs/route/RMP.md#L10'), '三阶段原文位置必须可读回并正确呈现 (A03)');
  assert.ok(planHtml.includes('T01 前置任务'), '任务前置依赖必须正确呈现 (A03)');
}

/** 测试成员分工角色更名、状态与历史归属 (A05)。 */
function testRolesView(): void {
  const rolesHtml = renderRolesView(MOCK_ROLES, 'ROLE-001');
  assert.ok(rolesHtml.includes('<h1 id="roles-heading">成员与分工</h1>'));
  assert.ok(!rolesHtml.includes('<p>知道谁负责什么，调整当前人员与智能体安排。</p>'), '说明性副标题必须彻底移除');
  assert.ok(rolesHtml.includes('后端开发'));
  assert.ok(rolesHtml.includes('前端开发'));
  assert.ok(rolesHtml.includes('data-action="open-add-role"'), '角色列表必须包含新增角色按钮 (A05)');
  assert.ok(rolesHtml.includes('data-action="edit-role"'), '角色卡片必须包含更名操作按钮 (A05)');
  assert.ok(rolesHtml.includes('data-action="toggle-role"'), '角色卡片必须包含启停操作按钮 (A05)');
  assert.ok(rolesHtml.includes('data-action="assign-role"'), '角色卡片必须包含任职调整操作按钮 (A05)');
  assert.ok(rolesHtml.includes('data-rev="'), '角色操作必须附带当前修订版本号用于并发控制 (A09)');
}

/** 测试工作记录视图渲染及副标题移除回归。 */
function testRecordsView(): void {
  const recordsHtml = renderRecordsView(MOCK_RECORDS, 'all');
  assert.ok(recordsHtml.includes('<h1 id="records-heading">工作记录</h1>'));
  assert.ok(!recordsHtml.includes('<p>查看工具做了什么，以及记录属于哪一步。</p>'), '说明性副标题必须彻底移除');
  assert.ok(recordsHtml.includes('执行了一次检查'));
  assert.ok(recordsHtml.includes('data-action="query-operation-result"'), '记录页必须包含操作结果查询入口 (动作5)');
  assert.ok(recordsHtml.includes('发生: 未提供'), '发生时间缺失必须显示未提供，不用取得时间填充 (A06/动作3)');
  assert.ok(recordsHtml.includes('发生: 14:32:00'), '发生时间存在时如实展示 (A06/动作3)');
  assert.ok(recordsHtml.includes('工具记录，阶段由人工关联'), '人工指定阶段必须明确标记“工具记录，阶段由人工关联” (A06/动作2)');
  assert.ok(recordsHtml.includes('data-action="open-record-detail"'), '单条记录必须支持打开详情抽屉 (A06/动作3)');
  assert.ok(recordsHtml.includes('默认每页 50 条'), '分页默认每页 50 条 (A06/动作3)');
}

/** 测试项目设置视图渲染、409 状态及副标题移除回归。 */
function testSetupView(): void {
  const setupHtml = renderSetupView({ project: MOCK_PROJECT, noticeType: 'conflict' });
  assert.ok(setupHtml.includes('<h1 id="setup-heading">项目文件夹</h1>'));
  assert.ok(!setupHtml.includes('<p>确认当前项目、允许读取位置和仓库登记。</p>'), '说明性副标题必须彻底移除');
  assert.ok(setupHtml.includes('内容已被更新 (409)'));
  assert.ok(setupHtml.includes('data-action="query-operation-result"'), '设置页必须包含操作结果查询入口 (动作5)');
}

/** 测试工具关联视图渲染及副标题移除回归。 */
function testSourcesView(): void {
  const sourcesHtml = renderSourcesView(MOCK_SOURCES);
  assert.ok(sourcesHtml.includes('<h1 id="sources-heading">工具关联</h1>'));
  assert.ok(!sourcesHtml.includes('<p>知道工具能提供什么，确认会话属于哪项工作。</p>'), '说明性副标题必须彻底移除');
  assert.ok(sourcesHtml.includes('dsh'));
  assert.ok(sourcesHtml.includes('反重力'));
  assert.ok(sourcesHtml.includes('0.2.5'), '工具版本必须呈现 (动作1)');
  assert.ok(sourcesHtml.includes('DEC-20261017-004'), '验证依据必须呈现 (动作1)');
  assert.ok(sourcesHtml.includes('D:/myprojecttool-worktrees/C01-BE'), '允许观察范围必须呈现 (动作1)');
  assert.ok(sourcesHtml.includes('已验证可用'), '能力矩阵必须包含已验证可用 (动作1)');
  assert.ok(sourcesHtml.includes('待验证'), '反重力未验证时如实显示待验证 (动作1)');
  assert.ok(sourcesHtml.includes('不支持'), '能力矩阵必须包含不支持 (动作1)');
  assert.ok(sourcesHtml.includes('data-action="toggle-source"'), '卡片必须包含启停切换按钮 (动作1)');
  assert.ok(sourcesHtml.includes('工具记录，阶段由人工关联'), '表单中必须明确标注工具记录由人工关联 (动作2)');
}

/** 测试运行绑定弹窗空来源安全阻断与提交错误反馈 (S05/RWK-20261019-009)。 */
function testBindRunModalSafety(): void {
  const emptyState: any = {
    sources: [],
    project: MOCK_PROJECT,
    planRevision: null,
    assignments: [],
    bindError: null
  };
  const emptyModalHtml = buildBindRunModalHtml(emptyState);
  assert.ok(emptyModalHtml.includes('暂无可用来源（请先在来源页配置或启用）'), '空来源状态下必须渲染选项空值文案');
  assert.ok(emptyModalHtml.includes('class="notice danger"'), '空来源状态下必须包含 notice danger 警告块');
  assert.ok(emptyModalHtml.includes('无法绑定'), '警告块必须包含无法绑定说明');
  assert.ok(emptyModalHtml.includes('请先前往【工具来源】页面配置并启用来源后再执行绑定'), '警告块必须指引前往【工具来源】页面');
  assert.ok(emptyModalHtml.includes('disabled'), '无有效来源时确认绑定按钮必须包含 disabled 属性');

  const blockedState: any = {
    ...emptyState,
    bindError: '请先选择有效的已启用工具来源（无可用来源时禁止绑定）'
  };
  const blockedModalHtml = buildBindRunModalHtml(blockedState);
  assert.ok(blockedModalHtml.includes('class="error-banner"'), '提交阻断时必须渲染 error-banner 错误横幅');
  assert.ok(blockedModalHtml.includes('请先选择有效的已启用工具来源（无可用来源时禁止绑定）'), '错误横幅必须包含空来源阻断错误提示');
}

/**
 * 运行五大视图渲染与 XSS 安全防御验证测试。
 */
export function runViewTests(): void {
  testSecurityAndEscaping();
  testPlanView();
  testRolesView();
  testRecordsView();
  testSetupView();
  testSourcesView();
  testBindRunModalSafety();
  console.log('✔ [PASS] All 5 view renderers, S03 & S04 plan, role, source & record assertions, and S05 safety tests passed');
}
