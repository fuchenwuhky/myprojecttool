/**
 * C02 生产渲染层 - 工序节点树与折线流程图视图
 * 包含工序检索过滤工具栏、四级层级树形列表、折线图画布局部更新与侧边抽屉面板。
 */

const ROLE_OPTIONS = [
  { value: 'all', label: '全部角色' },
  { value: 'planner', label: '计划方' },
  { value: 'backend', label: '后端' },
  { value: 'frontend', label: '前端' }
];

const STATUS_OPTIONS = [
  { value: 'all', label: '全部状态' },
  { value: 'pending', label: '未开始' },
  { value: 'in_progress', label: '进行中' },
  { value: 'completed_unaccepted', label: '完成待验收' },
  { value: 'accepted', label: '已验收' },
  { value: 'blocked', label: '受阻' },
  { value: 'confirming', label: '待确认' }
];

const TIME_OPTIONS = [
  { value: 'all', label: '全部时间' },
  { value: 'today', label: '今天' },
  { value: 'week', label: '本周' },
  { value: 'month', label: '本月' },
  { value: 'earlier', label: '更早工序' }
];

/** 渲染单组下拉选项 HTML。 */
function renderFilterOptions(options, selectedValue) {
  const result = [];
  for (const opt of options) {
    const sel = opt.value === selectedValue ? 'selected' : '';
    result.push(`<option value="${opt.value}" ${sel}>${escapeHtml(opt.label)}</option>`);
  }
  return result.join('');
}

