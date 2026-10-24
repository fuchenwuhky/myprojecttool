/**
 * P03 工序节点树：折线图与四级树列表、筛选、局部刷新与节点摘要抽屉。
 */

/** 判断节点是否满足角色、状态、时间与关键字筛选；全部通过才显示。 */
function isNodeMatched(node) {
  const filter = AppState.nodeTreeFilter;
  if (filter.role !== 'all' && node.role !== filter.role) return false;
  if (filter.status !== 'all' && node.status !== filter.status) return false;
  if (!matchTimeFilter(node.period || '', filter.time)) return false;
  if (!filter.search) return true;
  const query = filter.search.toLowerCase().trim();
  return [node.title, node.id, node.roleName, node.assignee]
    .some(/** 任一字段包含关键字即命中。 */ (value) => String(value || '').toLowerCase().includes(query));
}

/** 时间筛选：今天/本周/更早按节点周期字符串判断；未知周期不冒充命中。 */
function matchTimeFilter(period, time) {
  if (time === 'all') return true;
  const today = new Date().toISOString().slice(0, 10);
  if (time === 'today') return period.slice(0, 10) === today;
  if (time === 'week') return period.slice(0, 7) === today.slice(0, 7);
  if (time === 'earlier') return period !== '' && period.slice(0, 10) < today;
  return true;
}

/** 渲染节点树页：左侧工具栏与主体，右侧摘要抽屉。 */
function renderNodeTreeView() {
  const proj = getProject();
  if (proj.nodes.length === 0) return renderNodeTreeEmpty();
  const selected = proj.nodes.find(/** 找当前选中节点。 */ (node) => node.id === AppState.nodeTreeSelectedId);
  return `
    <div class="nodetree-layout">
      <div class="nodetree-tree-pane" style="display:flex; flex-direction:column; gap:12px; overflow:hidden;">
        ${renderNodeTreeToolbar()}
        <div id="nodetree-body-area" style="flex:1; display:flex; flex-direction:column; overflow:hidden;">
          ${renderNodeTreeBodyContent(proj, selected)}
        </div>
      </div>
      <aside class="nodetree-drawer-pane" id="nodetree-drawer-pane" aria-label="所选任务详情" ${selected ? '' : 'hidden'}>
        ${renderNodeSummaryDrawer(selected)}
      </aside>
    </div>
  `;
}

/** 节点树空态：说明尚未登记节点并提供返回工作台入口。 */
function renderNodeTreeEmpty() {
  return `
    <div class="empty-state-card">
      <h2>工序折线图暂无数据</h2>
      <p>当前项目还没有工序节点，无法绘制折线图或四级树。</p>
      <button class="btn-secondary" onclick="navigateTo('workbench')">返回工作台</button>
    </div>
  `;
}

/** 工具栏：搜索、角色/状态/时间筛选与视图切换；该区域不随主体局部刷新重建。 */
function renderNodeTreeToolbar() {
  const filter = AppState.nodeTreeFilter;
  const roleOptions = [['all', '全部角色'], ['planner', '计划方'], ['backend', '后端'], ['frontend', '前端']];
  const statusOptions = [['all', '全部状态'], ['completed', '已验收'], ['in_progress', '进行中'], ['pending', '未开始']];
  const timeOptions = [['all', '全部时间'], ['today', '今天'], ['week', '本周'], ['earlier', '更早工序']];
  return `
    <div class="linegraph-toolbar" id="linegraph-toolbar-area">
      <div class="tree-filter-bar">
        <input type="search" id="nodetree-search-input" aria-label="搜索任务" placeholder="搜索任务或负责人"
          value="${escapeHtml(filter.search)}" oninput="handleNodeTreeSearch(this.value)">
        ${renderFilterSelect('nodetree-role-filter', roleOptions, filter.role, 'handleNodeTreeRoleFilter')}
        ${renderFilterSelect('nodetree-status-filter', statusOptions, filter.status, 'handleNodeTreeStatusFilter')}
        ${renderFilterSelect('nodetree-time-filter', timeOptions, filter.time, 'handleNodeTreeTimeFilter')}
        ${renderViewModeSwitch(filter.viewMode)}
      </div>
    </div>
  `;
}

/** 生成一个筛选下拉；选项值直接转义，不使用外部输入拼接属性。 */
function renderFilterSelect(id, options, current, handler) {
  const items = options.map(/** 生成一个选项。 */ (entry) => {
    const selected = entry[0] === current ? 'selected' : '';
    return `<option value="${escapeHtml(entry[0])}" ${selected}>${escapeHtml(entry[1])}</option>`;
  }).join('');
  return `<select id="${id}" onchange="${handler}(this.value)">${items}</select>`;
}

