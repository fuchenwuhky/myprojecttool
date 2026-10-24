/**
 * 页面共用渲染片段：节点状态、时间、记录行、折线图、成员卡与页面事件委托。
 */

/** 节点状态中文与符号；未知状态按未开始显示。 */
function nodeStatus(node) {
  if (node.status === 'completed') return '✓ 已完成';
  if (node.status === 'in_progress') return '▶ 进行中';
  return '○ 未开始';
}

/** 日期截到分钟；不是日期开头的值显示“未提供”，不猜测时间。 */
function shortDate(value) {
  const text = String(value || '未提供');
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 16) : '未提供';
}

/** 记录摘要优先取展示摘要，缺失时退回原文。 */
function recordSummary(record) {
  return record.displaySummary || record.content;
}

/** 收起节点详情抽屉并清除选中态，焦点回到来源节点卡。 */
function closeNodeDrawer() {
  const previousId = AppState.nodeTreeSelectedId;
  AppState.nodeTreeSelectedId = null;
  const drawer = document.getElementById('nodetree-drawer-pane');
  if (drawer) { drawer.hidden = true; drawer.innerHTML = ''; }
  document.querySelectorAll('.line-node-card.selected, .line-node-dot.selected, .tree-node-item.selected')
    .forEach(/** 清除每处选中样式。 */ (element) => element.classList.remove('selected'));
  document.getElementById(`line-card-${previousId}`)?.focus({ preventScroll: true });
}

/** 取节点在折线图上的坐标；缺失时给固定默认位置。 */
function graphPositionOf(node) {
  return node.graphPos || { x: 180, y: 185 };
}

/** 把原图横坐标线性映射到画布像素，所有节点同一横坐标时居中。 */
function graphScaleX(minX, maxX, width) {
  return /** 计算横向像素。 */ (value) => {
    if (minX === maxX) return width / 2;
    return 160 + (value - minX) / (maxX - minX) * (width - 320);
  };
}

/** 把原图纵坐标映射到画布像素。 */
function graphScaleY(value) {
  return 90 + value * 1.4;
}

/** 拆一条原图连线为坐标点；格式固定为“x,y”空格分隔。 */
function graphLinePoints(line) {
  return line.points.split(' ').map(/** 解析一个坐标点。 */ (point) => {
    const pair = point.split(',').map(Number);
    return { x: pair[0], y: pair[1] };
  });
}

/** 渲染任务流转折线图：角色轨迹、阶段标签、节点卡与图例。 */
function renderProcessGraph(proj, selectedNode, stages) {
  const positions = proj.nodes.map(/** 取每个节点的原图坐标。 */ (node) => graphPositionOf(node));
  const minX = Math.min(...positions.map(/** 取最小横坐标。 */ (position) => position.x));
  const maxX = Math.max(...positions.map(/** 取最大横坐标。 */ (position) => position.x));
  const width = Math.max(900, stages.length * 440);
  const x = graphScaleX(minX, maxX, width);
  const y = graphScaleY;
  const height = Math.max(...positions.map(/** 取最低点。 */ (position) => y(position.y))) + 130;
  const tracks = [...new Map(proj.nodes.map(/** 每个角色保留一个代表节点。 */ (node) => [node.role, node])).values()];
  const nodes = positions.map(/** 换算成画布像素。 */ (position) => ({ x: x(position.x), y: y(position.y) }));
  const paths = (proj.nodes.length > 1 ? proj.graphLines || [] : []).map(/** 组装一条连线。 */ (line) => ({
    kind: ['future', 'branch'].includes(line.type) ? line.type : '',
    points: graphLinePoints(line).map(/** 换算连线端点。 */ (point) => ({ x: x(point.x), y: y(point.y) }))
  }));
  const labels = placeProcessLabels(nodes, paths, { width, height });
  const lines = paths.map(/** 生成一条折线。 */ (path) => `<polyline points="${path.points.map(/** 拼回坐标串。 */ (point) => `${point.x},${point.y}`).join(' ')}" class="graph-polyline ${path.kind}" />`).join('');
  const stageLabels = stages.map(/** 生成阶段标签。 */ (stage, index) => {
    const left = stageLabelLeft(stage, index, { proj, x, minX });
    return renderStageLabel(stage, left, width);
  }).join('');
  const trackGuides = tracks.map(/** 生成角色轨迹线。 */ (node) => `<div class="role-track-guide" style="top:${y(graphPositionOf(node).y)}px"><span class="role-track-label">${escapeHtml(node.roleName)}</span></div>`).join('');
  const cards = proj.nodes.map(/** 生成节点卡与圆点。 */ (node, index) => renderProcessNode(node, selectedNode,
    { left: nodes[index].x / width * 100, top: nodes[index].y, labelLeft: labels[index].x / width * 100, labelTop: labels[index].y })).join('');
  return `<div class="linegraph-container" id="linegraph-scroll-container" tabindex="0" aria-label="任务流转图，可横向滚动">
    <div class="linegraph-canvas" style="min-width:${width}px;height:${height}px">
      ${stageLabels}${trackGuides}
      <svg class="linegraph-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      ${cards}
    </div>
  </div>
  ${renderGraphLegend()}`;
}

