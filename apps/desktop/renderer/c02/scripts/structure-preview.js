/**
 * C02 生产渲染层首页扩展控制器：
 * 在真实项目数据上提供「要你处理 / 各处进展」首页看板与导航状态同步。
 */

PAGE_TITLES['workbench'] = '工作台';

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
  if (pageId === 'nodetree' && options.nodeId) {
    AppState.nodeTreeSelectedId = options.nodeId;
    const proj = getProject();
    const target = (proj.nodes || []).find(/** 找目标节点。 */ (n) => n.id === options.nodeId);
    if (target && typeof matchesNodeTime === 'function' && !matchesNodeTime(target.period, AppState.nodeTreeFilter.time, AppState.nodeTreeFilter.day)) {
      AppState.nodeTreeFilter.time = 'all';
    }
  }
  baseNavigateTo(pageId, options);
  syncEntryAriaCurrent();
}
window.navigateTo = navigateToWithExtras;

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

/** 渲染单个看板工序卡片：中性黑白无色块，点击跳转工序图并定位。 */
function renderWorkbenchKanbanCard(node) {
  const currentLabel = node.isCurrent ? '<span class="focus-label">当前任务</span>' : '';
  return `<button type="button" class="node-card ${node.isCurrent ? 'current-focus' : ''}"
      onclick="navigateTo('nodetree', { nodeId: '${node.id}' })" title="${escapeHtml(node.title)}">
    <span class="node-card-header">
      <span class="quiet-status">${escapeHtml(nodeStatus(node))}</span>
      ${currentLabel}
    </span>
    <span class="node-card-title">${escapeHtml(node.title)}</span>
    <span class="node-card-meta"><span>${escapeHtml(node.assignee || '未分配')}</span><span>定位工序图 →</span></span>
  </button>`;
}

/** 渲染多角色并排看板泳道列表：中性标题，靠名称与位置区分。 */
function renderWorkbenchKanbanLanes(proj) {
  const distinctRoles = [];
  const roleNames = {};
  for (const node of proj.nodes) {
    if (!distinctRoles.includes(node.role)) {
      distinctRoles.push(node.role);
      roleNames[node.role] = node.roleName || node.role;
    }
  }
  const lanes = [];
  for (const role of distinctRoles) {
    const node = findTargetRoleNode(proj, role);
    const cardHtml = node ? renderWorkbenchKanbanCard(node) : '<p class="secondary-text" style="font-size:12px;">暂无工序</p>';
    lanes.push(`<div class="kanban-lane">
      <div class="lane-header"><h3 class="lane-title">${escapeHtml(roleNames[role])}</h3></div>
      <div class="lane-node-list">${cardHtml}</div>
    </div>`);
  }
  return lanes.join('');
}

/** 寻找工序节点最近关联的交付物或产出标题。 */
function findNodeRecentOutput(proj, node) {
  const art = (proj.artifacts || []).find(/** 匹配节点产出。 */ (a) => a.associatedNode === node.id || a.associatedNode === node.taskId);
  if (art) return art.title;
  if (node.outputs && node.outputs.length > 0 && node.outputs[0].title) return node.outputs[0].title;
  return '交付物记录';
}

