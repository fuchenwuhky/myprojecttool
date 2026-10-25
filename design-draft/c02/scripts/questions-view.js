/**
 * C02 前端页面草案 - 消息与业务问答视图控制器 (questions-view.js)
 * 遵循 DEC-20261024-004、STA-20261024-008 与 STA-20261024-011 标准规范。
 */

/** 集中业务问答与消息提醒数据（按项目隔离）。 */
const PROJECT_QUESTIONS = {
  'proj-alpha': [
    {
      id: 'Q-20261024-002',
      kind: '业务问题',
      status: 'pending_answer',
      statusLabel: '▶ 待我答复',
      role: 'backend',
      roleName: '后端施工 · dsh',
      nodeId: 'C01-BE-LINK-002',
      title: '隔离样本目录含旧 .c01/project.json 是否允许执行迁移预演？',
      what: '隔离样本目录检测到旧版 .c01/project.json 使用 id 字段而非 projectId，需确认是否在隔离库执行显式迁移预演。',
      whyUser: '涉及旧项目目录格式兼容边界；未经用户确认不得静默改写旧格式文件。',
      impact: '仅阻塞旧格式迁移预演子项；其余合同与只读扫描任务照常推进，不制造全局停工。',
      suggestion: '建议选择“附条件批准”：仅准在隔离测试目录备份后预演，不触碰真实目录。'
    },
    {
      id: 'NTF-20261024-018',
      kind: '阶段提醒',
      status: 'unread',
      statusLabel: '● 未读提醒',
      role: 'frontend',
      roleName: '前端施工 · 反重力',
      nodeId: 'C02-UI-001',
      title: 'C02 完整页面结构预览已生成，待您审阅页面结构并提调整意见',
      what: '已将首页置顶区、文档预览编辑、消息与业务问答并入原 P01～P10 完整入口，原 P03 节点图完整保留。',
      whyUser: '按 DEC-20261024-004 先行提供完整结构预览，由您查看导航、区域与跳转关系后决定如何调整。',
      impact: '收到您的结构调整意见前，不进入 U3 或真实产品接线。',
      suggestion: '可从左侧导航切换各页面审阅整体结构与细节。'
    },
    {
      id: 'Q-20261022-001',
      kind: '业务问题',
      status: 'answered',
      statusLabel: '✓ 已答复',
      role: 'planner',
      roleName: '计划方 · Codex',
      nodeId: 'C02-PLN-001',
      title: '工作台看板指示是否并入 C02 需求并归后端实现？',
      what: '确认 2026-10-21 关于工作台与页面生产级精修指示的归属范围。',
      whyUser: '涉及 C01 收口与 C02 需求边界划分。',
      impact: '确认后纳入 C02 后端计划，不阻塞 C01 复跑。',
      suggestion: '并入 C02 需求，实现归 backend/C02。'
    },
    {
      id: 'Q-20261019-001',
      kind: '业务问题',
      status: 'answered',
      statusLabel: '✓ 已答复',
      role: 'backend',
      roleName: '后端施工 · dsh',
      nodeId: 'C01-BE-LINK-002',
      title: '历史 32 条 occurred_at 为空的旧采集记录是否回溯补写？',
      what: '0.2.5 旧插件产生的 32 条历史记录缺少 occurred_at 字段。',
      whyUser: '涉及真实历史库只读不可篡改原则。',
      impact: '不回溯修改历史行，仅在新版本修复采集并如实披露。',
      suggestion: '按 DEC-20261019-004 披露保留原样，不回溯改写。'
    }
  ],
  'proj-beta': [
    {
      id: 'Q-ECOMM-001',
      kind: '业务问题',
      status: 'answered',
      statusLabel: '✓ 已答复',
      role: 'frontend',
      roleName: '前端开发 · Bob',
      nodeId: 'ECOMM-002',
      title: '离线购物车优惠券叠加顺序是否按满减优先结算？',
      what: '结算组件存在满减券与折扣券同时勾选场景，需确认默认计算顺序。',
      whyUser: '影响订单应付金额展示规则。',
      impact: '仅影响结算抽屉折算预览行。',
      suggestion: '建议先计算满减再计算折扣，并在明细行注明。'
    }
  ],
  'proj-chinese-space': []
};
if (typeof VISION_QUESTIONS !== 'undefined') PROJECT_QUESTIONS['proj-vision'] = VISION_QUESTIONS;