/** 阶段标签的左侧位置：首阶段固定 20px，其余按该阶段最左节点前移 100px。 */
function stageLabelLeft(stage, index, context) {
  if (!index) return 20;
  const stageNodes = context.proj.nodes.filter(/** 取属于本阶段的节点。 */ (node) => stage.nodeIds.includes(node.id));
  return Math.min(...stageNodes.map(/** 取本阶段最左横坐标。 */ (node) => context.x(graphPositionOf(node).x || context.minX))) - 100;
}

/** 单个阶段标签：只输出位置与名称，名称去掉编号前缀。 */
function renderStageLabel(stage, left, width) {
  return `<div class="process-stage" style="left:${left / width * 100}%">${escapeHtml(stage.name.replace(/^阶段\s*[^:：]+[:：]\s*/, ''))}</div>`;
}

/** 折线图图例：线型与节点状态并排说明。 */
function renderGraphLegend() {
  return `<div class="linegraph-legend-bar secondary-text" aria-label="图例">
    <span><i class="process-legend-line" aria-hidden="true"></i>已推进</span>
    <span><i class="process-legend-line future" aria-hidden="true"></i>待推进</span>
    <span><i class="process-legend-line branch" aria-hidden="true"></i>并行</span>
    <span>✓ 已完成</span><span>▶ 进行中</span><span>○ 未开始</span>
  </div>`;
}

/** 判断线段是否穿过矩形；用于给标签找不压线的位置。 */
function processSegmentHitsBox(first, second, box) {
  let start = 0;
  let end = 1;
  for (const axis of ['x', 'y']) {
    const delta = second[axis] - first[axis];
    const low = box[axis];
    const high = low + (axis === 'x' ? box.width : box.height);
    if (delta === 0) {
      if (first[axis] < low || first[axis] > high) return false;
      continue;
    }
    const near = (low - first[axis]) / delta;
    const far = (high - first[axis]) / delta;
    start = Math.max(start, Math.min(near, far));
    end = Math.min(end, Math.max(near, far));
    if (start > end) return false;
  }
  return true;
}

/** 候选标签框是否在画布内且不压节点、线段和其他标签。 */
function labelBoxIsFree(box, occupied, segments, bounds) {
  if (box.x < 8 || box.x + box.width > bounds.width - 8 || box.y < 45 || box.y + box.height > bounds.height) return false;
  if (occupied.some(/** 与其他标签相交。 */ (other) => box.x < other.x + other.width && box.x + box.width > other.x && box.y < other.y + other.height && box.y + box.height > other.y)) return false;
  return !segments.some(/** 与任一线段相交。 */ (segment) => processSegmentHitsBox(segment[0], segment[1], box));
}