/** 折线图 / 树列表切换按钮。 */
function renderViewModeSwitch(mode) {
  const active = 'background:var(--text-main); color:#FFFFFF;';
  const idle = 'background:#FFFFFF;';
  return `
    <div style="display:inline-flex; border:1px solid var(--border-subtle); border-radius:6px; overflow:hidden; margin-left:4px;">
      <button class="btn-subtle" style="padding:4px 12px; font-size:12px; border:none; ${mode !== 'list' ? active : idle}"
        onclick="setNodeTreeViewMode('linegraph')">折线图</button>
      <button class="btn-subtle" style="padding:4px 12px; font-size:12px; border:none; ${mode === 'list' ? active : idle}"
        onclick="setNodeTreeViewMode('list')">树列表</button>
    </div>
  `;
}

/** 主体内容：树列表模式渲染四级层级，否则渲染折线图。 */
function renderNodeTreeBodyContent(proj, selectedNode) {
  if (AppState.nodeTreeFilter.viewMode === 'list') return renderTreeList(proj, selectedNode);
  const stages = proj.stages.length > 0 ? proj.stages : [defaultStage(proj)];
  return renderProcessGraph(proj, selectedNode, stages);
}

/** 节点没有阶段配置时使用的默认阶段，仅覆盖现有节点。 */
function defaultStage(proj) {
  return { id: 'default-stage', name: '默认阶段', nodeIds: proj.nodes.map(/** 取节点编号。 */ (node) => node.id), period: '当前周期' };
}

/** 节点没有周期配置时使用的默认周期，仅覆盖现有阶段。 */
function defaultCycles(proj, stages) {
  if (proj.cycles.length > 0) return proj.cycles;
  return [{
    id: 'default-cycle', name: proj.currentCycle || '默认周期', period: '当前周期',
    statusLabel: '当前周期', stageIds: stages.map(/** 取阶段编号。 */ (stage) => stage.id)
  }];
}

/** 四级树列表：项目 → 周期 → 阶段 → 节点。 */
function renderTreeList(proj, selectedNode) {
  const stages = proj.stages.length > 0 ? proj.stages : [defaultStage(proj)];
  const expanded = AppState.nodeTreeFilter.expandedProjects[proj.id] !== false;
  return `
    <div class="tree-list-container" id="tree-list-scroll-container">
      <div class="tree-project-root">
        ${renderTreeProjectHeader(proj, expanded)}
        ${expanded ? defaultCycles(proj, stages).map(/** 渲染一个周期。 */ (cycle) => renderTreeCycle(proj, stages, cycle, selectedNode)).join('') : ''}
      </div>
    </div>
  `;
}

/** 第一级：项目根条，点击折叠或展开周期。 */
function renderTreeProjectHeader(proj, expanded) {
  return `
    <div class="tree-project-header" onclick="toggleProjectExpand('${escapeHtml(proj.id)}')">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="font-size:11px;">${expanded ? '▼' : '▶'}</span>
        <span><strong>项目: ${escapeHtml(proj.name)}</strong></span>
        <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(proj.rootPath || '未提供目录')})</span>
      </div>
      <span class="badge badge-status-success">${proj.status === 'active' ? '活跃工程' : '未打开'}</span>
    </div>
  `;
}

/** 第二级：周期条与所属阶段。 */
function renderTreeCycle(proj, stages, cycle, selectedNode) {
  const expanded = AppState.nodeTreeFilter.expandedCycles[cycle.id] !== false;
  const cycleStages = stages.filter(/** 只取本周期阶段。 */ (stage) => !cycle.stageIds || cycle.stageIds.includes(stage.id));
  return `
    <div class="tree-cycle-group">
      <div class="tree-cycle-header" onclick="toggleCycleExpand('${escapeHtml(cycle.id)}')">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:10px;">${expanded ? '▼' : '▶'}</span>
          <span><strong>周期: ${escapeHtml(cycle.name)}</strong></span>
          <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(cycle.period || '未提供')})</span>
        </div>
        <span class="badge badge-status-present">${escapeHtml(cycle.statusLabel || '当前周期')}</span>
      </div>
      ${expanded ? cycleStages.map(/** 渲染一个阶段。 */ (stage) => renderTreeStage(proj, stage, selectedNode)).join('') : ''}
    </div>
  `;
}