/** 业务问答推进流转阶段定义。 */
const QUESTION_STAGES = [
  { id: 1, label: '1. 已请求', desc: '施工角色发起业务问题，绑定当前项目、工序节点与任职编号。' },
  { id: 2, label: '2. 待转交', desc: '回传通路未就绪时不报已送达，由人工按交接或决定文档转交。' },
  { id: 3, label: '3. 已送达', desc: '问题进入本面板列表；面板已显示不等于用户已读。' },
  { id: 4, label: '4. 待答复', desc: '等待用户确认决定；未答复前仅阻塞相关子项，不制造全局停工。' },
  { id: 5, label: '5. 已答复', desc: '已记录决定类型与适用范围，版本变更后旧答复不跨版本串用。' },
  { id: 6, label: '6. 已回传', desc: '答复已整理为可转交摘要并回传，等待接收方确认收到，不报已自动送达。' },
  { id: 7, label: '7. 已收到', desc: '施工角色已确认收到决定，收到不等于外部已执行完成。' },
  { id: 8, label: '8. 已声明', desc: '施工方已提交执行结果与证据引用，执行声明不等于独立验收通过。' }
];

/** 获取指定工程标识下的问答条目列表。 */
function getProjectQuestions(projId) {
  return PROJECT_QUESTIONS[projId] || [];
}
window.getProjectQuestions = getProjectQuestions;

/** 同步左侧导航栏的消息与待答复问题数量角标。 */
function syncQuestionBadge() {
  const badge = document.getElementById('sidebar-question-count');
  if (!badge) return;
  const list = getProjectQuestions(AppState.currentProjectId);
  let pendingCount = 0;
  for (const q of list) {
    if (q.status === 'pending_answer' || q.status === 'unread') pendingCount += 1;
  }
  badge.textContent = String(pendingCount);
  badge.style.display = pendingCount > 0 ? 'inline-block' : 'none';
}
window.syncQuestionBadge = syncQuestionBadge;

/** 渲染消息与业务问答在无数据时的空态占位卡片。 */
function renderQuestionsEmptyCard(projName) {
  return `<div style="display:flex; flex-direction:column; gap:16px;">
    <div class="page-title-row"><div><h1 class="page-title">消息与业务问答</h1></div></div>
    <div class="empty-state-card">
      <h2>当前没有待处理的问题</h2>
      <p>当前项目（${escapeHtml(projName)}）没有待处理的业务问题或消息提醒。</p>
      <div style="display:flex; justify-content:center;">
        <button type="button" class="btn-secondary" onclick="navigateTo('workbench')">返回工作台</button>
      </div>
    </div>
  </div>`;
}

/** 渲染单条问答列表项卡片 HTML。 */
function renderSingleQuestionListItem(item, selectedId) {
  const isSelected = item.id === selectedId;
  const badgeClass = item.status === 'answered' ? 'badge-status-past' : 'badge-status-present';
  return `<div class="plan-list-item ${isSelected ? 'selected' : ''}" onclick="selectQuestionItem('${item.id}')">
    <div style="display:flex; justify-content:space-between; align-items:center;">
      <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${escapeHtml(item.id)}</span>
      <span class="badge ${badgeClass}">${escapeHtml(item.statusLabel)}</span>
    </div>
    <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-top:4px;">${escapeHtml(item.title)}</div>
    <div style="font-size:11px; color:var(--text-muted); margin-top:6px; display:flex; justify-content:space-between;">
      <span>${escapeHtml(item.roleName)}</span>
      <span>节点: ${escapeHtml(item.nodeId)}</span>
    </div>
  </div>`;
}

/** 借助折叠分片或原生映射渲染列表项。 */
function sliceQuestionItems(items, key, renderItem) {
  if (window.sliceListWithMore) return window.sliceListWithMore(items, key, renderItem);
  const res = [];
  for (const it of items) res.push(renderItem(it));
  return res.join('');
}

