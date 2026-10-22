function nodeStatus(node) {
  if (node.status === 'completed') return '✓ 已完成';
  if (node.status === 'in_progress') return '▶ 进行中';
  return '○ 未开始';
}

function shortDate(value) {
  const text = String(value || '未提供');
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 16) : '未提供';
}

function recordSummary(record) {
  return record.displaySummary || record.content;
}

function closeNodeDrawer() {
  const previousId = AppState.nodeTreeSelectedId;
  AppState.nodeTreeSelectedId = null;
  const drawer = document.getElementById('nodetree-drawer-pane');
  if (drawer) { drawer.hidden = true; drawer.innerHTML = ''; }
  document.querySelectorAll('.line-node-card.selected, .line-node-dot.selected, .tree-node-item.selected')
    .forEach(el => el.classList.remove('selected'));
  document.getElementById(`line-card-${previousId}`)?.focus({ preventScroll: true });
}

function renderProcessGraph(proj, selectedNode, stages) {
  const positions = proj.nodes.map(n => n.graphPos || { x: 180, y: 185 });
  const minX = Math.min(...positions.map(p => p.x));
  const maxX = Math.max(...positions.map(p => p.x));
  const width = Math.max(900, stages.length * 440);
  const x = value => minX === maxX ? width / 2 : 160 + (value - minX) / (maxX - minX) * (width - 320);
  const y = value => 26 + value * 1.4;
  const height = Math.max(...positions.map(p => y(p.y))) + 150;
  const tracks = [...new Map(proj.nodes.map(n => [n.role, n])).values()];
  const lines = (proj.nodes.length > 1 ? proj.graphLines || [] : []).map(line => {
    const points = line.points.split(' ').map(point => {
      const [px, py] = point.split(',').map(Number);
      return `${x(px)},${y(py)}`;
    }).join(' ');
    const kind = ['future', 'branch'].includes(line.type) ? line.type : '';
    return `<polyline points="${points}" class="graph-polyline ${kind}" />`;
  }).join('');
  const stageLabels = stages.map((stage, index) => {
    const nodes = proj.nodes.filter(n => stage.nodeIds.includes(n.id));
    const left = index ? Math.min(...nodes.map(n => x(n.graphPos?.x || minX))) - 100 : 20;
    return `<div class="process-stage" style="left:${left / width * 100}%">${escapeHtml(stage.name.replace(/^阶段\s*[^:：]+[:：]\s*/, ''))}</div>`;
  }).join('');
  return `<div class="linegraph-container" id="linegraph-scroll-container" tabindex="0" aria-label="任务流转图，可横向滚动">
    <div class="linegraph-canvas" style="min-width:${width}px;height:${height}px">
      ${stageLabels}
      ${tracks.map(n => `<div class="role-track-guide" style="top:${y(n.graphPos?.y || 185)}px"><span class="role-track-label">${escapeHtml(n.roleName)}</span></div>`).join('')}
      <svg class="linegraph-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      ${proj.nodes.map((node, i) => renderProcessNode(node, selectedNode, { left: x(positions[i].x) / width * 100, top: y(positions[i].y) })).join('')}
    </div>
  </div>
  <div class="linegraph-legend-bar secondary-text"><span>实线：已推进</span><span>虚线：待推进</span><span>点线：并行任务</span></div>`;
}

function renderProcessNode(node, selectedNode, position) {
  const selected = node.id === selectedNode?.id;
  const matched = isNodeMatched(node);
  const classes = `${selected ? 'selected' : ''} ${matched ? '' : 'filtered-out'}`;
  const label = nodeStatus(node);
  return `<button class="line-node-dot ${classes}" id="line-dot-${escapeHtml(node.id)}"
      style="left:${position.left}%;top:${position.top}px" data-view-action="select-node" data-id="${escapeHtml(node.id)}"
      aria-label="查看${escapeHtml(node.title)}" ${matched ? '' : 'disabled'}>${label.slice(0, 1)}</button>
    <button class="line-node-card ${classes}" id="line-card-${escapeHtml(node.id)}"
      style="left:${position.left}%;top:${position.top + 24}px" data-view-action="select-node" data-id="${escapeHtml(node.id)}"
      ${matched ? '' : 'disabled'} title="${escapeHtml(node.title)}">
      <span class="process-node-title">${escapeHtml(node.title)}</span>
      <span class="quiet-status">${label}</span>
    </button>`;
}