/** 第三级：阶段条与筛选后的节点。 */
function renderTreeStage(proj, stage, selectedNode) {
  const expanded = AppState.nodeTreeFilter.expandedStages[stage.id] !== false;
  const nodes = proj.nodes
    .filter(/** 只取本阶段节点。 */ (node) => stage.nodeIds.includes(node.id))
    .filter(isNodeMatched);
  return `
    <div class="tree-stage-group">
      <div class="tree-stage-header" onclick="toggleStageExpand('${escapeHtml(stage.id)}')">
        <div style="display:flex; align-items:center; gap:6px;">
          <span style="font-size:10px;">${expanded ? '▼' : '▶'}</span>
          <span><strong>阶段: ${escapeHtml(stage.name)}</strong></span>
          <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(stage.period || '未提供')})</span>
        </div>
        <span class="badge ${stage.status === 'in_progress' ? 'badge-status-present' : 'badge-status-future'}">
          ${escapeHtml(stage.statusLabel || '进行中')} · 包含 ${nodes.length} 项
        </span>
      </div>
      ${expanded ? renderTreeNodes(nodes, selectedNode) : ''}
    </div>
  `;
}

/** 第四级：节点条目；筛选后为空时给出说明。 */
function renderTreeNodes(nodes, selectedNode) {
  if (nodes.length === 0) {
    return '<div class="tree-stage-nodes"><div style="padding:8px 12px; color:var(--text-muted); font-size:12px;">(当前筛选条件下无工序节点)</div></div>';
  }
  return `<div class="tree-stage-nodes">${nodes.map(/** 渲染一个节点。 */ (node) => renderTreeNodeItem(node, selectedNode)).join('')}</div>`;
}

/** 单个树节点条目：标题、状态与负责人。 */
function renderTreeNodeItem(node, selectedNode) {
  const selected = node.id === selectedNode?.id ? 'selected' : '';
  return `
    <div class="tree-node-item ${selected}" id="tree-node-${escapeHtml(node.id)}" onclick="selectNodeInTree('${escapeHtml(node.id)}')">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="font-weight:600; font-size:15px; color:var(--text-main);">${escapeHtml(node.title)}</span>
      </div>
      <div style="display:flex; align-items:center; gap:8px;">
        ${renderNodeStatusBadge(node.status)}
        <span style="font-size:11px; color:var(--text-dim);">${escapeHtml(node.assignee || '未登记负责人')}</span>
      </div>
    </div>
  `;
}

/** 节点状态徽章：已完成、进行中、未开始三态；未知状态按未开始显示。 */
function renderNodeStatusBadge(status) {
  if (status === 'completed') return '<span class="badge badge-status-past">✓ 已验收</span>';
  if (status === 'in_progress') return '<span class="badge badge-status-present">▶ 进行中</span>';
  return '<span class="badge badge-status-future">○ 未开始</span>';
}

/** 取字段值；空值显示占位文字，避免把缺失写成真实内容。 */
function c02TextOr(value, fallback) {
  return value || fallback;
}

/** 右侧摘要抽屉：状态、标题、负责人、计划时间与输入输出摘要。 */
function renderNodeSummaryDrawer(selectedNode) {
  if (!selectedNode) return '';
  const timeline = selectedNode.timeline || {};
  const summary = selectedNode.summary || {};
  const owner = c02TextOr(selectedNode.assignee, '未登记') + ' · ' + c02TextOr(selectedNode.roleName, '角色未登记');
  const planButton = selectedNode.relatedPlanId
    ? `<button class="btn-secondary" onclick="navigateTo('plans', { planId: '${escapeHtml(selectedNode.relatedPlanId)}' })">查看关联计划书</button>` : '';
  return `
    <div class="drawer-heading">
      <span class="quiet-status">${nodeStatus(selectedNode)}</span>
      <button class="btn-subtle" onclick="closeNodeDrawer()">收起详情</button>
    </div>
    <h2 class="drawer-title">${escapeHtml(selectedNode.title)}</h2>
    <dl class="drawer-fields">
      <dt>负责人</dt><dd>${escapeHtml(owner)}</dd>
      <dt>计划时间</dt><dd>${escapeHtml(c02TextOr(timeline.planStart, '未提供'))}<br>至 ${escapeHtml(c02TextOr(timeline.planEnd, '未提供'))}</dd>
      <dt>收到什么</dt><dd>${escapeHtml(c02TextOr(summary.received, '未登记'))}</dd>
      <dt>交付什么</dt><dd>${escapeHtml(c02TextOr(summary.delivered, '未登记'))}</dd>
    </dl>
    <div class="drawer-actions">
      <button class="btn-primary" onclick="navigateTo('node-detail', { nodeId: '${escapeHtml(selectedNode.id)}' })">查看完整详情 →</button>
      ${planButton}
    </div>
  `;
}

