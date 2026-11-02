/**
 * C02 生产渲染层 - 视图通用组件与图表渲染器
 * 负责任务流转折线图、原始事实记录行以及成员卡片的渲染与操作分发。
 */

/** 校验节点是否具有明确的独立验收记录或标记。 */
function hasNodeAcceptance(node) {
  if (!node) return false;
  const acceptedStatus = ['accepted', 'approved'];
  if (acceptedStatus.includes(node.status)) return true;
  if (node.statusLabel === '已验收' || node.acceptanceRecord || node.acceptanceId || node.isAccepted) return true;
  const records = node.relatedRecords || [];
  for (const r of records) {
    if (String(r).startsWith('ACC-')) return true;
  }
  return false;
}

/** 获取工序节点规范化状态文案（未开始、进行中、完成待验收、已验收、受阻、待确认）。 */
function getNodeStatusText(node) {
  if (!node) return '未开始';
  const textMap = {
    in_progress: '进行中',
    pending: '未开始',
    blocked: '受阻',
    confirming: '待确认',
    accepted: '已验收',
    approved: '已验收'
  };
  if (textMap[node.status]) return textMap[node.status];
  if (node.status === 'completed') {
    return hasNodeAcceptance(node) ? '已验收' : '完成待验收';
  }
  return node.statusLabel || node.status || '未开始';
}

/** 格式化节点执行状态文案及对应图形前缀符号；未登记的状态词按原文显示，不冒充未开始。 */
function nodeStatus(node) {
  const text = getNodeStatusText(node) || '未开始';
  const glyphs = {
    '已验收': '✓', '完成待验收': '✓', '已完成': '✓',
    '进行中': '▶', '受阻': '✕', '待确认': '?', '未开始': '○'
  };
  const glyph = glyphs[text];
  return glyph ? `${glyph} ${text}` : text;
}
window.hasNodeAcceptance = hasNodeAcceptance;
window.getNodeStatusText = getNodeStatusText;

/** 将 ISO 时间戳截取为短日期格式 YYYY-MM-DD HH:mm。 */
function shortDate(value) {
  const text = String(value || '未提供');
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 16).replace('T', ' ') : '未提供';
}

/** 提取原始事实记录的一行摘要或原文内容。 */
function recordSummary(record) {
  return record.displaySummary || record.content;
}

/** 关闭节点抽屉面板并恢复焦点至对应的图节点卡片。 */
function closeNodeDrawer() {
  const previousId = AppState.nodeTreeSelectedId;
  AppState.nodeTreeSelectedId = null;
  const drawer = document.getElementById('nodetree-drawer-pane');
  if (drawer) { drawer.hidden = true; drawer.innerHTML = ''; }
  for (const el of document.querySelectorAll('.line-node-card.selected, .line-node-dot.selected, .tree-node-item.selected')) {
    el.classList.remove('selected');
  }
  document.getElementById(`line-card-${previousId}`)?.focus({ preventScroll: true });
}

/** 渲染空态：当天单独写「今天没有工序」并给最近有数据的一天的入口；其它档位沿用原提示。 */
function renderEmptyProcessGraph(layout) {
  const isToday = layout.filterTime === 'today';
  const title = isToday ? '今天没有工序' : '这一范围没有工序';
  const note = isToday ? `今天（${escapeHtml(layout.today)}）没有工序节点`
    : '当前所选时间范围内未安排工序节点';
  const jump = isToday && layout.nearestDay
    ? `<button class="btn-secondary" style="margin-top:12px;" onclick="jumpNodeTreeDay('${escapeHtml(layout.nearestDay)}')"
        >看最近有数据的一天（${escapeHtml(layout.nearestDay)}）</button>` : '';
  return `<div class="linegraph-container empty-scope-container" id="linegraph-scroll-container" tabindex="0"
      aria-label="任务流转图，当前范围无工序" style="display:flex; align-items:center; justify-content:center; min-height:360px; background:#FAFAFA; border:1px solid var(--border-light); border-radius:8px;">
    <div style="text-align:center; padding:40px 20px;">
      <h2 style="font-size:16px; font-weight:600; color:var(--text-main); margin-bottom:6px;">${title}</h2>
      <p class="secondary-text" style="font-size:12px; color:var(--text-muted);">${note}</p>${jump}
    </div>
  </div>`;
}

