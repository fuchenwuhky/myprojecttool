/**
 * C02 变长页面默认收起与工序树分段渲染扩展 (scripts/collapse/list-collapse.js)
 * 遵循 STA-20261024-008 要求并保持工序节点状态行宽度动态对齐。
 */

let _currentTreeSelectedNode = null;

/** 截取分段显示列表并生成还有 N 项加载按钮。 */
function sliceListWithMore(items, chunkKey, renderFn, unit = '项') {
  const limit = window.getChunkLimit(chunkKey);
  const visible = items.slice(0, limit);
  const remain = items.length - visible.length;
  const parts = [];
  for (const item of visible) parts.push(renderFn(item));
  if (remain > 0) {
    parts.push(`<button type="button" class="more-items-bar" onclick="loadMoreListChunk('${chunkKey}')">还有 ${remain} ${unit}</button>`);
  }
  return parts.join('');
}

/** 响应问答检索框输入并保持光标位置。 */
function handleQuestionSearchInput(val) {
  AppState.questionSearch = val;
  renderCurrentView();
  const input = document.getElementById('questions-search-input');
  if (input) {
    input.focus();
    const len = input.value.length;
    input.setSelectionRange(len, len);
  }
}

/** 判断当前工序节点树是否存在激活的高级筛选或关键字搜索。 */
function hasActiveNodeTreeFilter() {
  const f = AppState.nodeTreeFilter;
  if (!f) return false;
  const hasRole = f.role !== 'all';
  const hasStatus = f.status !== 'all';
  const hasTime = f.time !== 'all' && f.time !== 'week';
  const hasSearch = Boolean(f.search && f.search.trim() !== '');
  return hasRole || hasStatus || hasTime || hasSearch;
}

/** 切换周期展开与收起状态。 */
function toggleCycleExpand(cycleId) {
  AppState.nodeTreeFilter.expandedCycles[cycleId] = !Boolean(AppState.nodeTreeFilter.expandedCycles[cycleId]);
  updateNodeTreeBody();
}

/** 切换阶段展开与收起状态。 */
function toggleStageExpand(stageId) {
  AppState.nodeTreeFilter.expandedStages[stageId] = !Boolean(AppState.nodeTreeFilter.expandedStages[stageId]);
  updateNodeTreeBody();
}

/** 判断阶段内是否存在匹配当前筛选的工序。 */
function stageHasMatchedNode(stage, nodes) {
  for (const n of nodes) {
    if (stage.nodeIds.includes(n.id) && isNodeMatched(n)) return true;
  }
  return false;
}

/** 判断周期是否处于展开状态（或命中检索自动展开）。 */
function isListedCycleOpen(cycle, cycleStages, proj, filterActive) {
  if (!filterActive) return Boolean(AppState.nodeTreeFilter.expandedCycles[cycle.id]);
  for (const st of cycleStages) {
    if (stageHasMatchedNode(st, proj.nodes)) return true;
  }
  return false;
}

/** 把一个已展开阶段里当前可见工序的负责人记入名单。 */
function appendStageAssignees(names, proj, stage, filterActive) {
  const stageNodes = [];
  for (const n of proj.nodes) {
    if (stage.nodeIds.includes(n.id) && isNodeMatched(n)) stageNodes.push(n);
  }
  const open = filterActive ? stageNodes.length > 0 : Boolean(AppState.nodeTreeFilter.expandedStages[stage.id]);
  if (!open) return;
  const limit = window.getChunkLimit(`stage-${stage.id}`);
  const visibleNodes = stageNodes.slice(0, limit);
  for (const node of visibleNodes) {
    names.push(node.assignee || '');
  }
}

/** 收集当前展开并已显示的工序负责人名单。 */
function shownAssigneeNames(proj, cycles, stages, filterActive) {
  const names = [];
  for (const cycle of cycles) {
    const cycleStages = [];
    for (const st of stages) {
      if (!cycle.stageIds || cycle.stageIds.includes(st.id)) cycleStages.push(st);
    }
    if (isListedCycleOpen(cycle, cycleStages, proj, filterActive)) {
      for (const st of cycleStages) appendStageAssignees(names, proj, st, filterActive);
    }
  }
  return names;
}

/** 按 11px 人名测量最长一条，返回列宽像素并留 2px 边距。 */
function assigneeColumnPx(names) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = `11px ${getComputedStyle(document.body).fontFamily}`;
  let widest = 0;
  for (const name of names) {
    const w = ctx.measureText(name).width;
    if (w > widest) widest = w;
  }
  return Math.ceil(widest) + 2;
}