/** 以当前真实日期计算所在周的周一与周日。 */
function fallbackWeekRange() {
  const now = new Date();
  const day = (now.getDay() + 6) % 7;
  const monday = new Date(now.getTime() - day * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  const fmt = /** ISO 日期 */ d => d.toISOString().slice(0, 10);
  return { start: fmt(monday), end: fmt(sunday) };
}

/** 渲染工序节点树周时间范围副标题。 */
function renderNodeTreeWeekSubtitle(offset) {
  const range = typeof getCalculatedWeekRange === 'function'
    ? getCalculatedWeekRange(offset)
    : fallbackWeekRange();
  const canNext = offset < 0;
  return `<div class="raw-range-subtitle nodetree-range-subtitle" style="margin-top:8px;">
    <button type="button" class="btn-subtle" onclick="changeNodeTreeWeek(-1)">◀ 上一周</button>
    <span class="range-text">${range.start} 至 ${range.end}</span>
    <button type="button" class="btn-subtle" onclick="changeNodeTreeWeek(1)" ${canNext ? '' : 'disabled'}>下一周 ▶</button>
  </div>`;
}

/** 以当前真实日期计算所在年月标签。 */
function fallbackMonthLabel() {
  const now = new Date();
  return `${now.getFullYear()}年${now.getMonth() + 1}月`;
}

/** 渲染工序节点树月时间范围副标题。 */
function renderNodeTreeMonthSubtitle(offset) {
  const range = typeof getCalculatedMonthRange === 'function'
    ? getCalculatedMonthRange(offset)
    : { label: fallbackMonthLabel() };
  const canNext = offset < 0;
  return `<div class="raw-range-subtitle nodetree-range-subtitle" style="margin-top:8px;">
    <button type="button" class="btn-subtle" onclick="changeNodeTreeMonth(-1)">◀ 上一月</button>
    <span class="range-text">${range.label}</span>
    <button type="button" class="btn-subtle" onclick="changeNodeTreeMonth(1)" ${canNext ? '' : 'disabled'}>下一月 ▶</button>
  </div>`;
}

/** 渲染工序节点树周月时间范围副标题与翻页控件；选到单日时只写那一天，不给翻页。 */
function renderNodeTreeRangeSubtitle() {
  const filter = AppState.nodeTreeFilter;
  const state = typeof getTimeScopeState === 'function' ? getTimeScopeState() : {};
  if (filter.time === 'week') return renderNodeTreeWeekSubtitle(state.nodetreeWeekOffset || 0);
  if (filter.time === 'month') return renderNodeTreeMonthSubtitle(state.nodetreeMonthOffset || 0);
  if (filter.time === 'day' && filter.day) {
    return `<div class="raw-range-subtitle nodetree-range-subtitle" style="margin-top:8px;">
      <span class="range-text">单日 ${escapeHtml(filter.day)}</span>
    </div>`;
  }
  return '';
}

/** 时间下拉选项：选过某一天时把这一天并进选项，保证回看时下拉显示的是正看的那天。 */
function nodeTreeTimeOptions(filter) {
  if (filter.time !== 'day' || !filter.day) return TIME_OPTIONS;
  const others = TIME_OPTIONS.filter(/** 去掉重名的单日项。 */ (opt) => opt.value !== 'day');
  return [{ value: 'day', label: `单日 ${filter.day}` }].concat(others);
}

/** 渲染工序节点树顶部过滤检索工具栏。 */
function renderNodeTreeToolbar() {
  const filter = AppState.nodeTreeFilter;
  const isList = filter.viewMode === 'list';
  const graphStyle = !isList ? 'background:var(--text-main); color:#FFFFFF;' : 'background:#FFFFFF;';
  const listStyle = isList ? 'background:var(--text-main); color:#FFFFFF;' : 'background:#FFFFFF;';
  const roleOpts = renderFilterOptions(ROLE_OPTIONS, filter.role);
  const statusOpts = renderFilterOptions(STATUS_OPTIONS, filter.status);
  const timeOpts = renderFilterOptions(nodeTreeTimeOptions(filter), filter.time);
  const subtitleHtml = renderNodeTreeRangeSubtitle();

  return `<div class="linegraph-toolbar" id="linegraph-toolbar-area">
    <div class="tree-filter-bar">
      <input type="search" id="nodetree-search-input" aria-label="搜索任务" placeholder="搜索任务或负责人" value="${escapeHtml(filter.search)}" oninput="handleNodeTreeSearch(this.value)">
      <select id="nodetree-role-filter" onchange="handleNodeTreeRoleFilter(this.value)">${roleOpts}</select>
      <select id="nodetree-status-filter" onchange="handleNodeTreeStatusFilter(this.value)">${statusOpts}</select>
      <select id="nodetree-time-filter" onchange="handleNodeTreeTimeFilter(this.value)">${timeOpts}</select>
      <div style="display:inline-flex; border:1px solid var(--border-subtle); border-radius:6px; overflow:hidden; margin-left:4px;">
        <button class="btn-subtle" style="padding:4px 12px; font-size:12px; border:none; ${graphStyle}" onclick="setNodeTreeViewMode('linegraph')">折线图</button>
        <button class="btn-subtle" style="padding:4px 12px; font-size:12px; border:none; ${listStyle}" onclick="setNodeTreeViewMode('list')">树列表</button>
      </div>
    </div>
    ${subtitleHtml}
  </div>`;
}

/** 渲染工序节点树视图主骨架 (P03)。 */
function renderNodeTreeView() {
  const proj = getProject();
  if (AppState.scenario === 'empty' || proj.nodes.length === 0) {
    return `<div class="empty-state-card">
      <h2>工序折线图暂无数据</h2>
      <p>当前项目还没有工序节点。</p>
      <button class="btn-secondary" onclick="navigateTo('workbench')">返回工作台</button>
    </div>`;
  }

  let selectedNode = null;
  for (const n of proj.nodes) if (n.id === AppState.nodeTreeSelectedId) { selectedNode = n; break; }
  const toolbarHtml = renderNodeTreeToolbar();
  const bodyHtml = renderNodeTreeBodyContent(proj, selectedNode);
  const drawerHtml = renderNodeSummaryDrawer(selectedNode);

  return `<div class="nodetree-layout">
    <div class="nodetree-tree-pane" style="display:flex; flex-direction:column; gap:12px; overflow:hidden;">
      ${toolbarHtml}
      <div id="nodetree-body-area" style="flex:1; display:flex; flex-direction:column; overflow:hidden;">${bodyHtml}</div>
    </div>
    <aside class="nodetree-drawer-pane" id="nodetree-drawer-pane" aria-label="所选任务详情" ${selectedNode ? '' : 'hidden'}>${drawerHtml}</aside>
  </div>`;
}

/** 渲染单个四级工序节点条目。 */
function renderSingleTreeNodeItem(node, selectedNode) {
  const isSelected = node.id === selectedNode?.id;
  const statusBadge = typeof renderNodeStatusBadge === 'function'
    ? renderNodeStatusBadge(node)
    : '<span class="badge badge-status-future">○ 未开始</span>';

  return `<div class="tree-node-item ${isSelected ? 'selected' : ''}" id="tree-node-${node.id}" onclick="selectNodeInTree('${node.id}')">
    <div style="display:flex; align-items:center; gap:8px;">
      <span style="font-weight:600; font-size:15px; color:var(--text-main);">${escapeHtml(node.title)}</span>
    </div>
    <div style="display:flex; align-items:center; gap:8px;">
      ${statusBadge}
      <span style="font-size:11px; color:var(--text-dim);">${escapeHtml(node.assignee)}</span>
    </div>
  </div>`;
}

/** 渲染阶段内部包含的节点列表。 */
function renderStageNodesList(stageNodes, selectedNode) {
  if (!stageNodes.length) {
    return '<div style="padding:8px 12px; color:var(--text-muted); font-size:12px;">(当前筛选条件下无工序节点)</div>';
  }
  const items = [];
  for (const node of stageNodes) items.push(renderSingleTreeNodeItem(node, selectedNode));
  return items.join('');
}

/** 渲染单个阶段分组区块。 */
function renderSingleStageGroup(st, proj, selectedNode) {
  const isStageExpanded = AppState.nodeTreeFilter.expandedStages[st.id] !== false;
  const stageNodes = [];
  for (const n of proj.nodes) {
    if (st.nodeIds.includes(n.id) && isNodeMatched(n)) stageNodes.push(n);
  }
  const badgeClass = st.status === 'in_progress' ? 'badge-status-present' : 'badge-status-future';

  return `<div class="tree-stage-group">
    <div class="tree-stage-header" onclick="toggleStageExpand('${st.id}')">
      <div style="display:flex; align-items:center; gap:6px;">
        <span style="font-size:10px;">${isStageExpanded ? '▼' : '▶'}</span>
        <span><strong>阶段: ${escapeHtml(st.name)}</strong></span>
        <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(st.period)})</span>
      </div>
      <span class="badge ${badgeClass}">${escapeHtml(st.statusLabel || '进行中')} · 包含 ${stageNodes.length} 项</span>
    </div>
    ${isStageExpanded ? `<div class="tree-stage-nodes">${renderStageNodesList(stageNodes, selectedNode)}</div>` : ''}
  </div>`;
}

/** 渲染单个周期分支区块。 */
function renderSingleCycleGroup(cycle, stages, proj, selectedNode) {
  const isCycleExpanded = AppState.nodeTreeFilter.expandedCycles[cycle.id] !== false;
  const cycleStages = stages.filter(/** 匹配周期阶段 */ st => !cycle.stageIds || cycle.stageIds.includes(st.id));
  const stageGroups = [];
  for (const st of cycleStages) stageGroups.push(renderSingleStageGroup(st, proj, selectedNode));

  return `<div class="tree-cycle-group">
    <div class="tree-cycle-header" onclick="toggleCycleExpand('${cycle.id}')">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="font-size:10px;">${isCycleExpanded ? '▼' : '▶'}</span>
        <span><strong>周期: ${escapeHtml(cycle.name)}</strong></span>
        <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(cycle.period)})</span>
      </div>
      <span class="badge badge-status-present">${escapeHtml(cycle.statusLabel || '当前周期')}</span>
    </div>
    ${isCycleExpanded ? stageGroups.join('') : ''}
  </div>`;
}

/** 渲染四级树列表视图。 */
function renderTreeListView(proj, selectedNode, stages, cycles) {
  const isProjExpanded = AppState.nodeTreeFilter.expandedProjects[proj.id] !== false;
  const cycleElements = [];
  for (const cycle of cycles) cycleElements.push(renderSingleCycleGroup(cycle, stages, proj, selectedNode));

  return `<div class="tree-list-container" id="tree-list-scroll-container">
    <div class="tree-project-root">
      <div class="tree-project-header" onclick="toggleProjectExpand('${proj.id}')">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:11px;">${isProjExpanded ? '▼' : '▶'}</span>
          <span><strong>项目: ${escapeHtml(proj.name)}</strong></span>
          <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(proj.rootPath)})</span>
        </div>
        <span class="badge badge-status-success">活跃工程</span>
      </div>
      ${isProjExpanded ? cycleElements.join('') : ''}
    </div>
  </div>`;
}

/** 渲染工序图主体内容（折线图画布或四级树列表）。 */
function renderNodeTreeBodyContent(proj, selectedNode) {
  const stages = proj.stages || [
    { id: 'default-stage', name: '默认阶段', nodeIds: proj.nodes.map(/** 提取工序编号 */ n => n.id), period: '当前周期' }
  ];
  const cycles = proj.cycles || [
    { id: 'default-cycle', name: proj.currentCycle || '默认周期', period: '当前周期', statusLabel: '当前周期', stageIds: stages.map(/** 提取阶段编号 */ s => s.id) }
  ];

  if (AppState.nodeTreeFilter.viewMode === 'list') {
    return renderTreeListView(proj, selectedNode, stages, cycles);
  }
  return renderProcessGraph(proj, selectedNode);
}

/** 渲染右侧选定工序节点的摘要信息抽屉面板。 */
function renderNodeSummaryDrawer(selectedNode) {
  if (!selectedNode) return '';
  return `<div class="drawer-heading"><span class="quiet-status">${nodeStatus(selectedNode)}</span><button class="btn-subtle" onclick="closeNodeDrawer()">收起详情</button></div>
  <h2 class="drawer-title">${escapeHtml(selectedNode.title)}</h2>
  <dl class="drawer-fields">
    <dt>负责人</dt><dd>${escapeHtml(selectedNode.assignee)} · ${escapeHtml(selectedNode.roleName)}</dd>
    <dt>计划时间</dt><dd>${escapeHtml(selectedNode.timeline.planStart)}<br>至 ${escapeHtml(selectedNode.timeline.planEnd)}</dd>
    <dt>收到什么</dt><dd>${escapeHtml(selectedNode.summary.received)}</dd>
    <dt>交付什么</dt><dd>${escapeHtml(selectedNode.summary.delivered)}</dd>
  </dl>
  <div class="drawer-actions">
    <button class="btn-primary" onclick="navigateTo('node-detail', { nodeId: '${selectedNode.id}' })">查看完整详情 →</button>
    <button class="btn-secondary" onclick="navigateTo('plans', { planId: '${selectedNode.relatedPlanId}' })">查看关联计划书</button>
  </div>`;
}

/** 局部重绘工序主体与右侧摘要抽屉，保持工具栏焦点稳定。 */
function updateNodeTreeBody() {
  const bodyArea = document.getElementById('nodetree-body-area');
  const drawerPane = document.getElementById('nodetree-drawer-pane');
  if (!bodyArea) return;
  const proj = getProject();
  let selectedNode = null;
  for (const n of proj.nodes) if (n.id === AppState.nodeTreeSelectedId) { selectedNode = n; break; }
  bodyArea.innerHTML = renderNodeTreeBodyContent(proj, selectedNode);
  if (drawerPane) {
    drawerPane.hidden = !selectedNode;
    drawerPane.innerHTML = renderNodeSummaryDrawer(selectedNode);
  }
  if (AppState.nodeTreeFilter.viewMode === 'linegraph' && typeof scrollLineGraphIntoView === 'function') {
    scrollLineGraphIntoView();
  }
}

/** 展开或收起树列表项目根条目。 */
function toggleProjectExpand(projId) {
  const current = AppState.nodeTreeFilter.expandedProjects[projId] !== false;
  AppState.nodeTreeFilter.expandedProjects[projId] = !current;
  updateNodeTreeBody();
}

/** 展开或收起树列表周期分组。 */
function toggleCycleExpand(cycleId) {
  const current = AppState.nodeTreeFilter.expandedCycles[cycleId] !== false;
  AppState.nodeTreeFilter.expandedCycles[cycleId] = !current;
  updateNodeTreeBody();
}

/** 展开或收起树列表阶段分组。 */
function toggleStageExpand(stageId) {
  const current = AppState.nodeTreeFilter.expandedStages[stageId] !== false;
  AppState.nodeTreeFilter.expandedStages[stageId] = !current;
  updateNodeTreeBody();
}

/** 切换折线图模式与四级树列表视图模式。 */
function setNodeTreeViewMode(mode) {
  AppState.nodeTreeFilter.viewMode = mode;
  renderCurrentView();
}

/** 响应工序关键字检索输入并执行就地无缝过滤。 */
function handleNodeTreeSearch(val) {
  AppState.nodeTreeFilter.search = val;
  updateNodeTreeBody();
}

/** 响应角色选择下拉切换。 */
function handleNodeTreeRoleFilter(role) {
  AppState.nodeTreeFilter.role = role;
  updateNodeTreeBody();
}

/** 响应工序状态选择下拉切换。 */
function handleNodeTreeStatusFilter(status) {
  AppState.nodeTreeFilter.status = status;
  updateNodeTreeBody();
}

/** 切换工序节点树周偏移量并重绘。 */
function changeNodeTreeWeek(dir) {
  const state = typeof getTimeScopeState === 'function' ? getTimeScopeState() : {};
  state.nodetreeWeekOffset = (state.nodetreeWeekOffset || 0) + dir;
  renderCurrentView();
}
window.changeNodeTreeWeek = changeNodeTreeWeek;

/** 切换工序节点树月偏移量并重绘。 */
function changeNodeTreeMonth(dir) {
  const state = typeof getTimeScopeState === 'function' ? getTimeScopeState() : {};
  state.nodetreeMonthOffset = (state.nodetreeMonthOffset || 0) + dir;
  renderCurrentView();
}
window.changeNodeTreeMonth = changeNodeTreeMonth;

/** 响应时间范围选择下拉切换并重置偏移量；换档时丢掉单日，避免留着旧的一天。 */
function handleNodeTreeTimeFilter(timeVal) {
  AppState.nodeTreeFilter.time = timeVal;
  if (timeVal !== 'day') AppState.nodeTreeFilter.day = null;
  const state = typeof getTimeScopeState === 'function' ? getTimeScopeState() : {};
  state.nodetreeWeekOffset = 0;
  state.nodetreeMonthOffset = 0;
  renderCurrentView();
}
window.handleNodeTreeTimeFilter = handleNodeTreeTimeFilter;

/** 跳到库内确实有数据的那一天；只接受 YYYY-MM-DD，不按偏移猜日子。 */
function jumpNodeTreeDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ''))) return;
  AppState.nodeTreeFilter.time = 'day';
  AppState.nodeTreeFilter.day = day;
  renderCurrentView();
}
window.jumpNodeTreeDay = jumpNodeTreeDay;