/** 渲染角色横道：每道一条白底横带、左端上下居中的角色标签与同高横参考线。 */
function renderRoleTracks(tracks) {
  return tracks.map(/** 逐道生成底带、标签与横参考线。 */ (track, index) =>
    `<div class="role-track-band${index % 2 === 1 ? ' alt' : ''}" style="top:${track.y}px;height:${track.height}px"
      ><span class="role-track-label" style="top:${track.lineOffsetY || 20}px">${escapeHtml(track.roleName)}</span><span class="role-track-line" style="top:${track.lineOffsetY || 20}px" aria-hidden="true"></span></div>`).join('');
}

/** 把带坐标的连线生成为折线；线型与范围外淡化都只来自布局给出的字段，不在渲染时改判。 */
function renderGraphLines(lines) {
  return lines.map(/** 逐条生成折线。 */ (line) =>
    `<polyline points="${line.from.x},${line.from.y} ${line.to.x},${line.to.y}" class="graph-polyline ${line.kind}${line.ghost ? ' ghost' : ''}" />`).join('');
}

/** 渲染折线图主画布与图例；列、行、三类连线与画布尺寸都取自按当前筛选算出的布局。 */
function renderProcessGraph(proj, selectedNode) {
  const layout = c02BuildProcessLayout(proj);
  if (layout.nodes.length === 0) return renderEmptyProcessGraph(layout);
  const width = layout.canvas.width;
  const height = layout.canvas.height;
  const linesHtml = renderGraphLines(layout.orderLines.concat(layout.revisionLines, layout.dependencyLines));
  const nodeElements = layout.nodes.map(/** 逐节点落点。 */ (node) =>
    renderProcessNode(node, selectedNode, node.graphPos));

  return `<div class="linegraph-container" id="linegraph-scroll-container" tabindex="0" aria-label="任务流转图，可横向滚动">
    <div class="linegraph-canvas" style="width:${width}px;min-width:${width}px;height:${height}px">
      ${renderStageLabels(layout.columns)}
      ${renderRoleTracks(layout.tracks)}
      <svg class="linegraph-svg" viewBox="0 0 ${width} ${height}" style="width:${width}px;height:${height}px" aria-hidden="true">${linesHtml}</svg>
      ${nodeElements.join('')}
    </div>
  </div>
  <div class="linegraph-legend-bar secondary-text" aria-label="图例">
    ${processLegendItems(layout)}
    <span>✓ 已验收</span><span>✓ 待验收</span><span>▶ 进行中</span><span>○ 未开始</span>
  </div>${processLineStats(layout)}${processStageNotice(layout)}`;
}

/** 渲染单个图节点圆点与无框文字；标题写「任务名 · 阶段序号」及状态文字，落在圆点旁空白处。 */
function renderProcessNode(node, selectedNode, position) {
  const selected = node.id === selectedNode?.id;
  const statusText = getNodeStatusText(node);
  const label = nodeStatus(node);
  const stateClass = c02NodeStateClass(statusText);
  // 圆点只放图形符号；状态词未登记时用中性点，避免印成别的状态。
  const dotLabel = /^[✓▶✕?○]/.test(label) ? label.slice(0, 1) : '·';
  const cardText = node.cardText || node.title;
  const contextClass = node.isContext ? ' context' : '';
  const scopeNote = node.isContext ? '（范围外参照）' : '';
  const cardPos = node.cardPos || { x: position.x, y: position.y + 16 };
  return `<button class="line-node-dot ${stateClass}${contextClass}${selected ? ' selected' : ''}" id="line-dot-${escapeHtml(node.id)}"
      style="left:${position.x}px;top:${position.y}px" data-view-action="select-node" data-id="${escapeHtml(node.id)}"
      data-status="${escapeHtml(statusText)}"
      aria-label="查看${escapeHtml(node.title)}${scopeNote}">${dotLabel}</button>
    <button class="line-node-card ${stateClass}${contextClass}${selected ? ' selected' : ''}" id="line-card-${escapeHtml(node.id)}"
      style="left:${cardPos.x}px;top:${cardPos.y}px" data-view-action="select-node" data-id="${escapeHtml(node.id)}"
      data-status="${escapeHtml(statusText)}"
      title="${escapeHtml(node.title)} · ${label} · ${escapeHtml(cardText)}${scopeNote}">
      <span class="process-node-title">${c02FormatCardTitle(cardText)}</span>
      <span class="process-node-status">${escapeHtml(statusText)}</span>
    </button>`;
}