/** 生成工序节点状态徽章 HTML。 */
function renderNodeStatusBadge(nodeOrStatus) {
  const statusText = typeof nodeOrStatus === 'string'
    ? nodeOrStatus
    : (window.getNodeStatusText ? window.getNodeStatusText(nodeOrStatus) : nodeOrStatus.status);
  const badgeMap = {
    '已验收': '<span class="badge badge-status-past">✓ 已验收</span>',
    'accepted': '<span class="badge badge-status-past">✓ 已验收</span>',
    '完成待验收': '<span class="badge badge-status-past">✓ 完成待验收</span>',
    'completed_unaccepted': '<span class="badge badge-status-past">✓ 完成待验收</span>',
    '进行中': '<span class="badge badge-status-present"><svg class="badge-play" viewBox="0 0 8 8" width="8" height="8" aria-hidden="true"><path d="M1.5 1 L6.5 4 L1.5 7 Z" fill="currentColor"/></svg>进行中</span>',
    'in_progress': '<span class="badge badge-status-present"><svg class="badge-play" viewBox="0 0 8 8" width="8" height="8" aria-hidden="true"><path d="M1.5 1 L6.5 4 L1.5 7 Z" fill="currentColor"/></svg>进行中</span>',
    '受阻': '<span class="badge badge-status-blocked">✕ 受阻</span>',
    'blocked': '<span class="badge badge-status-blocked">✕ 受阻</span>',
    '待确认': '<span class="badge badge-status-future">? 待确认</span>',
    'confirming': '<span class="badge badge-status-future">? 待确认</span>',
    '已完成': '<span class="badge badge-status-past">✓ 已完成</span>',
    'completed': '<span class="badge badge-status-past">✓ 已完成</span>',
    '未开始': '<span class="badge badge-status-future">○ 未开始</span>',
    'pending': '<span class="badge badge-status-future">○ 未开始</span>'
  };
  if (badgeMap[statusText]) return badgeMap[statusText];
  // 未登记的状态词按节点文件原文显示，不冒充「未开始」。
  const raw = String(statusText ?? '').trim();
  return raw === ''
    ? '<span class="badge badge-status-future">○ 未开始</span>'
    : `<span class="badge badge-status-future">○ ${escapeHtml(raw)}</span>`;
}

/** 渲染单个工序节点条目 HTML（严格保留人名与徽章对齐容器结构）。 */
function renderTreeNodeRow(node, selectedNode) {
  const isSelected = node.id === selectedNode?.id;
  const badgeHtml = renderNodeStatusBadge(node);

  return `<div class="tree-node-item ${isSelected ? 'selected' : ''}" id="tree-node-${node.id}" onclick="selectNodeInTree('${node.id}')">
    <div style="display:flex; align-items:center; gap:8px;">
      <span style="font-weight:600; font-size:15px; color:var(--text-main);">${escapeHtml(node.title)}</span>
    </div>
    <div class="tree-node-side">
      ${badgeHtml}
      <span class="tree-node-assignee">${escapeHtml(node.assignee)}</span>
    </div>
  </div>`;
}

/** 渲染当前工序树绑定的选中节点行。 */
function renderBoundTreeNodeRow(node) {
  return renderTreeNodeRow(node, _currentTreeSelectedNode);
}

/** 计算阶段徽章样式类名。 */
function getStageBadgeClass(status) {
  if (status === 'in_progress') return 'badge-status-present';
  if (status === 'completed') return 'badge-status-past';
  return 'badge-status-future';
}

/** 渲染阶段子工序分段容器 HTML。 */
function renderStageNodesBody(stageNodes, stageId, isStageExpanded) {
  if (!isStageExpanded) return '';
  if (!stageNodes.length) {
    return '<div class="tree-stage-nodes"><div style="padding:8px 12px; color:var(--text-muted); font-size:12px;">该阶段暂无匹配工序</div></div>';
  }
  const nodesHtml = sliceListWithMore(stageNodes, `stage-${stageId}`, renderBoundTreeNodeRow, '项');
  return `<div class="tree-stage-nodes">${nodesHtml}</div>`;
}

/** 期间括号文字：期间为空时不渲染，避免出现空占位「()」。 */
function renderPeriodSuffix(period) {
  return period
    ? `<span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(period)})</span>`
    : '';
}

