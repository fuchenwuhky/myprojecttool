/**
 * C02 前端页面草案 - 项目选择首屏与工作台看板视图
 * 包含多项目空间切换展示、卡片网格以及角色泳道看板与当前任务摘要。
 */

/** 渲染单个项目选择卡片。 */
function renderSingleProjectCard(p, isCurrent) {
  const activeClass = isCurrent ? 'active-project' : '';
  const statusBadge = p.status === 'active' ? 'badge-status-success' : 'badge-status-past';
  const statusText = p.status === 'active' ? '活跃项目' : '空闲中';
  return `<div class="project-select-card ${activeClass}" onclick="switchProject('${p.id}'); navigateTo('workbench');">
    <div class="project-card-top">
      <div>
        <div class="badge ${statusBadge}">● ${statusText}</div>
        <h2 class="project-card-title" style="margin-top:6px;">${escapeHtml(p.name)}</h2>
        <div class="project-card-path">${escapeHtml(p.rootPath)}</div>
      </div>
    </div>
    <div class="project-card-footer">
      <span>${escapeHtml(p.currentCycle)}</span>
      <span>${escapeHtml(p.lastOpened)}</span>
    </div>
  </div>`;
}

/** 渲染项目选择页的卡片网格列表。 */
function renderProjectCardsGrid(projKeys) {
  const cards = [];
  for (const k of projKeys) {
    const p = MOCK_PROJECTS[k];
    const isCurrent = p.id === AppState.currentProjectId;
    cards.push(renderSingleProjectCard(p, isCurrent));
  }
  const errorCard = `<div class="project-select-card project-card-error" onclick="switchProject('proj-broken')">
    <div class="project-card-top">
      <div>
        <div class="badge badge-status-error">✕ 目录不可读</div>
        <h2 class="project-card-title" style="margin-top:6px;">broken-path-project</h2>
        <div class="project-card-path">E:/non-existent-drive/project</div>
      </div>
    </div>
    <div class="project-card-footer">
      <span style="color:var(--status-error);">找不到磁盘或无权限</span>
      <span>点击查看提示</span>
    </div>
  </div>`;
  return `<div class="project-cards-grid">${cards.join('')}${errorCard}</div>`;
}

/** 渲染项目选择页无工程登记时的空态占位区块。 */
function renderProjectSelectEmptyState() {
  return `<div class="view-project-select">
    <div class="page-title-row">
      <div><h1 class="page-title">项目选择</h1></div>
      <button class="btn-primary" onclick="showRegisterProjectModal()">+ 登记新项目</button>
    </div>
    <div class="empty-state-card">
      <h2>暂无登记项目</h2>
      <p>当前未配置任何已登记工程目录，请点击上方“登记新项目”或通过下方模拟器打开本地文件夹。</p>
      <div style="display:flex; justify-content:center; gap:10px;">
        <button class="btn-primary" onclick="simulateOpenFolder()">打开本地文件夹 (【演示】)</button>
        <button class="btn-subtle" onclick="setScenario('normal')">恢复演示示例</button>
      </div>
    </div>
  </div>`;
}

/** 渲染首屏项目选择视图 (P01)。 */
function renderProjectSelectView() {
  if (AppState.scenario === 'empty') return renderProjectSelectEmptyState();
  const projKeys = Object.keys(MOCK_PROJECTS);
  const gridHtml = renderProjectCardsGrid(projKeys);

  return `<div class="view-project-select">
    <div class="page-title-row">
      <div><h1 class="page-title">项目选择</h1></div>
      <button class="btn-primary" onclick="showRegisterProjectModal()">+ 登记新项目</button>
    </div>
    ${gridHtml}
    <div class="project-quick-actions">
      <div class="action-box" onclick="simulateOpenFolder()">
        <div style="font-weight:600; color:var(--text-main);">打开本地文件夹（演示）</div>
      </div>
      <div class="action-box" onclick="showRegisterProjectModal()">
        <div style="font-weight:600; color:var(--text-main);">手动登记项目</div>
      </div>
    </div>
  </div>`;
}

/** 渲染泳道看板中的单个工序卡片。 */
function renderKanbanNodeCard(node) {
  return `<button class="node-card bucket-${escapeHtml(node.timeBucket)} ${node.isCurrent ? 'current-focus' : ''}"
      onclick="navigateTo('nodetree', { nodeId: '${node.id}' })" title="${escapeHtml(node.title)}">
    <span class="node-card-header">
      <span class="quiet-status">${nodeStatus(node)}</span>
      <span class="focus-label">${node.isCurrent ? '当前任务' : ''}</span>
    </span>
    <span class="node-card-title">${escapeHtml(node.title)}</span>
    <span class="node-card-meta"><span>${escapeHtml(node.assignee)}</span><span>查看 →</span></span>
  </button>`;
}