/** 渲染当前节点摘要区块：展示角色、人员、状态与最近产出。 */
function renderCurrentNodeSummaryBlock(proj) {
  let currentNode = proj.nodes.find(/** 找当前任务。 */ (n) => n.isCurrent);
  if (!currentNode) currentNode = proj.nodes.find(/** 找进行中任务。 */ (n) => n.status === 'in_progress');
  if (!currentNode) currentNode = proj.nodes[0];
  if (!currentNode) return '<section class="summary-card-block"><h2 class="block-title">当前节点摘要</h2><p class="secondary-text">暂无节点。</p></section>';

  const outputTitle = findNodeRecentOutput(proj, currentNode);
  return `<section class="summary-card-block">
    <h2 class="block-title">当前节点摘要</h2>
    <strong class="summary-lead">${escapeHtml(currentNode.title)}</strong>
    <div class="summary-field-list">
      <div class="summary-field-row"><span class="field-name">负责角色</span><span class="field-value">${escapeHtml(currentNode.roleName || currentNode.role)}</span></div>
      <div class="summary-field-row"><span class="field-name">执行人员</span><span class="field-value">${escapeHtml(currentNode.assignee || '未分配')}</span></div>
      <div class="summary-field-row"><span class="field-name">当前状态</span><span class="field-value">${escapeHtml(nodeStatus(currentNode))}</span></div>
      <div class="summary-field-row"><span class="field-name">最近产出</span><span class="field-value">${escapeHtml(outputTitle)}</span></div>
    </div>
    <button type="button" class="btn-subtle section-action" onclick="navigateTo('node-detail', { nodeId: '${currentNode.id}' })">查看任务详情 →</button>
  </section>`;
}

/** 渲染等你确认待核对单项操作条目。 */
function renderPendingConfirmationRow(item) {
  const summaryText = item.summary || (typeof recordSummary === 'function' ? recordSummary(item) : '采集记录');
  const dateText = shortDate(item.occurredAt || item.receivedAt);
  const typeText = item.kind || item.type || '原始采集';
  return `<div class="pending-action-item">
    <div class="pending-item-main">
      <strong class="pending-item-title">${escapeHtml(summaryText)}</strong>
      <span class="secondary-text">${escapeHtml(typeText)} · ${escapeHtml(dateText)}</span>
    </div>
    <button type="button" class="btn-subtle section-action" onclick="AppState.rawRecordsTab='pending'; navigateTo('raw-records')">去核对 →</button>
  </div>`;
}

/** 提取当前项目待核对条目列表。 */
function extractPendingList(proj) {
  const summary = proj.workbenchSummary;
  if (summary && Array.isArray(summary.pendingItems) && summary.pendingItems.length > 0) {
    return summary.pendingItems;
  }
  const raw = proj.rawRecords || [];
  return raw.filter(/** 待核对记录。 */ (r) => r.status === 'pending');
}

/** 提取当前项目待核对条目总数。 */
function extractPendingCount(proj, list) {
  const summary = proj.workbenchSummary;
  if (summary && typeof summary.pending === 'number') return summary.pending;
  if (typeof proj.pendingCount === 'number') return proj.pendingCount;
  return list.length;
}

/** 渲染等你确认区块：优先取用 workbench.summary 的待核对数据。 */
function renderPendingConfirmationBlock(proj) {
  const rawItems = extractPendingList(proj);
  const pendingCount = extractPendingCount(proj, rawItems);
  const visible = rawItems.slice(0, 5);
  const rowsHtml = visible.map(renderPendingConfirmationRow).join('');
  const extraLink = pendingCount > 5 || rawItems.length > 5
    ? '<div style="margin-top:8px;"><button type="button" class="text-link" onclick="AppState.rawRecordsTab=\'pending\'; navigateTo(\'raw-records\')">其余到原始记录待核对查看 →</button></div>'
    : '';
  const contentHtml = visible.length ? `${rowsHtml}${extraLink}` : '<p class="secondary-text">暂无待确认记录。</p>';

  return `<section class="summary-card-block">
    <h2 class="block-title"><span>等你确认</span><span class="quiet-status pending">${pendingCount} 项待处理</span></h2>
    ${contentHtml}
  </section>`;
}

/** 收集系统与业务运行中的异常提醒事项列表。 */
function collectAnomalyReminders(proj) {
  const anomalies = [];
  if (!proj.collectorStatus || !proj.collectorStatus.connected) {
    anomalies.push({
      title: '采集服务未连接',
      meta: '数据采集通道未就绪',
      action: '去设置',
      onclick: "navigateTo('settings')"
    });
  }
  if (proj.directoryCompliance && proj.directoryCompliance.pendingPaths > 0) {
    anomalies.push({
      title: `${proj.directoryCompliance.pendingPaths} 项目录检查问题待核对`,
      meta: '目录结构规范扫描异常',
      action: '去检查',
      onclick: "navigateTo('settings')"
    });
  }
  const pendingQuestions = (proj.questions || []).filter(/** 待答复问题。 */ (q) => q.status === 'pending');
  for (const q of pendingQuestions) {
    const who = String(q.roleName || '').split('·')[0].trim() || '业务问答';
    anomalies.push({
      title: q.title,
      meta: `${who} · 待答复`,
      action: '去答复',
      onclick: `navigateTo('questions', { questionId: '${q.id}' })`
    });
  }
  return anomalies;
}