/** 为每个节点选择不压线的标签位置；找不到可用位置时抛错而不是叠放。 */
function placeProcessLabels(nodes, paths, bounds) {
  const occupied = nodes.flatMap(/** 把节点圆点与角色标签记为已占用。 */ (point) => [
    { x: point.x - 18, y: point.y - 18, width: 36, height: 36 },
    { x: 0, y: point.y - 14, width: 100, height: 28 }
  ]);
  const segments = paths.flatMap(/** 把每条折线拆成线段。 */ (path) => path.points.slice(1).map(/** 生成相邻两点线段。 */ (point, index) => [path.points[index], point]));
  return nodes.map(/** 为单个节点找标签位置。 */ (node) => {
    const candidates = [];
    for (const gap of [26, 50, 80]) {
      for (const shift of [0, 108, -108]) {
        candidates.push({ x: node.x + shift, y: node.y - gap - 60 });
        candidates.push({ x: node.x + shift, y: node.y + gap });
      }
    }
    const chosen = candidates.find(/** 选第一个无遮挡候选。 */ (point) => labelBoxIsFree(
      { x: point.x - 98, y: point.y - 6, width: 196, height: 72 }, occupied, segments, bounds));
    if (!chosen) throw new Error('节点标签没有可用空白位置');
    occupied.push({ x: chosen.x - 98, y: chosen.y - 6, width: 196, height: 72 });
    return chosen;
  });
}

/** 生成一个节点圆点与标题卡；筛选不匹配时禁用点击。 */
function renderProcessNode(node, selectedNode, position) {
  const selected = node.id === selectedNode?.id;
  const matched = isNodeMatched(node);
  const classes = `${selected ? 'selected' : ''} ${matched ? '' : 'filtered-out'}`;
  const label = nodeStatus(node);
  return `<button class="line-node-dot ${classes}" id="line-dot-${escapeHtml(node.id)}"
      style="left:${position.left}%;top:${position.top}px" data-view-action="select-node" data-id="${escapeHtml(node.id)}"
      aria-label="查看${escapeHtml(node.title)}" ${matched ? '' : 'disabled'}>${label.slice(0, 1)}</button>
    <button class="line-node-card ${classes}" id="line-card-${escapeHtml(node.id)}"
      style="left:${position.labelLeft}%;top:${position.labelTop}px" data-view-action="select-node" data-id="${escapeHtml(node.id)}"
      ${matched ? '' : 'disabled'} title="${escapeHtml(node.title)} · ${label}">
      <span class="process-node-title">${escapeHtml(node.title)}</span>
    </button>`;
}

/** 记录归属文案：关联到节点显示可点击标题；没有节点时只写账本步骤名或“未知”。 */
function renderRecordAssignment(rec, node, pending) {
  if (node) return `<button class="text-link record-task" data-view-action="node-detail" data-id="${escapeHtml(node.id)}" title="${escapeHtml(node.title)}">${escapeHtml(node.title)}</button>`;
  if (rec.stepName && rec.stepName !== '未知') return `<span>${escapeHtml(rec.stepName)}</span>`;
  return `<span>${pending ? '尚未确认归属' : '未关联工序'}</span>`;
}

/** 渲染一条原始记录行；服务未提供的能力不显示假按钮。 */
function renderRecordRow(rec, proj) {
  const pending = rec.status === 'pending';
  const node = proj.nodes.find(/** 找关联节点。 */ (item) => item.id === rec.associatedNode);
  const date = shortDate(rec.occurredAt);
  const summary = recordSummary(rec);
  return `<tr data-record-id="${escapeHtml(rec.id)}">
    <td class="record-time"><span class="record-primary">${escapeHtml(date.split(' ')[0])}</span><span class="record-secondary">${escapeHtml(date.split(' ')[1] || '发生时间未知')}</span></td>
    <td><strong class="record-summary record-primary" title="${escapeHtml(summary)}">${escapeHtml(summary)}</strong>
      <details class="record-details"><summary>${escapeHtml(rec.type)} · 查看原文</summary>
        <p>${escapeHtml(rec.content)}</p>
        <dl><dt>记录编号</dt><dd>${escapeHtml(rec.id)}</dd><dt>来源</dt><dd>${escapeHtml(rec.tool)}</dd>
          <dt>会话</dt><dd>${escapeHtml(rec.session)}</dd><dt>发生时间</dt><dd>${escapeHtml(rec.occurredAt || '未提供')}</dd>
          <dt>接收时间</dt><dd>${escapeHtml(rec.receivedAt || '未提供')}</dd>
          <dt>可见时间</dt><dd>${escapeHtml(rec.visibleAt || '未提供')}</dd>
          <dt>步骤</dt><dd>${escapeHtml(rec.stepName || '未知')}</dd></dl>
      </details>
    </td>
    <td>${escapeHtml(toolName(rec.tool))}</td>
    <td><div class="record-assignment"><div class="record-primary">${renderRecordAssignment(rec, node, pending)}</div>
      <span class="record-secondary ${pending ? 'pending' : ''}">${pending ? '待核对' : '已确认'}</span></div></td>
    <td class="record-action"><button class="btn-subtle" data-view-action="${pending ? 'confirm-record' : 'reassign-record'}" data-id="${escapeHtml(rec.id)}">${pending ? '确认归属' : '修改归属'}</button></td>
  </tr>`;
}