/** 寻找指定角色的当前重点工序节点（每个角色仅保留当前一条）。 */
function findCurrentRoleNode(nodes, role) {
  let target = null;
  for (const n of nodes) {
    if (n.role === role) {
      if (n.isCurrent) return n;
      if (n.status === 'in_progress' && !target) target = n;
      else if (!target) target = n;
    }
  }
  return target;
}

/** 渲染多角色并排的任务进展泳道列表（每个角色仅展示当前一条任务）。 */
function renderKanbanLanes(roles, proj) {
  const lanes = [];
  for (const [role, name] of roles) {
    const node = findCurrentRoleNode(proj.nodes, role);
    const nodeCard = node ? renderKanbanNodeCard(node) : '';
    lanes.push(`<div class="kanban-lane">
      <div class="lane-header"><h3 class="lane-title">${escapeHtml(name)}</h3></div>
      <div class="lane-node-list">${nodeCard}</div>
    </div>`);
  }
  return lanes.join('');
}

/** 渲染工作台底部当前任务卡片与待核对记录操作摘要（超 5 条出其余到消息页看）。 */
function renderWorkbenchBottom(currentNode, pendingRecords) {
  const pendingItems = [];
  for (const rec of pendingRecords) {
    pendingItems.push(`<div class="pending-action-item">
      <strong class="summary-lead">${escapeHtml(recordSummary(rec))}</strong>
      <span class="secondary-text">${escapeHtml(rec.type)} · ${escapeHtml(shortDate(rec.occurredAt))}</span>
      <button class="btn-subtle section-action" onclick="AppState.rawRecordsTab='pending'; navigateTo('raw-records')">查看并确认 →</button>
    </div>`);
  }

  const totalCount = pendingItems.length;
  const visible = pendingItems.slice(0, 5);
  const extraLink = totalCount > 5 ? '<div style="margin-top:8px;"><button type="button" class="text-link" onclick="navigateTo(\'questions\')">其余到消息页看 →</button></div>' : '';
  const pendingContent = visible.length ? `${visible.join('')}${extraLink}` : '<p class="secondary-text">暂无待核对记录。</p>';

  return `<div class="workbench-bottom-grid">
    <section class="summary-card-block">
      <h2 class="block-title">当前任务</h2>
      <strong class="summary-lead">${escapeHtml(currentNode.title)}</strong>
      <div class="summary-field-list">
        <div class="summary-field-row"><span class="field-name">负责人</span><span>${escapeHtml(currentNode.assignee)}</span></div>
        <div class="summary-field-row"><span class="field-name">计划完成</span><span>${escapeHtml(currentNode.timeline.planEnd)}</span></div>
      </div>
      <button class="btn-subtle section-action" onclick="navigateTo('node-detail', { nodeId: '${currentNode.id}' })">查看任务详情 →</button>
    </section>
    <section class="summary-card-block">
      <h2 class="block-title"><span>等你确认</span><span class="quiet-status pending">${pendingRecords.length} 项待处理</span></h2>
      ${pendingContent}
    </section>
  </div>`;
}

/** 渲染工作台看板视图 (P02)。 */
function renderWorkbenchView() {
  const proj = getProject();
  if (AppState.scenario === 'empty' || proj.nodes.length === 0) {
    return `<div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
      <h2 style="font-size:18px; color:var(--text-main);">尚未登记工序节点</h2>
      <p style="color:var(--text-muted); max-width:440px; margin:8px auto 20px auto; font-size:13px;">
        当前项目还没有创建工序节点。您可以按照目录规范在 <code>.c01/nodes.json</code> 放置初始规划，或通过工作计划书自动生成。
      </p>
      <button class="btn-primary" onclick="setScenario('normal')">恢复示例节点</button>
    </div>`;
  }

  const roleMap = new Map();
  for (const n of proj.nodes) roleMap.set(n.role, n.roleName);
  let currentNode = proj.nodes[0];
  for (const n of proj.nodes) if (n.isCurrent) { currentNode = n; break; }
  const pendingRecords = [];
  for (const r of proj.rawRecords) if (r.status === 'pending') pendingRecords.push(r);

  const lanesHtml = renderKanbanLanes(Array.from(roleMap.entries()), proj);
  const bottomHtml = renderWorkbenchBottom(currentNode, pendingRecords);

  return `<div style="display:flex; flex-direction:column; gap:28px;">
    <div class="workbench-header-strip">
      <div>
        <h1 class="page-title">工作台看板</h1>
        <p class="page-desc">${escapeHtml(proj.currentStage)}</p>
      </div>
      <span class="secondary-text">更新于 ${escapeHtml(shortDate(proj.collectorStatus.lastHeartbeat))}</span>
    </div>
    <div class="kanban-board-wrapper">
      <div class="kanban-board-header">
        <div><h2 class="block-title">任务进展</h2></div>
        <div class="kanban-legend"><span>✓ 已完成</span><span>▶ 进行中</span><span>○ 未开始</span></div>
      </div>
      <div class="kanban-lanes">${lanesHtml}</div>
    </div>
    ${bottomHtml}
  </div>`;
}