function renderRecordRow(rec, proj) {
  const pending = rec.status === 'pending';
  const node = proj.nodes.find(n => n.id === rec.associatedNode);
  const locked = AppState.scenario === 'no_permission';
  const date = shortDate(rec.occurredAt);
  return `<tr data-record-id="${escapeHtml(rec.id)}">
    <td class="record-time"><span>${escapeHtml(date.split(' ')[0])}</span><span class="secondary-text">${escapeHtml(date.split(' ')[1] || '发生时间未知')}</span></td>
    <td><strong class="record-summary">${escapeHtml(recordSummary(rec))}</strong>
      <details class="record-details"><summary>${escapeHtml(rec.type)} · 查看原文</summary>
        <p>${escapeHtml(rec.content)}</p>
        <dl><dt>记录编号</dt><dd>${escapeHtml(rec.id)}</dd><dt>来源</dt><dd>${escapeHtml(rec.tool)}</dd>
          <dt>会话</dt><dd>${escapeHtml(rec.session)}</dd><dt>发生时间</dt><dd>${escapeHtml(rec.occurredAt)}</dd>
          <dt>接收时间</dt><dd>${escapeHtml(rec.receivedAt)}</dd><dt>归属</dt><dd>${escapeHtml(rec.associatedNode)}</dd></dl>
        ${pending ? '' : `<button class="btn-subtle" data-view-action="mark-pending" data-id="${escapeHtml(rec.id)}" ${locked ? 'disabled' : ''}>设为待核对</button>`}
      </details>
    </td>
    <td>${escapeHtml(rec.tool.replace(/\s*v\d[\d.]*/g, '').replace(/\s*[（(].*?[）)]/g, ''))}</td>
    <td><div class="record-assignment">${node ? `<button class="text-link" data-view-action="node-detail" data-id="${escapeHtml(node.id)}">${escapeHtml(node.title)}</button>` : `<span>${pending ? '尚未确认归属' : '历史工序'}</span>`}
      <span class="quiet-status ${pending ? 'pending' : ''}">${pending ? '待核对' : '已确认'}</span></div></td>
    <td class="record-action"><button class="btn-subtle" data-view-action="${pending ? 'confirm-record' : 'reassign-record'}" data-id="${escapeHtml(rec.id)}" ${locked ? 'disabled' : ''}>${pending ? '确认归属' : '修改归属'}</button></td>
  </tr>`;
}

function renderMemberCard(member, locked) {
  const warning = member.status === 'warning' || member.reportStatus !== 'reported';
  const node = getProject().nodes.find(n => n.id === member.currentNode);
  return `<article class="role-card">
    <div class="role-card-header"><span class="secondary-text">${escapeHtml(member.roleName)}</span><span class="quiet-status ${warning ? 'pending' : ''}">${warning ? '身份待核对' : member.status === 'online' ? '在岗' : '已结束 / 离线'}</span></div>
    <h3 class="role-assignee">${escapeHtml(member.assignee)}</h3>
    <div class="member-work"><span class="secondary-text">负责</span><p>${escapeHtml(member.scope)}</p>
      <span class="secondary-text">当前任务</span>${node ? `<button class="text-link" data-view-action="node-detail" data-id="${escapeHtml(node.id)}">${escapeHtml(member.currentNodeTitle || node.title)}</button>` : `<p>${escapeHtml(member.currentNodeTitle || '尚未分配')}</p>`}</div>
    <div class="member-footer"><span class="quiet-status ${warning ? 'pending' : ''}">${warning ? escapeHtml(member.reportStatusText) : '已登记'}</span>
      <details class="member-details"><summary>任职详情</summary><dl>
        <dt>任职编号</dt><dd>${escapeHtml(member.id)}</dd><dt>模型</dt><dd>${escapeHtml(member.model)}</dd>
        <dt>开始时间</dt><dd>${escapeHtml(member.startDate || '未提供')}</dd><dt>最近上报</dt><dd>${escapeHtml(member.lastHeartbeat)}</dd></dl>
        <button class="btn-subtle" data-view-action="end-member" data-id="${escapeHtml(member.id)}" ${locked || member.status === 'offline' ? 'disabled' : ''}>结束此任职</button>
      </details></div>
  </article>`;
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-view-action]');
  if (!button || button.disabled) return;
  const { viewAction, id } = button.dataset;
  if (viewAction === 'select-node') selectNodeInTree(id);
  if (viewAction === 'node-detail') navigateTo('node-detail', { nodeId: id });
  if (AppState.scenario === 'no_permission') return;
  if (viewAction === 'confirm-record') confirmRecordAssignment(id);
  if (viewAction === 'reassign-record') reassignRecord(id);
  if (viewAction === 'mark-pending') markRecordAsPending(id);
  if (viewAction === 'end-member') endAppointmentPrompt(id);
});