/** 来源工具名去掉版本号与括号说明，只留产品名。 */
function toolName(tool) {
  return String(tool || '未提供').replace(/\s*v\d[\d.]*/g, '').replace(/\s*[（(].*?[）)]/g, '');
}

/** 成员状态文案：身份未上报时优先提示核对。 */
function memberStatusText(member) {
  if (member.status === 'warning' || member.reportStatus !== 'reported') return '身份待核对';
  return member.status === 'online' ? '在岗' : '已结束 / 离线';
}

/** 成员当前任务：有对应节点时给可点击标题。 */
function renderMemberTask(member, node) {
  if (!node) return `<p>${escapeHtml(member.currentNodeTitle || '尚未分配')}</p>`;
  return `<button class="text-link" data-view-action="node-detail" data-id="${escapeHtml(node.id)}">${escapeHtml(member.currentNodeTitle || node.title)}</button>`;
}

/** 渲染一张在岗任职卡；结束入口按服务返回的在岗状态启用。 */
function renderMemberCard(member) {
  const warning = member.status === 'warning' || member.reportStatus !== 'reported';
  const node = getProject().nodes.find(/** 找成员当前节点。 */ (item) => item.id === member.currentNode);
  const offline = member.status === 'offline' ? 'disabled' : '';
  return `<article class="role-card">
    <div class="role-card-header"><span class="secondary-text">${escapeHtml(member.roleName)}</span><span class="quiet-status ${warning ? 'pending' : ''}">${memberStatusText(member)}</span></div>
    <h3 class="role-assignee">${escapeHtml(member.assignee)}</h3>
    <div class="member-work"><span class="secondary-text">负责</span><p>${escapeHtml(member.scope)}</p>
      <span class="secondary-text">当前任务</span>${renderMemberTask(member, node)}</div>
    <div class="member-footer"><span class="quiet-status ${warning ? 'pending' : ''}">${escapeHtml(warning ? member.reportStatusText : '已登记')}</span>
      <details class="member-details"><summary>任职详情</summary><dl>
        <dt>任职编号</dt><dd>${escapeHtml(member.id)}</dd><dt>模型</dt><dd>${escapeHtml(member.model)}</dd>
        <dt>开始时间</dt><dd>${escapeHtml(member.startDate || '未提供')}</dd><dt>最近上报</dt><dd>${escapeHtml(member.lastHeartbeat)}</dd></dl>
        <button class="btn-subtle" data-view-action="end-member" data-id="${escapeHtml(member.id)}" ${offline}>结束此任职</button>
      </details></div>
  </article>`;
}

/** 页面事件委托：节点选择、详情跳转、记录归属与结束任职。 */
function onContentViewClick(event) {
  const button = event.target.closest('[data-view-action]');
  if (!button || button.disabled) return;
  const { viewAction, id } = button.dataset;
  if (viewAction === 'select-node') selectNodeInTree(id);
  if (viewAction === 'node-detail') navigateTo('node-detail', { nodeId: id });
  if (viewAction === 'confirm-record') confirmRecordAssignment(id);
  if (viewAction === 'reassign-record') reassignRecord(id);
  if (viewAction === 'end-member') endAppointmentPrompt(id);
}

document.addEventListener('click', onContentViewClick);