/** 渲染原始记录的归属工序列与状态标记。 */
function renderRecordAssignment(node, pending) {
  let taskHtml = '<span>历史工序</span>';
  if (node) {
    taskHtml = `<button class="text-link record-task" data-view-action="node-detail" data-id="${escapeHtml(node.id)}" title="${escapeHtml(node.title)}">${escapeHtml(node.title)}</button>`;
  } else if (pending) {
    taskHtml = '<span>尚未确认归属</span>';
  }
  return `<div class="record-assignment"><div class="record-primary">${taskHtml}</div><span class="record-secondary ${pending ? 'pending' : ''}">${pending ? '待核对' : '已确认'}</span></div>`;
}

/** 渲染原始事实记录表格中的单行数据。 */
function renderRecordRow(rec, proj) {
  const pending = rec.status === 'pending';
  let matchedNode = null;
  for (const n of proj.nodes) {
    if (n.id === rec.associatedNode) { matchedNode = n; break; }
  }
  const date = shortDate(rec.occurredAt);
  const dateParts = date.split(' ');
  const dateSecondary = dateParts[1]
    ? `<span class="record-secondary">${escapeHtml(dateParts[1])}</span>`
    : '';
  const toolName = typeof humanizeSource === 'function' ? humanizeSource(rec.tool) : rec.tool.replace(/\s*v\d[\d.]*/g, '').replace(/\s*[（(].*?[）)]/g, '');
  const assignmentHtml = renderRecordAssignment(matchedNode, pending);

  return `<tr data-record-id="${escapeHtml(rec.id)}">
    <td class="record-time"><span class="record-primary">${escapeHtml(dateParts[0])}</span>${dateSecondary}</td>
    <td><strong class="record-summary record-primary" title="${escapeHtml(recordSummary(rec))}">${escapeHtml(recordSummary(rec))}</strong>
      <details class="record-details"><summary>${escapeHtml(rec.type)} · 查看原文</summary>
        <p>${escapeHtml(rec.content)}</p>
        <dl><dt>记录编号</dt><dd>${escapeHtml(rec.id)}</dd><dt>来源</dt><dd>${escapeHtml(rec.tool)}</dd>
          <dt>会话</dt><dd>${escapeHtml(rec.session)}</dd><dt>发生时间</dt><dd>${escapeHtml(rec.occurredAt)}</dd>
          <dt>接收时间</dt><dd>${escapeHtml(rec.receivedAt)}</dd><dt>归属</dt><dd>${escapeHtml(rec.associatedNode)}</dd></dl>
      </details>
    </td>
    <td>${escapeHtml(toolName)}</td>
    <td>${assignmentHtml}</td>
    <td class="record-action"><button class="btn-subtle" data-view-action="${pending ? 'confirm-record' : 'reassign-record'}" data-id="${escapeHtml(rec.id)}">${pending ? '确认归属' : '修改归属'}</button></td>
  </tr>`;
}

/** 渲染成员任职卡片中的当前工序任务跳转链接。 */
function renderMemberTaskLink(node, member) {
  if (node) {
    return `<button class="text-link" data-view-action="node-detail" data-id="${escapeHtml(node.id)}">${escapeHtml(member.currentNodeTitle || node.title)}</button>`;
  }
  return `<p>${escapeHtml(member.currentNodeTitle || '尚未分配')}</p>`;
}

/** 查找成员当前所属活动工序节点。 */
function findMemberCurrentNode(member) {
  for (const n of getProject().nodes) {
    if (n.id === member.currentNode) return n;
  }
  return null;
}

