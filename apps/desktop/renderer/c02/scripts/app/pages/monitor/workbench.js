/**
 * P02 工作台看板：角色泳道、当前任务与待核对提醒；数据全部来自当前项目。
 */

/** 渲染工作台：没有节点时显示空态，有节点时按角色泳道展示。 */
function renderWorkbenchView() {
  const proj = getProject();
  if (proj.nodes.length === 0) return renderWorkbenchEmpty();
  const current = proj.nodes.find(/** 找当前任务。 */ (node) => node.isCurrent) || proj.nodes[0];
  const pending = proj.rawRecords.filter(/** 只统计待核对记录。 */ (record) => record.status === 'pending');
  return `
    <div style="display:flex; flex-direction:column; gap:28px;">
      ${renderWorkbenchHeader(proj)}
      ${renderKanbanBoard(proj.nodes)}
      <div class="workbench-bottom-grid">
        ${renderCurrentTaskCard(current)}
        ${renderPendingCard(pending)}
      </div>
    </div>
  `;
}

/** 工作台空态：说明还没有工序节点，并指向计划与目录规范。 */
function renderWorkbenchEmpty() {
  return `
    <div class="empty-state-card">
      <h2>尚未登记工序节点</h2>
      <p>当前项目还没有工序节点。可以在 <code>.c01/nodes.json</code> 放置初始规划，或从计划生成节点。</p>
      <button class="btn-secondary" onclick="navigateTo('plans')">查看工作计划</button>
    </div>
  `;
}

/** 工作台头部：阶段说明与最近更新时间；缺失字段按未提供显示。 */
function renderWorkbenchHeader(proj) {
  const heartbeat = proj.collectorStatus && proj.collectorStatus.lastHeartbeat;
  const updated = heartbeat ? `更新于 ${shortDate(heartbeat)}` : '更新时间未提供';
  return `
    <div class="workbench-header-strip">
      <div>
        <h1 class="page-title">工作台看板</h1>
        <p class="page-desc">${escapeHtml(proj.currentStage || '当前阶段未登记')}</p>
      </div>
      <span class="secondary-text">${updated}</span>
    </div>
  `;
}

/** 角色泳道看板：同一角色的节点合成一列，角色顺序按节点出现顺序。 */
function renderKanbanBoard(nodes) {
  const roles = [...new Map(nodes.map(/** 汇总角色名。 */ (node) => [node.role, node.roleName])).entries()];
  return `
    <div class="kanban-board-wrapper">
      <div class="kanban-board-header">
        <div><h2 class="block-title">任务进展</h2></div>
        <div class="kanban-legend">
          <span>✓ 已完成</span><span>▶ 进行中</span><span>○ 未开始</span>
        </div>
      </div>
      <div class="kanban-lanes">${roles.map(/** 渲染一条泳道。 */ (entry) => renderKanbanLane(entry, nodes)).join('')}</div>
    </div>
  `;
}

/** 单条角色泳道：标题与属于该角色的节点卡片。 */
function renderKanbanLane(entry, nodes) {
  const [role, name] = entry;
  const laneNodes = nodes.filter(/** 只取本角色节点。 */ (node) => node.role === role);
  return `
    <div class="kanban-lane">
      <div class="lane-header"><h3 class="lane-title">${escapeHtml(name)}</h3></div>
      <div class="lane-node-list">${laneNodes.map(renderKanbanNodeCard).join('')}</div>
    </div>
  `;
}

/** 看板节点卡片：状态、当前标记、标题与负责人。 */
function renderKanbanNodeCard(node) {
  return `
    <button class="node-card bucket-${escapeHtml(node.timeBucket || 'future')} ${node.isCurrent ? 'current-focus' : ''}"
      onclick="navigateTo('nodetree', { nodeId: '${escapeHtml(node.id)}' })" title="${escapeHtml(node.title)}">
      <span class="node-card-header">
        <span class="quiet-status">${nodeStatus(node)}</span>
        <span class="focus-label">${node.isCurrent ? '当前任务' : ''}</span>
      </span>
      <span class="node-card-title">${escapeHtml(node.title)}</span>
      <span class="node-card-meta"><span>${escapeHtml(node.assignee || '未登记负责人')}</span><span>查看 →</span></span>
    </button>
  `;
}

/** 当前任务卡：负责人、计划完成时间与详情入口。 */
function renderCurrentTaskCard(node) {
  const timeline = node.timeline || {};
  return `
    <section class="summary-card-block">
      <h2 class="block-title">当前任务</h2>
      <strong class="summary-lead">${escapeHtml(node.title)}</strong>
      <div class="summary-field-list">
        <div class="summary-field-row"><span class="field-name">负责人</span><span>${escapeHtml(node.assignee || '未登记')}</span></div>
        <div class="summary-field-row"><span class="field-name">计划完成</span><span>${escapeHtml(timeline.planEnd || '未提供')}</span></div>
      </div>
      <button class="btn-subtle section-action" onclick="navigateTo('node-detail', { nodeId: '${escapeHtml(node.id)}' })">查看任务详情 →</button>
    </section>
  `;
}

/** 待核对卡：逐条列出待确认记录；没有记录时说明暂无。 */
function renderPendingCard(pending) {
  const items = pending.length > 0
    ? pending.map(renderPendingItem).join('')
    : '<p class="secondary-text">暂无待核对记录。</p>';
  return `
    <section class="summary-card-block">
      <h2 class="block-title"><span>等你确认</span><span class="quiet-status pending">${pending.length} 项待处理</span></h2>
      ${items}
    </section>
  `;
}

/** 单条待核对记录：摘要、类型与时间，以及确认入口。 */
function renderPendingItem(record) {
  return `
    <div class="pending-action-item">
      <strong class="summary-lead">${escapeHtml(recordSummary(record))}</strong>
      <span class="secondary-text">${escapeHtml(record.type)} · ${escapeHtml(shortDate(record.occurredAt))}</span>
      <button class="btn-subtle section-action" onclick="AppState.rawRecordsTab='pending'; navigateTo('raw-records')">查看并确认 →</button>
    </div>
  `;
}