/** 渲染工序树单个阶段分组及其子工序列表。 */
function renderStageGroupBlock(proj, st, selectedNode, filterActive) {
  const stageNodes = [];
  for (const n of proj.nodes) {
    if (st.nodeIds.includes(n.id) && isNodeMatched(n)) stageNodes.push(n);
  }
  const isStageExpanded = filterActive ? stageNodes.length > 0 : Boolean(AppState.nodeTreeFilter.expandedStages[st.id]);
  _currentTreeSelectedNode = selectedNode;
  const bodyHtml = renderStageNodesBody(stageNodes, st.id, isStageExpanded);
  const badgeClass = getStageBadgeClass(st.status);

  return `<div class="tree-stage-group">
    <div class="tree-stage-header" onclick="toggleStageExpand('${st.id}')">
      <div style="display:flex; align-items:center; gap:6px;">
        <span style="font-size:10px;">${isStageExpanded ? '▼' : '▶'}</span>
        <span><strong>阶段: ${escapeHtml(st.name)}</strong></span>
        ${renderPeriodSuffix(st.period)}
      </div>
      <span class="badge ${badgeClass}">${escapeHtml(st.statusLabel || '进行中')} · ${stageNodes.length} 项</span>
    </div>
    ${bodyHtml}
  </div>`;
}

/** 渲染工序树单个周期容器分组。 */
function renderCycleBlock(cycle, ctx) {
  const { proj, stages, selectedNode, filterActive } = ctx;
  const cycleStages = [];
  for (const st of stages) {
    if (!cycle.stageIds || cycle.stageIds.includes(st.id)) cycleStages.push(st);
  }
  const isCycleExpanded = isListedCycleOpen(cycle, cycleStages, proj, filterActive);
  const stagesHtml = [];
  if (isCycleExpanded) {
    for (const st of cycleStages) {
      stagesHtml.push(renderStageGroupBlock(proj, st, selectedNode, filterActive));
    }
  }

  const badgeClass = cycle.status === 'in_progress' ? 'badge-status-present' : 'badge-status-past';
  return `<div class="tree-cycle-group">
    <div class="tree-cycle-header" onclick="toggleCycleExpand('${cycle.id}')">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="font-size:10px;">${isCycleExpanded ? '▼' : '▶'}</span>
        <span><strong>周期: ${escapeHtml(cycle.name)}</strong></span>
        ${renderPeriodSuffix(cycle.period)}
      </div>
      <span class="badge ${badgeClass}">${escapeHtml(cycle.statusLabel || '当前周期')}</span>
    </div>
    ${isCycleExpanded ? stagesHtml.join('') : ''}
  </div>`;
}

/** 检查更早周期中是否存在匹配当前筛选的工序。 */
function earlierCyclesHaveMatch(earlierCycles, stages, nodes) {
  for (const c of earlierCycles) {
    for (const st of stages) {
      if (c.stageIds && c.stageIds.includes(st.id) && stageHasMatchedNode(st, nodes)) {
        return true;
      }
    }
  }
  return false;
}

/** 渲染更早周期的折叠区与列表项。 */
function renderEarlierCyclesBlock(earlierCycles, showEarlier, ctx) {
  if (earlierCycles.length === 0) return '';
  const earlierBlocks = [];
  if (showEarlier) {
    for (const c of earlierCycles) earlierBlocks.push(renderCycleBlock(c, ctx));
  }
  const icon = showEarlier ? '▼' : '▶';
  const label = showEarlier ? '收起' : '展开';
  return `<button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('earlierCycles')">
      <span>${icon} 更早的周期 · ${earlierCycles.length} 个</span>
      <span class="secondary-text">${label}</span>
    </button>
    ${earlierBlocks.join('')}`;
}

/** 渲染工序树列表视图主容器。 */
function renderNodeTreeListContainer(treeData) {
  const { proj, selectedNode, stages, cycles, filterActive } = treeData;
  const currentCycle = cycles[0];
  const earlierCycles = cycles.slice(1);
  const earlierMatched = filterActive && earlierCyclesHaveMatch(earlierCycles, stages, proj.nodes);
  const showEarlierCycles = earlierMatched || Boolean(AppState.collapseState?.earlierCycles);
  const listedCycles = [currentCycle];
  if (showEarlierCycles) {
    for (const ec of earlierCycles) listedCycles.push(ec);
  }
  const assigneeWidth = assigneeColumnPx(shownAssigneeNames(proj, listedCycles, stages, filterActive));
  const ctx = { proj, stages, selectedNode, filterActive };

  const currentBlockHtml = currentCycle ? renderCycleBlock(currentCycle, ctx) : '';
  const earlierHtml = renderEarlierCyclesBlock(earlierCycles, showEarlierCycles, ctx);

  return `<div class="tree-list-container" id="tree-list-scroll-container" style="--tree-assignee-width:${assigneeWidth}px">
    ${currentBlockHtml}
    ${earlierHtml}
  </div>`;
}