/** 计算成员状态徽章的文案与警示类名。 */
function getMemberStatusInfo(member) {
  const warning = member.status === 'warning' || member.reportStatus !== 'reported';
  let label = '已结束 / 离线';
  if (warning) label = '身份待核对';
  else if (member.status === 'online') label = '在岗';
  return { warning, label };
}

/** 四类条数的一行文字；缺数据按 0 计，不写成空。 */
function memberActivityLine(activity) {
  const a = activity || {};
  return `开工 ${a.startReports || 0} / 交付 ${a.deliveries || 0} / 观察 ${a.observations || 0} / 核对 ${a.identityChecks || 0}`;
}

/** 渲染成员在岗详情内的过往只读任职列表。 */
function renderMemberPastRoles(assignee) {
  const history = getProject().members?.history || [];
  const matched = [];
  for (const h of history) {
    if (h.assignee === assignee) matched.push(h);
  }
  if (!matched.length) return '';
  const items = [];
  for (const h of matched) {
    const nodes = h.completedNodes?.join('、') || '无';
    items.push(`<div class="member-past-role" style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--border-light);">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <span style="font-size:12px; font-weight:600; color:var(--text-main);">过往任职：${escapeHtml(h.roleName)}</span>
        <span class="badge" style="background:#F0F0F0; color:#666; font-size:11px;">只读封存</span>
      </div>
      <dl>
        <dt>任职编号</dt><dd>${escapeHtml(h.id)}</dd>
        <dt>模型版本</dt><dd>${escapeHtml(h.model)}</dd>
        <dt>任职起止</dt><dd>${escapeHtml(h.period)}</dd>
        <dt>换任原因</dt><dd>${escapeHtml(h.reason)}</dd>
        <dt>完成工序</dt><dd>${escapeHtml(nodes)}</dd>
        <dt>四类记录</dt><dd>${memberActivityLine(h.activity)}</dd>
      </dl>
    </div>`);
  }
  return items.join('');
}

/** 四类记录分列：开工、交付、观察、核对各列条数；最近活动只按服务给的时间显示。 */
function renderMemberActivity(member) {
  const activity = member.activity || { startReports: 0, deliveries: 0, observations: 0,
    identityChecks: 0, lastActivityAt: null };
  const last = activity.lastActivityAt ? shortDate(activity.lastActivityAt) : '无记录';
  const cell = /** 单个计数单元格。 */ (label, value) => `<div class="member-activity-cell"><dt>${label}</dt><dd>${value}</dd></div>`;
  return `<div class="member-activity"><dl class="member-activity-grid">
      ${cell('开工上报', activity.startReports)}${cell('交付记录', activity.deliveries)}
      ${cell('观察记录', activity.observations)}${cell('身份核对', activity.identityChecks)}
    </dl><span class="secondary-text">最近活动：${escapeHtml(last)}</span></div>`;
}

/** 渲染成员任职卡片。 */
function renderMemberCard(member, locked) {
  const matchedNode = findMemberCurrentNode(member);
  const taskLinkHtml = renderMemberTaskLink(matchedNode, member);
  const statusInfo = getMemberStatusInfo(member);
  const warningClass = statusInfo.warning ? 'pending' : '';
  const footerStatus = statusInfo.warning ? escapeHtml(member.reportStatusText) : '已登记';
  const pastRolesHtml = renderMemberPastRoles(member.assignee);
  const canEdit = c02HasCapability('edit');
  const endEntry = canEdit
    ? `<button class="btn-subtle" data-view-action="end-member" data-id="${escapeHtml(member.id)}" ${locked || member.status === 'offline' ? 'disabled' : ''}>结束此任职</button>`
    : '<span class="secondary-text">当前入口没有结束或替换任职的权限，不显示可写入口</span>';

  return `<article class="role-card">
    <div class="role-card-header"><span class="secondary-text">${escapeHtml(member.roleName)}</span><span class="quiet-status ${warningClass}">${statusInfo.label}</span></div>
    <h3 class="role-assignee">${escapeHtml(member.assignee)}</h3>
    <div class="member-work"><span class="secondary-text">负责</span><p>${escapeHtml(member.scope)}</p>
      <span class="secondary-text">当前任务</span>${taskLinkHtml}</div>
    <div class="member-footer">${renderMemberActivity(member)}<span class="quiet-status ${warningClass}">${footerStatus}</span>
      <details class="member-details"><summary>任职详情</summary><dl>
        <dt>任职编号</dt><dd>${escapeHtml(member.id)}</dd><dt>模型</dt><dd>${escapeHtml(member.model)}</dd>
        <dt>开始时间</dt><dd>${escapeHtml(member.startDate || '未提供')}</dd><dt>最近上报</dt><dd>${escapeHtml(member.lastHeartbeat)}</dd></dl>
        ${endEntry}
        ${pastRolesHtml}
      </details></div>
  </article>`;
}