/** 局部刷新主体与抽屉，不重建工具栏，保持搜索框焦点与输入法状态。 */
function updateNodeTreeBody() {
  const bodyArea = document.getElementById('nodetree-body-area');
  const drawer = document.getElementById('nodetree-drawer-pane');
  if (!bodyArea) return;
  const proj = getProject();
  const selected = proj.nodes.find(/** 找当前选中节点。 */ (node) => node.id === AppState.nodeTreeSelectedId);
  bodyArea.innerHTML = renderNodeTreeBodyContent(proj, selected);
  if (drawer) {
    drawer.hidden = !selected;
    drawer.innerHTML = renderNodeSummaryDrawer(selected);
  }
}

/** 折叠或展开项目根条。 */
function toggleProjectExpand(projId) {
  const map = AppState.nodeTreeFilter.expandedProjects;
  map[projId] = map[projId] === false;
  updateNodeTreeBody();
}

/** 折叠或展开周期分支。 */
function toggleCycleExpand(cycleId) {
  const map = AppState.nodeTreeFilter.expandedCycles;
  map[cycleId] = map[cycleId] === false;
  updateNodeTreeBody();
}

/** 折叠或展开阶段文件夹。 */
function toggleStageExpand(stageId) {
  const map = AppState.nodeTreeFilter.expandedStages;
  map[stageId] = map[stageId] === false;
  updateNodeTreeBody();
}

/** 切换折线图与树列表；整页重绘以同步工具栏按钮状态。 */
function setNodeTreeViewMode(mode) {
  AppState.nodeTreeFilter.viewMode = mode;
  renderCurrentView();
}

/** 搜索输入：只刷新主体，不重建输入框。 */
function handleNodeTreeSearch(value) {
  AppState.nodeTreeFilter.search = value;
  updateNodeTreeBody();
}

/** 角色筛选变化。 */
function handleNodeTreeRoleFilter(role) {
  AppState.nodeTreeFilter.role = role;
  updateNodeTreeBody();
}

/** 状态筛选变化。 */
function handleNodeTreeStatusFilter(status) {
  AppState.nodeTreeFilter.status = status;
  updateNodeTreeBody();
}

/** 时间筛选变化。 */
function handleNodeTreeTimeFilter(time) {
  AppState.nodeTreeFilter.time = time;
  updateNodeTreeBody();
}

/** 点击节点：同步选中态、抽屉与折线图高亮，不重置列表滚动位置。 */
function selectNodeInTree(nodeId) {
  const proj = getProject();
  const node = proj.nodes.find(/** 找目标节点。 */ (item) => item.id === nodeId);
  if (!node) return;
  AppState.currentNodeId = nodeId;
  AppState.nodeTreeSelectedId = nodeId;
  highlightTreeNode(nodeId);
  highlightGraphNode(nodeId);
  updateNodeDrawer(node);
}

/** 树列表选中态：移除旧高亮并让目标条目滚入可视区。 */
function highlightTreeNode(nodeId) {
  document.querySelectorAll('.tree-node-item').forEach(/** 清除旧高亮。 */ (element) => element.classList.remove('selected'));
  const target = document.getElementById(`tree-node-${nodeId}`);
  if (!target) return;
  target.classList.add('selected');
  target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/** 折线图高亮：圆点与挂接卡片同步选中，并保证卡片落在可视横向范围内。 */
function highlightGraphNode(nodeId) {
  document.querySelectorAll('.line-node-dot, .line-node-card').forEach(/** 清除旧高亮。 */ (element) => element.classList.remove('selected'));
  const dot = document.getElementById(`line-dot-${nodeId}`);
  if (dot) dot.classList.add('selected');
  const card = document.getElementById(`line-card-${nodeId}`);
  if (card) {
    card.classList.add('selected');
    scrollCardIntoGraph(card);
  }
}

/** 把越出折线图画布左右边缘的节点卡片横向滚回可视区。 */
function scrollCardIntoGraph(card) {
  const graph = card.closest('.linegraph-container');
  if (!graph) return;
  const cardRect = card.getBoundingClientRect();
  const graphRect = graph.getBoundingClientRect();
  if (cardRect.right > graphRect.right) graph.scrollLeft += cardRect.right - graphRect.right + 12;
  if (cardRect.left < graphRect.left) graph.scrollLeft -= graphRect.left - cardRect.left + 12;
}

/** 刷新右侧摘要抽屉；节点为空时收起。 */
function updateNodeDrawer(node) {
  const drawer = document.getElementById('nodetree-drawer-pane');
  if (!drawer) return;
  drawer.hidden = !node;
  drawer.innerHTML = renderNodeSummaryDrawer(node);
}