/** 清除特定选择器匹配元素上的选中状态类名。 */
function clearElementSelection(selector) {
  for (const el of document.querySelectorAll(selector)) el.classList.remove('selected');
}

/** 滚动工序折线图画布确保选中的卡片完全可见。 */
function ensureGraphCardVisible(targetCard) {
  const graph = targetCard.closest('.linegraph-container');
  if (!graph) return;
  const cardRect = targetCard.getBoundingClientRect();
  const graphRect = graph.getBoundingClientRect();
  if (cardRect.right > graphRect.right) graph.scrollLeft += cardRect.right - graphRect.right + 12;
  if (cardRect.left < graphRect.left) graph.scrollLeft -= graphRect.left - cardRect.left + 12;
}

/** 在树或折线图中选中特定工序节点并联动高亮与摘要抽屉。 */
function selectNodeInTree(nodeId) {
  const proj = getProject();
  let selectedNode = null;
  for (const n of proj.nodes) if (n.id === nodeId) { selectedNode = n; break; }
  if (!selectedNode) return;
  AppState.currentNodeId = nodeId;
  AppState.nodeTreeSelectedId = nodeId;

  clearElementSelection('.tree-node-item');
  const targetNodeEl = document.getElementById(`tree-node-${nodeId}`);
  if (targetNodeEl) {
    targetNodeEl.classList.add('selected');
    targetNodeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  clearElementSelection('.line-node-dot');
  document.getElementById(`line-dot-${nodeId}`)?.classList.add('selected');

  clearElementSelection('.line-node-card');
  const targetCard = document.getElementById(`line-card-${nodeId}`);
  if (targetCard) {
    targetCard.classList.add('selected');
    ensureGraphCardVisible(targetCard);
  }

  const drawerPane = document.getElementById('nodetree-drawer-pane');
  if (drawerPane) {
    drawerPane.hidden = false;
    drawerPane.innerHTML = renderNodeSummaryDrawer(selectedNode);
  }
}

if (typeof window !== 'undefined') {
  window.renderNodeTreeView = renderNodeTreeView;
}