/** 渲染异常提醒区块：涵盖采集断开、目录检查与业务未决事项。 */
function renderAnomalyRemindersBlock(proj) {
  const anomalies = collectAnomalyReminders(proj);
  if (anomalies.length === 0) {
    return `<section class="summary-card-block">
      <h2 class="block-title">异常提醒</h2>
      <p class="secondary-text">各项运转正常，暂无异常提醒。</p>
    </section>`;
  }
  const rows = anomalies.map(/** 异常行。 */ (a) => `<div class="pending-action-item">
    <div class="pending-item-main">
      <strong class="pending-item-title">${escapeHtml(a.title)}</strong>
      <span class="secondary-text">${escapeHtml(a.meta)}</span>
    </div>
    <button type="button" class="btn-subtle section-action" onclick="${a.onclick}">${escapeHtml(a.action)} →</button>
  </div>`);
  return `<section class="summary-card-block">
    <h2 class="block-title">异常提醒</h2>
    ${rows.join('')}
  </section>`;
}

/** 渲染工作台主视图 (P02)：顶部信息条、角色泳道看板与下方三块。 */
function renderHomeBoardView() {
  const proj = getProject();
  if (AppState.scenario === 'empty' || proj.nodes.length === 0) {
    return `<div class="home-board">
      <div class="workbench-header-strip">
        <div>
          <h1 class="page-title">工作台</h1>
          <p class="page-desc">${escapeHtml(proj.shortName)} · ${escapeHtml(proj.currentCycle)}</p>
        </div>
        <span class="secondary-text">更新于 ${escapeHtml(shortDate(proj.collectorStatus ? proj.collectorStatus.lastHeartbeat : ''))}</span>
      </div>
      <div class="empty-state-card" style="margin-top:24px; text-align:center; padding:48px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
        <p class="secondary-text" style="font-size:14px; margin-bottom:16px;">这个项目还没有任务。</p>
        <button type="button" class="btn-primary" onclick="navigateTo('plans')">去工作计划</button>
      </div>
    </div>`;
  }

  const lanesHtml = renderWorkbenchKanbanLanes(proj);
  const summaryBlockHtml = renderCurrentNodeSummaryBlock(proj);
  const confirmationBlockHtml = renderPendingConfirmationBlock(proj);
  const anomalyBlockHtml = renderAnomalyRemindersBlock(proj);

  return `<div class="home-board" style="display:flex; flex-direction:column; gap:24px;">
    <div class="workbench-header-strip">
      <div>
        <h1 class="page-title">工作台</h1>
        <p class="page-desc">${escapeHtml(proj.shortName)} · ${escapeHtml(proj.currentCycle)}</p>
      </div>
      <span class="secondary-text">更新于 ${escapeHtml(shortDate(proj.collectorStatus ? proj.collectorStatus.lastHeartbeat : ''))}</span>
    </div>
    <div class="kanban-board-wrapper">
      <div class="kanban-board-header">
        <div><h2 class="block-title">任务进展</h2></div>
        <div class="kanban-legend"><span>✓ 已完成</span><span>▶ 进行中</span><span>○ 未开始</span></div>
      </div>
      <div class="kanban-lanes">${lanesHtml}</div>
    </div>
    <div class="workbench-bottom-grid">
      ${summaryBlockHtml}
      ${confirmationBlockHtml}
      ${anomalyBlockHtml}
    </div>
  </div>`;
}
window.renderWorkbenchView = renderHomeBoardView;