/** 计算当前周期关联的工序阶段列表。 */
function getCurrentCycleStages(stages, currentCycle) {
  const currentStages = [];
  for (const st of stages) {
    if (!currentCycle?.stageIds || currentCycle.stageIds.includes(st.id)) {
      currentStages.push(st);
    }
  }
  return currentStages;
}

/** 构造折线图当前周期所需的数据对象。 */
function buildGraphProjectData(proj, stages, currentCycle) {
  const currentStages = getCurrentCycleStages(stages, currentCycle);
  const currentNodeIds = new Set();
  for (const st of currentStages) {
    for (const nid of st.nodeIds) currentNodeIds.add(nid);
  }
  const currentNodes = [];
  for (const n of proj.nodes) {
    if (currentNodeIds.has(n.id)) currentNodes.push(n);
  }
  return { currentCycleProj: Object.assign({}, proj, { nodes: currentNodes }), currentStages };
}

/** 获取工序节点树渲染所需的阶段与周期默认列表。 */
function resolveNodeTreeCyclesAndStages(proj) {
  const defaultStageNodeIds = [];
  for (const n of proj.nodes) defaultStageNodeIds.push(n.id);
  const stages = proj.stages || [{ id: 'default-stage', name: '默认阶段', nodeIds: defaultStageNodeIds, period: '当前周期' }];
  const defaultCycleStageIds = [];
  for (const s of stages) defaultCycleStageIds.push(s.id);
  const cycles = proj.cycles || [{ id: 'default-cycle', name: proj.currentCycle || '默认周期', period: '当前周期', statusLabel: '当前周期', stageIds: defaultCycleStageIds }];
  return { stages, cycles };
}

/** 重写 P03 工序节点树主体渲染：列表支持收起折叠，折线图只画当前周期。 */
function renderNodeTreeBodyContent(proj, selectedNode) {
  const { stages, cycles } = resolveNodeTreeCyclesAndStages(proj);
  const filterActive = hasActiveNodeTreeFilter();

  if (AppState.nodeTreeFilter.viewMode === 'list') {
    return renderNodeTreeListContainer({ proj, selectedNode, stages, cycles, filterActive });
  }

  const { currentCycleProj, currentStages } = buildGraphProjectData(proj, stages, cycles[0]);
  return renderProcessGraph(currentCycleProj, selectedNode, currentStages);
}

/** 项目切换全局钩子函数：保留视图模式，重置折叠状态并按真实数据重绘。 */
function handleSwitchProject(projectId) {
  const keepViewMode = AppState.nodeTreeFilter?.viewMode || 'linegraph';
  AppState.questionSearch = '';
  if (window._prevSwitchProject) window._prevSwitchProject(projectId);
  if (!AppState.nodeTreeFilter) return;
  AppState.nodeTreeFilter.viewMode = keepViewMode;
  window.resetProjectCollapseState(projectId);
  renderCurrentView();
}

/** 包装工序节点树视图，补齐顶栏主标题容器。 */
function renderNodeTreeViewWithTitle() {
  const html = window._origRenderNodeTreeView ? window._origRenderNodeTreeView() : '';
  if (html.includes('empty-state-card')) return html;
  return `<div style="display:flex; flex-direction:column; gap:12px;"><div class="page-title-row"><h1 class="page-title">工序节点树</h1></div>${html}</div>`;
}

if (typeof window !== 'undefined') {
  window.sliceListWithMore = sliceListWithMore;
  window.handleQuestionSearchInput = handleQuestionSearchInput;
  window.toggleCycleExpand = toggleCycleExpand;
  window.toggleStageExpand = toggleStageExpand;
  window.renderNodeTreeBodyContent = renderNodeTreeBodyContent;

  window._prevSwitchProject = window.switchProject;
  window.switchProject = handleSwitchProject;

  window._origRenderNodeTreeView = window.renderNodeTreeView;
  window.renderNodeTreeView = renderNodeTreeViewWithTitle;
}