/** 格式化日期为 YYYY-MM-DD 本地字符串。 */
function formatLocalDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 解析工序工期为起始与截止日期。 */
function parseNodePeriodDates(period) {
  if (!period) return { start: '', end: '' };
  const rawParts = String(period).split('~');
  const start = rawParts[0] ? rawParts[0].trim() : '';
  const end = rawParts[1] ? rawParts[1].trim() : start;
  return { start, end };
}

/** 计算当前周一与周日的日期区间。 */
function getWeekRange() {
  const now = new Date();
  const day = now.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  const mon = new Date(now);
  mon.setDate(now.getDate() + diff);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return { monStr: formatLocalDate(mon), sunStr: formatLocalDate(sun) };
}

/** 校验节点时间是否落在指定周区间。 */
function checkNodeInWeekScope(start, end, weekOffset) {
  const range = typeof getCalculatedWeekRange === 'function'
    ? getCalculatedWeekRange(weekOffset)
    : { start: '2026-10-19', end: '2026-10-25' };
  return end >= range.start && start <= range.end;
}

/** 校验节点时间是否落在指定月区间。 */
function checkNodeInMonthScope(start, end, monthOffset) {
  const range = typeof getCalculatedMonthRange === 'function'
    ? getCalculatedMonthRange(monthOffset)
    : { ym: '2026-10' };
  return start.slice(0, 7) <= range.ym && end.slice(0, 7) >= range.ym;
}

/** 校验节点时间是否覆盖今天。 */
function checkNodeInTodayScope(start, end) {
  return start <= '2026-10-25' && '2026-10-25' <= end;
}

/** 校验节点时间范围是否匹配过滤条件。 */
function matchesNodeTime(period, timeFilter) {
  if (timeFilter === 'all') return true;
  const { start, end } = parseNodePeriodDates(period);
  if (!start) return true;
  if (timeFilter === 'today') return checkNodeInTodayScope(start, end);
  const state = typeof getTimeScopeState === 'function' ? getTimeScopeState() : {};
  const wOff = state.nodetreeWeekOffset || 0;
  const mOff = state.nodetreeMonthOffset || 0;
  if (timeFilter === 'week') return checkNodeInWeekScope(start, end, wOff);
  if (timeFilter === 'month') return checkNodeInMonthScope(start, end, mOff);
  return timeFilter === 'earlier' ? end < '2026-10-19' : true;
}

/** 校验节点名称、编号、角色或负责人是否包含检索关键字。 */
function matchesNodeSearch(n, search) {
  if (!search) return true;
  const q = search.toLowerCase().trim();
  if (n.title.toLowerCase().includes(q)) return true;
  if (n.id.toLowerCase().includes(q)) return true;
  if (n.roleName && n.roleName.toLowerCase().includes(q)) return true;
  if (n.assignee && n.assignee.toLowerCase().includes(q)) return true;
  return false;
}

/** 校验节点状态是否匹配所选筛选值。 */
function matchesNodeStatus(n, statusFilter) {
  if (statusFilter === 'all') return true;
  const sText = window.getNodeStatusText ? window.getNodeStatusText(n) : n.status;
  const statusLabels = {
    pending: '未开始',
    in_progress: '进行中',
    completed_unaccepted: '完成待验收',
    accepted: '已验收',
    blocked: '受阻',
    confirming: '待确认'
  };
  const expected = statusLabels[statusFilter];
  if (expected) return sText === expected;
  if (statusFilter === 'completed') return sText === '已验收' || sText === '完成待验收';
  return n.status === statusFilter;
}

/** 判断单项工序节点是否符合当前页面多维筛选条件。 */
function isNodeMatched(n) {
  const filter = AppState.nodeTreeFilter;
  if (filter.role !== 'all' && n.role !== filter.role) return false;
  if (!matchesNodeStatus(n, filter.status)) return false;
  if (filter.viewMode === 'list' && n.isEarlierCycle) {
    // 树列表模式下展开更早周期时保留展示
  } else if (!matchesNodeTime(n.period, filter.time)) {
    return false;
  }
  return matchesNodeSearch(n, filter.search);
}
