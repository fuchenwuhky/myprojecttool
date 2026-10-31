/**
 * C02 生产渲染层 - 消息与业务问答视图控制器
 * 列表读真实 question.list，答复正文读 question.read；答复写入在主进程答复窗口完成，
 * 本页只做导航与状态展示，不代答、不补示例问题、不持有写权限。
 */

/** 问答八段流转阶段的界面说明。 */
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

/** 服务状态到流转阶段的对应关系；已过期与已撤回不在八段之内。 */
const QUESTION_STAGE_BY_STATUS = {
  open: 4, answered: 5, received: 6, acknowledged: 7,
  'in-progress': 8, 'result-succeeded': 8, 'result-failed': 8, 'result-unknown': 8
};

/** 获取指定工程标识下的真实问答条目列表。 */
function getProjectQuestions(projId) {
  const row = LiveRows.rowOf(projId);
  return row ? (row.questions || []) : [];
}
window.getProjectQuestions = getProjectQuestions;

/** 同步左侧导航栏的消息与待答复问题数量角标（以服务端待答复计数为准）。 */
function syncQuestionBadge() {
  const badge = document.getElementById('sidebar-question-count');
  if (!badge) return;
  const row = LiveRows.rowOf(AppState.currentProjectId);
  const pendingCount = row ? (row.openQuestionCount || 0) : 0;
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

/** 渲染问答列表读取失败卡片；不把读取失败当成没有问题。 */
function renderQuestionsErrorCard(reason) {
  return `<div style="display:flex; flex-direction:column; gap:16px;">
    <div class="page-title-row"><div><h1 class="page-title">消息与业务问答</h1></div></div>
    <div class="empty-state-card">
      <h2>没能读到问答列表</h2>
      <p>本地服务没有返回问答列表：${escapeHtml(reason)}。这里不显示示例问题。</p>
      <div style="display:flex; justify-content:center;">
        <button type="button" class="btn-secondary" onclick="reloadQuestionsSlice()">重新读取</button>
      </div>
    </div>
  </div>`;
}

/** 渲染单条问答列表项卡片；编号放进数据集，不拼进内联脚本。 */
function renderSingleQuestionListItem(item, selectedId) {
  const isSelected = item.id === selectedId;
  const badgeClass = item.status === 'pending' ? 'badge-status-present' : 'badge-status-past';
  return `<div class="plan-list-item ${isSelected ? 'selected' : ''}" data-question-action="select" data-question-id="${escapeHtml(item.id)}">
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
      <span title="${escapeHtml(item.id)}" style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted); min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.id)}</span>
      <span class="badge ${badgeClass}" style="flex-shrink:0; white-space:nowrap;">${escapeHtml(item.statusLabel)}</span>
    </div>
    <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-top:4px;">${escapeHtml(item.title)}</div>
    <div style="font-size:11px; color:var(--text-muted); margin-top:6px; display:flex; justify-content:space-between; gap:8px;">
      <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.roleName)}</span>
      <span style="flex-shrink:0; white-space:nowrap;">节点: ${escapeHtml(item.nodeId || '未登记')}</span>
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

  const pendingEmpty = matched.length > 0
    ? '<div class="secondary-text" style="padding:6px 4px;">当前无待处理项</div>'
    : '';
  return `<div class="plans-sidebar">
    <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">待处理 (${pendingItems.length})</div>
    <input type="search" id="questions-search-input" aria-label="搜索问题" placeholder="搜索问题或编号..." value="${escapeHtml(AppState.questionSearch || '')}" oninput="handleQuestionSearchInput(this.value)" style="width:100%; margin-bottom:4px;">
    ${scopeSelectHtml}
    ${matched.length === 0 ? '<div class="secondary-text" style="padding:12px 4px;">暂无匹配的消息或业务问题</div>' : ''}
    ${pendingItems.length > 0 ? pendingSliced : pendingEmpty}
    <div style="font-weight:600; font-size:13px; color:var(--text-main); margin:12px 0 4px 0;">已答复 (${scopedAnswered.length})</div>
    ${scopedAnswered.length > 0 ? answeredSliced : '<div class="secondary-text" style="padding:6px 4px; font-size:12px;">当前范围内暂无已答复条目</div>'}
  </div>`;
}

/** 按服务状态点亮对应流转阶段；不在八段内的状态返回 null。 */
function findQuestionStage(item) {
  const stageId = QUESTION_STAGE_BY_STATUS[item.serviceStatus];
  for (const s of QUESTION_STAGES) if (s.id === stageId) return s;
  return null;
}

/** 渲染问答流转进展阶段条；阶段只由服务状态点亮，不提供手工切换。 */
function renderQuestionTrajectoryBar(activeStageId) {
  const chips = [];
  for (const st of QUESTION_STAGES) {
    const act = st.id === activeStageId ? 'active' : '';
    chips.push(`<button type="button" class="sp-stage-chip ${act}" disabled style="white-space:nowrap; padding:4px 2px; font-size:11px; text-align:center;">${escapeHtml(st.label)}</button>`);
  }
  return `<div class="sp-trajectory-bar" style="display:grid; grid-template-columns:repeat(8, minmax(0, 1fr)); gap:4px; margin:2px 0;">${chips.join('')}</div>`;
}

/** 读取所选问答详情状态：ready / loading / failed / none（待答复，无答复可读）。 */
function questionDetailState(item) {
  const row = LiveRows.rowOf(AppState.currentProjectId);
  if (!row || !item) return 'failed';
  if (item.status === 'pending') return 'none';
  if (!row.questionDetails) row.questionDetails = {};
  const cached = row.questionDetails[item.id];
  if (cached === null) return 'failed';
  if (cached) return 'ready';
  if (!AppState.questionPending) AppState.questionPending = {};
  const key = `${row.id}|${item.id}`;
  if (AppState.questionPending[key]) return 'loading';
  AppState.questionPending[key] = true;
  void LiveRows.questionDetail(item.id).then(/** 读取完成后按真实结果重绘本页 */ () => {
    delete AppState.questionPending[key];
    renderCurrentView();
  });
  return 'loading';
}

/** 清掉指定问答的失败缓存并重绘，重新走一次真实读取。 */
function retryQuestionDetail(questionId) {
  const row = LiveRows.rowOf(AppState.currentProjectId);
  if (row && row.questionDetails) delete row.questionDetails[questionId];
  renderCurrentView();
}

/** 重新读取问答列表；失败原因清空后再走一次真实请求。 */
function reloadQuestionsSlice() {
  if (window.__c02SliceErrors) delete window.__c02SliceErrors.questions;
  void LiveRows.refreshQuestions().then(/** 重新读取后按真实结果重绘 */ () => renderCurrentView());
}
window.reloadQuestionsSlice = reloadQuestionsSlice;

/** 答复入口是否接通：有打开通道才给可点按钮，没有就如实说未接通。 */
function answerEntryState() {
  const bridge = window.myprojecttool;
  if (!bridge || typeof bridge.openAnswerSurface !== 'function') {
    return { ready: false, label: '答复未接通', note: '本页没有打开主进程答复窗口的通道。' };
  }
  return { ready: true, label: '在主进程窗口答复', note: '' };
}

/** 简化报错说明，直白呈现原因。 */
function friendlyAnswerError(raw) {
  if (!raw) return '操作失败';
  const s = String(raw);
  if (s.includes('PERMISSION_DENIED') || s.includes('权限')) return '无答复权限：当前环境未授权提交答复。';
  if (s.includes('SERVICE_UNAVAILABLE') || s.includes('服务未启动')) return '服务未就绪，请稍后再试。';
  if (s.includes('NOT_FOUND')) return '未找到对应的问题记录。';
  return s.replace(/（请求\s*[^）]+）/g, '').replace(/\(请求\s*[^)]+\)/g, '').trim();
}

/** 打开主进程答复窗口；只带项目编号与问题编号，结果如实写回本页。 */
async function openAnswerInMainWindow(questionId) {
  const box = document.getElementById('question-answer-entry-result');
  const entry = answerEntryState();
  if (!box) return;
  if (!entry.ready) {
    box.textContent = `答复未接通：${entry.note}`;
    return;
  }
  box.textContent = '正在打开主进程答复窗口…';
  const result = await window.myprojecttool.openAnswerSurface({ projectId: AppState.currentProjectId, questionId });
  box.textContent = result && result.opened === true
    ? '已在主进程答复窗口打开这条问题'
    : `未能打开答复窗口：${friendlyAnswerError(result && result.reason)}`;
}
window.openAnswerInMainWindow = openAnswerInMainWindow;

let answerSavedBound = false;

/** 订阅主进程答复保存事件：只按问题编号重读问答切片，不代填答复正文。 */
function subscribeAnswerSaved() {
  const bridge = window.myprojecttool;
  if (answerSavedBound || !bridge || typeof bridge.onAnswerSaved !== 'function') return;
  answerSavedBound = true;
  bridge.onAnswerSaved(/** 收到保存事件后重读列表并按真实结果重绘。 */ (payload) => {
    if (!payload || !payload.questionId) return;
    void LiveRows.refreshQuestions().then(/** 重读完成后再绘一页。 */ () => window.renderCurrentView());
  });
}

/** 答复信息行：只列服务真正返回的适用范围、依据、答复人与答复时间，缺项不补。 */
function decisionMetaHtml(selected) {
  const rows = [];
  if (selected.decisionScope) rows.push(['适用范围', selected.decisionScope]);
  if (selected.decisionBasis) rows.push(['依据', selected.decisionBasis]);
  if (selected.decidedBy) rows.push(['答复人', selected.decidedBy]);
  if (selected.decidedAt) rows.push(['答复时间', shortDate(selected.decidedAt)]);
  if (rows.length === 0) return '';
  const lines = rows.map(/** 每条答复信息一行。 */ ([label, value]) =>
    `<div><span class="secondary-text">${escapeHtml(label)}：</span>${escapeHtml(value)}</div>`).join('');
  return `<div style="display:flex; flex-direction:column; gap:4px; font-size:13px; color:var(--text-body); margin-top:8px;">${lines}</div>`;
}

/** 渲染答复核心状态区：不放置大文本框，提供直截了当的答复入口或已答复正文。 */
function renderQuestionReplyCard(selected, detailState) {
  const isPending = selected.status === 'pending';
  const entry = answerEntryState();
  const retryHtml = detailState === 'failed'
    ? `<button type="button" class="btn-secondary" data-question-action="retry" data-question-id="${escapeHtml(selected.id)}">重新读取</button>`
    : '';
  const openHtml = isPending
    ? `<button type="button" class="btn-primary"${entry.ready ? '' : ' disabled'} data-question-action="open-answer" data-question-id="${escapeHtml(selected.id)}">${escapeHtml(entry.label)}</button>`
    : '';

  if (isPending) {
    return `<div class="detail-section-card" style="margin-bottom:14px;">
      <div class="detail-section-title"><span>答复</span></div>
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div style="display:flex; gap:8px; align-items:center;">
          <span class="secondary-text">当前状态：</span>
          <span class="badge badge-status-present">尚未答复</span>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          ${retryHtml}
          ${openHtml}
        </div>
      </div>
      <div id="question-answer-entry-result" class="secondary-text" style="margin-top:6px;"></div>
    </div>`;
  }

  const decisionText = selected.decision || '已答复';
  const replyBodyHtml = selected.replyBody
    ? `<div style="background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:var(--radius-md); padding:10px 12px; font-size:13px; line-height:1.6; margin-top:8px;">${escapeHtml(selected.replyBody)}</div>`
    : '';

  return `<div class="detail-section-card" style="margin-bottom:14px;">
    <div class="detail-section-title"><span>答复记录</span></div>
    <div style="display:flex; gap:10px; align-items:center;">
      <span class="secondary-text">决定类型：</span>
      <span style="font-weight:600; color:var(--text-main); font-size:13px;">${escapeHtml(decisionText)}</span>
    </div>
    ${replyBodyHtml}
    ${decisionMetaHtml(selected)}
    <div id="question-answer-entry-result" class="secondary-text" style="margin-top:6px;"></div>
  </div>`;
}

/** 渲染问答背景区：平铺展示动作、影响与建议，超长截断以节省垂直空间。 */
function renderQuestionBackground(selected) {
  const clampStyle = 'display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden;';
  return `<div class="detail-section-card" style="margin-bottom:14px;">
    <div class="detail-section-title"><span>背景与诉求</span></div>
    <div style="display:flex; flex-direction:column; gap:8px; font-size:13px; line-height:1.6;">
      <div><span class="secondary-text">待决定动作：</span><strong style="color:var(--text-main);">${escapeHtml(selected.action || '未登记')}</strong></div>
      <div style="${clampStyle}"><span class="secondary-text">不决定的影响：</span>${escapeHtml(selected.impact || '未登记')}</div>
      <div style="${clampStyle}"><span class="secondary-text">建议方案：</span>${escapeHtml(selected.suggestion || '未提供建议')}</div>
      <div><span class="secondary-text">来源与任务：</span>${escapeHtml(selected.roleName)} · ${escapeHtml(selected.taskId || '未登记任务')}</div>
    </div>
  </div>`;
}

/** 渲染问答详情右侧主面板：问题、背景、答复与由服务状态派生的进展。 */
function renderQuestionDetailPane(selected, detailState) {
  const stage = findQuestionStage(selected);
  const replyCardHtml = renderQuestionReplyCard(selected, detailState);

  return `<div class="plans-reader-pane">
    <div style="border-bottom:1px solid var(--border-light); padding-bottom:12px; margin-bottom:14px;">
      <h2 style="font-size:18px; font-weight:600; color:var(--text-main); margin:0;">${escapeHtml(selected.title)}</h2>
      <div class="secondary-text question-meta-line" style="margin-top:4px; font-size:12px;">${escapeHtml(selected.roleName)} · 节点 ${escapeHtml(selected.nodeId || '未登记')}</div>
    </div>
    ${renderQuestionBackground(selected)}
    ${replyCardHtml}
    <div class="detail-section-card">
      <div class="detail-section-title"><span>进展</span></div>
      ${renderQuestionTrajectoryBar(stage ? stage.id : 0)}
    </div>
  </div>`;
}

/** 判断问答条目的某个文字字段是否包含关键字；缺字段按空串处理。 */
function questionFieldMatches(value, q) {
  return String(value || '').toLowerCase().includes(q);
}

/** 过滤匹配关键字的问答条目：标题、编号、影响、动作或来源命中即可。 */
function filterQuestionsByQuery(list, q) {
  if (!q) return list;
  return list.filter(/** 逐条判断是否命中。 */ (item) => questionFieldMatches(item.title, q)
    || questionFieldMatches(item.id, q)
    || questionFieldMatches(item.impact, q)
    || questionFieldMatches(item.action, q)
    || questionFieldMatches(item.roleName, q));
}

/** 将匹配条目拆分为待处理与已答复两组。 */
function partitionQuestions(matched) {
  const pending = [];
  const answered = [];
  for (const item of matched) {
    if (item.status === 'pending') pending.push(item);
    else answered.push(item);
  }
  return { pending, answered };
}

/** 渲染消息与业务问答页面主视图。 */
function renderQuestionsView() {
  const proj = getProject();
  const list = getProjectQuestions(proj.id);
  const errors = window.__c02SliceErrors || {};
  if (errors.questions) return renderQuestionsErrorCard(errors.questions);
  if (AppState.scenario === 'empty' || list.length === 0) {
    return renderQuestionsEmptyCard(proj.name);
  }
  const q = (AppState.questionSearch || '').toLowerCase().trim();
  const matched = filterQuestionsByQuery(list, q);
  const { pending, answered } = partitionQuestions(matched);
  let selected = matched[0] || list[0];
  for (const item of matched) if (item.id === AppState.selectedQuestionId) { selected = item; break; }

  const detailState = questionDetailState(selected);
  const sidebarHtml = renderQuestionSidebar({ matched, pendingItems: pending, answeredItems: answered, selectedId: selected.id });
  const detailHtml = renderQuestionDetailPane(selected, detailState);

  return `<div style="display:flex; flex-direction:column; gap:16px;">
    <div class="page-title-row"><div><h1 class="page-title">消息与业务问答</h1></div></div>
    <div class="plans-layout">${sidebarHtml}${detailHtml}</div>
  </div>`;
}
window.renderQuestionsView = renderQuestionsView;

/** 选中特定问答条目并重置背景展开状态。 */
function selectQuestionItem(qId) {
  AppState.selectedQuestionId = qId;
  AppState.questionBgOpen = false;
  renderCurrentView();
}
window.selectQuestionItem = selectQuestionItem;

/** 处理问答列表的选中、重试与打开答复窗口点击；编号放在数据集，不拼内联脚本。 */
function onQuestionActionClick(event) {
  const target = event.target.closest?.('[data-question-action]');
  if (!target) return;
  const action = target.getAttribute('data-question-action');
  const id = target.getAttribute('data-question-id');
  if (action === 'select' && id) selectQuestionItem(id);
  if (action === 'retry' && id) retryQuestionDetail(id);
  if (action === 'open-answer' && id) void openAnswerInMainWindow(id);
}
document.addEventListener('click', onQuestionActionClick);

const origRenderCurrentViewQuestions = window.renderCurrentView;

/** 包装全局渲染入口支持定向处理 questions 页面重绘。 */
function renderCurrentViewQuestionsWrapper() {
  if (AppState.currentPage !== 'questions' || AppState.scenario !== 'normal') {
    origRenderCurrentViewQuestions();
    return;
  }
  subscribeAnswerSaved();
  const container = document.getElementById('viewport-container');
  if (!container) return;
  if (c02PageDataPending()) {
    container.innerHTML = getScenarioNoticeHtml(AppState.scenario) + c02LoadingPanelHtml();
    updateTopBar();
    loadCurrentPageSlices();
    return;
  }
  container.innerHTML = getScenarioNoticeHtml(AppState.scenario) + renderQuestionsView();
  bindViewEvents();
  updateTopBar();
  loadCurrentPageSlices();
}
window.renderCurrentView = renderCurrentViewQuestionsWrapper;