/** 渲染问答视图左侧待处理与已答复列表栏（支持时间范围下拉且不按时间折叠）。 */
function renderQuestionSidebar(params) {
  const { matched, pendingItems, answeredItems, selectedId } = params;
  const renderItem = /** 渲染单项卡片回调 */ item => renderSingleQuestionListItem(item, selectedId);
  const pendingSliced = sliceQuestionItems(pendingItems, 'q-pending', renderItem);

  const scopedAnswered = window.filterAnsweredQuestionsByScope
    ? window.filterAnsweredQuestionsByScope(answeredItems)
    : answeredItems;
  const answeredSliced = sliceQuestionItems(scopedAnswered, 'q-answered', renderItem);

  const curScope = AppState.questionsAnsweredScope || 'today';
  const qScopes = [
    { val: 'today', label: '今天' }, { val: 'week', label: '本周' }, { val: 'month', label: '本月' }
  ];
  const optsHtml = [];
  for (const o of qScopes) {
    const sel = curScope === o.val ? 'selected' : '';
    optsHtml.push(`<option value="${o.val}" ${sel}>${o.label}</option>`);
  }
  const scopeSelectHtml = `<div style="display:flex; align-items:center; gap:6px; margin:6px 0 8px 0;">
    <label style="font-size:12px; color:var(--text-muted); white-space:nowrap;">已答复:</label>
    <select id="questions-answered-scope" onchange="handleQuestionsAnsweredScopeChange(this.value)" style="flex:1;">${optsHtml.join('')}</select>
  </div>`;

  return `<div class="plans-sidebar">
    <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">待处理 (${pendingItems.length})</div>
    <input type="search" id="questions-search-input" aria-label="搜索问题" placeholder="搜索问题或编号..." value="${escapeHtml(AppState.questionSearch || '')}" oninput="handleQuestionSearchInput(this.value)" style="width:100%; margin-bottom:4px;">
    ${scopeSelectHtml}
    ${matched.length === 0 ? '<div class="secondary-text" style="padding:12px 4px;">暂无匹配的消息或业务问题</div>' : ''}
    ${pendingItems.length > 0 ? pendingSliced : (matched.length > 0 ? '<div class="secondary-text" style="padding:6px 4px;">当前无待处理项</div>' : '')}
    <div style="font-weight:600; font-size:13px; color:var(--text-main); margin:12px 0 4px 0;">已答复 (${scopedAnswered.length})</div>
    ${scopedAnswered.length > 0 ? answeredSliced : '<div class="secondary-text" style="padding:6px 4px; font-size:12px;">当前范围内暂无已答复条目</div>'}
  </div>`;
}

/** 渲染问答流转进展阶段条。 */
function renderQuestionTrajectoryBar(activeStageId) {
  const chips = [];
  for (const st of QUESTION_STAGES) {
    const act = st.id === activeStageId ? 'active' : '';
    chips.push(`<button type="button" class="sp-stage-chip ${act}" style="white-space:nowrap; padding:4px 2px; font-size:11px; text-align:center;" onclick="setQuestionStage(${st.id})">${escapeHtml(st.label)}</button>`);
  }
  return `<div class="sp-trajectory-bar" style="display:grid; grid-template-columns:repeat(8, minmax(0, 1fr)); gap:4px; margin:2px 0;">${chips.join('')}</div>`;
}

/** 获取指定项目的可用决定类型选项。 */
function getProjectDecisionOptions(projectId) {
  if (projectId === 'proj-alpha') {
    return ['批准', '附条件批准（限定隔离目录与 R0 期限）', '拒绝并要求调整'];
  }
  return ['批准', '拒绝并要求调整'];
}

/** 获取当前问题的草稿或已保存文本。 */
function getQuestionReplyValue(qId, item) {
  if (item && item.status === 'answered') {
    return item.replyBody || (AppState.questionReplies && AppState.questionReplies[qId]?.reply) || '';
  }
  if (AppState.questionDrafts && AppState.questionDrafts[qId]) {
    return AppState.questionDrafts[qId].draft || '';
  }
  return '';
}

/** 获取当前问题选中的决定类型。 */
function getQuestionDecisionValue(qId, item, options) {
  if (item && item.status === 'answered') {
    return item.decision || (AppState.questionReplies && AppState.questionReplies[qId]?.decision) || options[0];
  }
  if (AppState.questionDrafts && AppState.questionDrafts[qId]?.decision) {
    return AppState.questionDrafts[qId].decision;
  }
  return options[0];
}

/** 更新指定问题的正文草稿（按问题与项目相互隔离）。 */
function updateQuestionDraft(qId, text) {
  if (!AppState.questionDrafts) AppState.questionDrafts = {};
  if (!AppState.questionDrafts[qId]) AppState.questionDrafts[qId] = {};
  AppState.questionDrafts[qId].draft = text;
}
window.updateQuestionDraft = updateQuestionDraft;

/** 更新指定问题的决定类型（按问题与项目相互隔离）。 */
function updateQuestionDecision(qId, val) {
  if (!AppState.questionDrafts) AppState.questionDrafts = {};
  if (!AppState.questionDrafts[qId]) AppState.questionDrafts[qId] = {};
  AppState.questionDrafts[qId].decision = val;
}
window.updateQuestionDecision = updateQuestionDecision;

