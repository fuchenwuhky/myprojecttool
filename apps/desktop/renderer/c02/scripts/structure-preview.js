/**
 * C02 生产渲染层首页扩展控制器：
 * 在真实项目数据上提供「要你处理 / 各处进展」首页看板与导航状态同步。
 */

PAGE_TITLES['workbench'] = '首页';

Object.assign(AppState, {
  planSearch: '',
  planEditMode: 'read',
  planDraftBuffers: {},
  selectedQuestionId: ''
});

/** 同步侧边栏首页入口与项目卡片的当前页面无障碍属性。 */
function syncEntryAriaCurrent() {
  const homeEntry = document.getElementById('home-entry');
  if (homeEntry) {
    if (AppState.currentPage === 'workbench') homeEntry.setAttribute('aria-current', 'page');
    else homeEntry.removeAttribute('aria-current');
  }
  const projectCard = document.querySelector('.sidebar-project-card');
  if (projectCard) {
    if (AppState.currentPage === 'project-select') projectCard.setAttribute('aria-current', 'page');
    else projectCard.removeAttribute('aria-current');
  }
}

const baseUpdateTopBar = updateTopBar;

/** 扩展顶栏更新逻辑，注入问答角标与无障碍属性同步。 */
function updateTopBarWithExtras() {
  baseUpdateTopBar();
  if (typeof syncQuestionBadge === 'function') syncQuestionBadge();
  syncEntryAriaCurrent();
}
window.updateTopBar = updateTopBarWithExtras;

const baseSwitchProject = switchProject;

/** 扩展项目切换逻辑，清理计划书与问答选中状态。 */
function switchProjectWithCleanup(projectId) {
  AppState.planSearch = '';
  AppState.planEditMode = 'read';
  const row = LiveRows.rowOf(projectId);
  const questions = row && Array.isArray(row.questions) ? row.questions : [];
  AppState.selectedQuestionId = questions.length > 0 ? questions[0].id : null;
  baseSwitchProject(projectId);
  if (typeof syncQuestionBadge === 'function') syncQuestionBadge();
}
window.switchProject = switchProjectWithCleanup;

const baseNavigateTo = navigateTo;

/** 扩展页面导航跳转逻辑，记录问答来源页并同步高亮。 */
function navigateToWithExtras(pageId, options = {}) {
  if (pageId === 'questions' && AppState.currentPage !== 'questions') {
    AppState.previousPage = AppState.currentPage;
  }
  if (options.questionId) AppState.selectedQuestionId = options.questionId;
  baseNavigateTo(pageId, options);
  syncEntryAriaCurrent();
}
window.navigateTo = navigateToWithExtras;

/** 首页要处理的一条提醒。 */
function homeAttentionRow(title, meta, action, onclick) {
  return `<li class="home-row">
    <div class="home-row-main">
      <strong>${escapeHtml(title)}</strong>
      <span class="secondary-text">${escapeHtml(meta)}</span>
    </div>
    <button type="button" class="btn-subtle" onclick="${onclick}">${escapeHtml(action)}</button>
  </li>`;
}

/** 寻找单角色最应关注的目标工序：优先正在做，无进行中时取该角色最近一道。 */
function findTargetRoleNode(proj, role) {
  for (const node of proj.nodes) {
    if (node.role === role && node.status === 'in_progress') return node;
  }
  for (let i = proj.nodes.length - 1; i >= 0; i -= 1) {
    if (proj.nodes[i].role === role) return proj.nodes[i];
  }
  return null;
}

/** 每个角色只留当前最该看的一条进展；角色名、状态、任务和执行者来自同一道工序。 */
function homeRoleRow(proj, role) {
  const current = findTargetRoleNode(proj, role);
  if (!current) return '';
  let statusText = '还没开始';
  if (current.status === 'completed' || current.status === 'accepted') statusText = '已完成';
  else if (current.status === 'in_progress') statusText = '正在做';

  const roleName = current.roleName || role;
  return `<li class="home-row">
    <div class="home-row-main">
      <strong>${escapeHtml(roleName)} · ${statusText}</strong>
      <span class="secondary-text">${escapeHtml(current.title)} · ${escapeHtml(current.assignee || '未分配')}</span>
    </div>
    <button type="button" class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${current.id}' })">打开</button>
  </li>`;
}

/** 提取未决业务问题提醒列表。 */
function extractQuestionReminders(questions) {
  const result = [];
  for (const item of questions) {
    if (item.status !== 'pending') continue;
    const who = String(item.roleName || '').split('·')[0].trim() || '外部来源';
    result.push(homeAttentionRow(item.title, who, '去答复', `navigateTo('questions', { questionId: '${item.id}' })`));
  }
  return result;
}

/** 收集首页置顶待办事项列表集合。 */
function buildHomeAttentionList(proj) {
  const questions = Array.isArray(proj.questions) ? proj.questions : [];
  const attention = extractQuestionReminders(questions);

  const pendingCount = typeof proj.pendingCount === 'number'
    ? proj.pendingCount
    : proj.rawRecords.filter(/** 数待核对行。 */ (r) => r.status === 'pending').length;
  if (pendingCount > 0) {
    const first = proj.rawRecords.find(/** 找第一条待核对。 */ (r) => r.status === 'pending');
    attention.push(homeAttentionRow(`${pendingCount} 条记录还没确认属于哪个任务`, first ? recordSummary(first) : '原始记录', '去核对', `AppState.rawRecordsTab='pending'; navigateTo('raw-records')`));
  }
  if (proj.directoryCompliance && proj.directoryCompliance.pendingPaths > 0) {
    attention.push(homeAttentionRow(`${proj.directoryCompliance.pendingPaths} 个文件还没挂到任务上`, '目录检查', '去检查', `navigateTo('settings')`));
  }
  return attention;
}

/** 渲染首页看板：要你处理与各处进展两块，数据全部来自本地服务。 */
function renderHomeBoardView() {
  const proj = getProject();
  if (AppState.scenario === 'empty' || proj.nodes.length === 0) {
    return `<div class="home-board">
      <h1 class="page-title">首页</h1>
      <p class="secondary-text">这个项目还没有任务。</p>
      <button type="button" class="btn-primary" onclick="navigateTo('plans')">去工作计划</button>
    </div>`;
  }
  const attention = buildHomeAttentionList(proj);
  const distinctRoles = [];
  for (const node of proj.nodes) {
    if (!distinctRoles.includes(node.role)) distinctRoles.push(node.role);
  }
  const roleRows = [];
  for (const role of distinctRoles) roleRows.push(homeRoleRow(proj, role));
  const attentionHtml = attention.length ? `<ul class="home-list">${attention.join('')}</ul>` : '<p class="secondary-text">现在没有要你处理的事。</p>';

  return `<div class="home-board">
    <div class="workbench-header-strip">
      <div>
        <h1 class="page-title">首页</h1>
        <p class="page-desc">${escapeHtml(proj.shortName)} · ${escapeHtml(proj.currentCycle)}</p>
      </div>
      <span class="secondary-text">更新于 ${escapeHtml(shortDate(proj.collectorStatus.lastHeartbeat))}</span>
    </div>
    <section>
      <h2 class="block-title"><span>要你处理</span><span class="quiet-status">${attention.length} 件</span></h2>
      ${attentionHtml}
    </section>
    <section>
      <h2 class="block-title">各处进展</h2>
      <ul class="home-list">${roleRows.join('')}</ul>
      <button type="button" class="btn-subtle section-action" onclick="navigateTo('nodetree')">看全部工序</button>
    </section>
  </div>`;
}
window.renderWorkbenchView = renderHomeBoardView;