/** 处理不需要写权限的视图跳转或节点选中动作。 */
function executeReadAction(action, id) {
  if (action === 'select-node') selectNodeInTree(id);
  if (action === 'node-detail') navigateTo('node-detail', { nodeId: id });
}

/** 处理需要写权限的原始事实记录及成员任职操作。 */
function executeWriteAction(action, id) {
  if (action === 'confirm-record') confirmRecordAssignment(id);
  if (action === 'reassign-record') reassignRecord(id);
  if (action === 'end-member') endAppointmentPrompt(id);
}

/** 全局委派监听视图交互按钮点击事件。 */
function handleViewActionClick(event) {
  const button = event.target.closest('[data-view-action]');
  if (!button || button.disabled) return;
  const { viewAction, id } = button.dataset;
  executeReadAction(viewAction, id);
  executeWriteAction(viewAction, id);
}

document.addEventListener('click', handleViewActionClick);

/** 检查键盘事件是否匹配放大键。 */
function c02IsZoomInKey(event) {
  return event.key === '=' || event.key === '+' || event.code === 'NumpadAdd';
}

/** 检查键盘事件是否匹配缩小键。 */
function c02IsZoomOutKey(event) {
  return event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract';
}

/** 检查键盘事件是否匹配重置 100% 键。 */
function c02IsZoomResetKey(event) {
  return event.key === '0' || event.code === 'Numpad0';
}

/** 判断当前视图是否为工序折线图且支持快捷键缩放。 */
function c02IsLineGraphActive() {
  if (typeof AppState === 'undefined' || AppState.currentPage !== 'nodetree') return false;
  return !AppState.nodeTreeFilter || AppState.nodeTreeFilter.viewMode !== 'list';
}

/** 响应折线图容器上的 Ctrl + 滚轮缩放事件；无 Ctrl 时保持原生滚动。 */
function handleLineGraphWheel(event) {
  if (!event || !event.ctrlKey) return;
  const target = event.target;
  const inGraph = target && target.closest && target.closest('#linegraph-scroll-container, .linegraph-zoom-wrapper');
  if (!inGraph) return;
  event.preventDefault();
  if (typeof window.applyGraphZoomStep === 'function') {
    window.applyGraphZoomStep(event.deltaY < 0 ? 1 : -1);
  }
}

/** 执行单次快捷键缩放动作。 */
function c02DispatchZoomAction(event) {
  if (c02IsZoomInKey(event)) {
    event.preventDefault();
    if (typeof window.applyGraphZoomStep === 'function') window.applyGraphZoomStep(1);
    return;
  }
  if (c02IsZoomOutKey(event)) {
    event.preventDefault();
    if (typeof window.applyGraphZoomStep === 'function') window.applyGraphZoomStep(-1);
    return;
  }
  if (c02IsZoomResetKey(event)) {
    event.preventDefault();
    if (typeof window.resetGraphZoomFit === 'function') window.resetGraphZoomFit();
  }
}

/** 响应工序节点树视图下的 Ctrl + '+', '-', '0' 快捷键缩放。 */
function handleLineGraphKeydown(event) {
  if (!event) return;
  if (!event.ctrlKey && !event.metaKey) return;
  if (!c02IsLineGraphActive()) return;
  c02DispatchZoomAction(event);
}

if (typeof document !== 'undefined') {
  document.addEventListener('wheel', handleLineGraphWheel, { passive: false });
  document.addEventListener('keydown', handleLineGraphKeydown);
}

if (typeof window !== 'undefined') {
  window.renderProcessGraph = renderProcessGraph;
}