/** 渲染答复输入框与决定类型控件。 */
function renderQuestionReplyCard(selected, locked) {
  const options = getProjectDecisionOptions(AppState.currentProjectId);
  const currentReply = getQuestionReplyValue(selected.id, selected);
  const currentDecision = getQuestionDecisionValue(selected.id, selected, options);
  const isAnswered = selected.status === 'answered';
  const optList = [];
  for (const o of options) {
    const sel = o === currentDecision ? 'selected' : '';
    optList.push(`<option value="${escapeHtml(o)}" ${sel}>${escapeHtml(o)}</option>`);
  }
  const btnLabel = isAnswered ? '已保存答复' : '保存答复';

  return `<div class="detail-section-card" style="margin-bottom:14px;">
    <div class="detail-section-title"><span>答复</span></div>
    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
      <label style="font-size:13px; color:var(--text-muted);">决定类型:</label>
      <select onchange="updateQuestionDecision('${selected.id}', this.value)" ${locked || isAnswered ? 'disabled' : ''}>
        ${optList.join('')}
      </select>
    </div>
    <textarea id="question-reply-input" rows="3" style="width:100%;" oninput="updateQuestionDraft('${selected.id}', this.value)" ${locked || isAnswered ? 'disabled' : ''}>${escapeHtml(currentReply)}</textarea>
    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
      <span class="secondary-text">回传通路未就绪时不报已送达，收到不等于外部已执行完成。</span>
      <button type="button" class="btn-primary" onclick="submitQuestionAnswer('${selected.id}')" ${locked || isAnswered ? 'disabled' : ''}>${btnLabel}</button>
    </div>
  </div>`;
}

/** 渲染问答详情阅读与答复输入右侧主面板。 */
function renderQuestionDetailPane(selected, activeStage) {
  const locked = AppState.scenario === 'no_permission' ? 'disabled' : '';
  const trajectoryHtml = renderQuestionTrajectoryBar(activeStage.id);
  const replyCardHtml = renderQuestionReplyCard(selected, locked);

  return `<div class="plans-reader-pane">
    <div style="border-bottom:1px solid var(--border-light); padding-bottom:12px; margin-bottom:14px;">
      <h2 style="font-size:18px; font-weight:600; color:var(--text-main); margin:0;">${escapeHtml(selected.title)}</h2>
      <div class="secondary-text question-meta-line" style="margin-top:4px; font-size:12px;">${escapeHtml(selected.roleName)} · 节点 ${escapeHtml(selected.nodeId)}</div>
    </div>
    <details class="question-bg-details" ${AppState.questionBgOpen ? 'open' : ''} ontoggle="AppState.questionBgOpen = this.open" style="border:1px solid var(--border-light); border-radius:var(--radius-md); padding:10px 14px; margin-bottom:14px; background:var(--bg-card-subtle);">
      <summary style="font-weight:600; font-size:13px; color:var(--text-main); cursor:pointer;">背景</summary>
      <div class="question-bg-lines" style="margin-top:8px; display:flex; flex-direction:column; gap:6px; font-size:13px; color:var(--text-body); line-height:1.6;">
        <div><span class="secondary-text">是什么：</span>${escapeHtml(selected.what)}</div>
        <div><span class="secondary-text">为什么必须由你决定：</span>${escapeHtml(selected.whyUser)}</div>
        <div><span class="secondary-text">不决定的影响：</span>${escapeHtml(selected.impact)}</div>
        <div><span class="secondary-text">建议方案：</span>${escapeHtml(selected.suggestion)}</div>
      </div>
    </details>
    ${replyCardHtml}
    <div class="detail-section-card">
      <div class="detail-section-title"><span>进展</span></div>
      ${trajectoryHtml}
      <p class="secondary-text" style="margin:0;">${escapeHtml(activeStage.desc)}</p>
    </div>
  </div>`;
}

/** 过滤匹配关键字的问答条目。 */
function filterQuestionsByQuery(list, q) {
  if (!q) return list;
  const result = [];
  for (const item of list) {
    if (item.title.toLowerCase().includes(q)) { result.push(item); continue; }
    if (item.id.toLowerCase().includes(q)) { result.push(item); continue; }
    if (item.what.toLowerCase().includes(q)) { result.push(item); continue; }
    if (item.roleName.toLowerCase().includes(q)) result.push(item);
  }
  return result;
}

/** 计算选定问答条目当前的推进流转阶段对象。 */
function findActiveQuestionStage(selected) {
  const defaultStageId = selected.status === 'answered' ? 6 : 4;
  const stageId = AppState.questionStageExplicitFor === selected.id ? (AppState.questionActiveStage || defaultStageId) : defaultStageId;
  for (const s of QUESTION_STAGES) if (s.id === stageId) return s;
  return QUESTION_STAGES[3];
}

/** 将匹配条目拆分为待处理与已答复两组。 */
function partitionQuestions(matched) {
  const pending = [];
  const answered = [];
  for (const item of matched) {
    if (item.status === 'answered') answered.push(item);
    else pending.push(item);
  }
  return { pending, answered };
}

/** 渲染消息与业务问答页面主视图。 */
function renderQuestionsView() {
  const proj = getProject();
  const list = getProjectQuestions(proj.id);
  if (AppState.scenario === 'empty' || list.length === 0) {
    return renderQuestionsEmptyCard(proj.name);
  }
  const q = (AppState.questionSearch || '').toLowerCase().trim();
  const matched = filterQuestionsByQuery(list, q);
  const { pending, answered } = partitionQuestions(matched);
  let selected = matched[0] || list[0];
  for (const item of matched) if (item.id === AppState.selectedQuestionId) { selected = item; break; }

  const activeStage = findActiveQuestionStage(selected);
  const showAnswered = Boolean(q && answered.length > 0) || Boolean(AppState.collapseState?.questionsAnswered);
  const sidebarHtml = renderQuestionSidebar({ matched, pendingItems: pending, answeredItems: answered, selectedId: selected.id, showAnswered });
  const detailHtml = renderQuestionDetailPane(selected, activeStage);

  return `<div style="display:flex; flex-direction:column; gap:16px;">
    <div class="page-title-row"><div><h1 class="page-title">消息与业务问答</h1></div></div>
    <div class="plans-layout">${sidebarHtml}${detailHtml}</div>
  </div>`;
}
window.renderQuestionsView = renderQuestionsView;

/** 选中特定问答条目并初始化其展示进展阶段。 */
function selectQuestionItem(qId) {
  AppState.selectedQuestionId = qId;
  AppState.questionBgOpen = false;
  const list = getProjectQuestions(AppState.currentProjectId);
  let item = null;
  for (const q of list) if (q.id === qId) { item = q; break; }
  AppState.questionActiveStage = item && item.status === 'answered' ? 6 : 4;
  AppState.questionStageExplicitFor = qId;
  renderCurrentView();
}
window.selectQuestionItem = selectQuestionItem;

/** 手动切换当前问答条目的进展阶段指示并即时重绘。 */
function setQuestionStage(stageId) {
  AppState.questionActiveStage = stageId;
  AppState.questionStageExplicitFor = AppState.selectedQuestionId;
  renderCurrentView();
}
window.setQuestionStage = setQuestionStage;

/** 提交业务问题答复并记录决定类型与正文。 */
function submitQuestionAnswer(qId) {
  const list = getProjectQuestions(AppState.currentProjectId);
  let item = null;
  for (const q of list) if (q.id === qId) { item = q; break; }
  if (!item) return;
  const options = getProjectDecisionOptions(AppState.currentProjectId);
  const draftObj = (AppState.questionDrafts && AppState.questionDrafts[qId]) || {};
  const currentDecision = draftObj.decision || options[0];
  const currentBody = draftObj.draft || '';
  item.decision = currentDecision;
  item.replyBody = currentBody;
  item.status = 'answered';
  item.statusLabel = '✓ 已答复';
  if (!AppState.questionReplies) AppState.questionReplies = {};
  AppState.questionReplies[qId] = { decision: currentDecision, reply: currentBody };
  if (AppState.questionDrafts) delete AppState.questionDrafts[qId];
  AppState.selectedQuestionId = qId;
  AppState.questionActiveStage = 6;
  AppState.questionStageExplicitFor = qId;
  syncQuestionBadge();
  renderCurrentView();
}
window.submitQuestionAnswer = submitQuestionAnswer;
window.submitQuestionAnswerDemo = submitQuestionAnswer;

const origRenderCurrentView = window.renderCurrentView;

/** 包装全局渲染入口支持定向处理 questions 页面重绘。 */
function renderCurrentViewQuestionsWrapper() {
  if (AppState.currentPage !== 'questions' || AppState.scenario === 'loading') {
    origRenderCurrentView();
    return;
  }
  const container = document.getElementById('viewport-container');
  if (!container) return;
  container.innerHTML = renderQuestionsView();
  bindViewEvents();
  updateTopBar();
}
window.renderCurrentView = renderCurrentViewQuestionsWrapper;
