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

/** 根据坐标匹配工程中的工序节点。 */
function findNodeByPoint(nodes, px, py) {
  for (const n of nodes) {
    if (n.graphPos && n.graphPos.x === px && n.graphPos.y === py) return n;
  }
  return null;
}

/** 将连续有效点段推入路径集合。 */
function flushPointsRun(paths, run, kind) {
  if (run.length >= 2) paths.push({ kind, points: run.slice() });
}

/** 构建并过滤仅连接范围内节点的折线集合。 */
function buildGraphPaths(proj, x, y) {
  if (proj.nodes.length <= 1) return [];
  const lines = proj.graphLines || [];
  const paths = [];
  for (const line of lines) {
    const kind = ['future', 'branch'].includes(line.type) ? line.type : '';
    let currentRun = [];
    for (const point of line.points.split(' ')) {
      const [px, py] = point.split(',').map(/** 解析单点坐标 */ n => Number(n));
      const node = findNodeByPoint(proj.nodes, px, py);
      const inScope = node ? isNodeMatched(node) : false;
      if (inScope) {
        currentRun.push({ x: x(px), y: y(py) });
      } else {
        flushPointsRun(paths, currentRun, kind);
        currentRun = [];
      }
    }
    flushPointsRun(paths, currentRun, kind);
  }
  return paths;
}

/** 渲染工序阶段列标签集合。 */
function renderStageLabels(stages, proj, layout) {
  const { x, minX, width } = layout;
  const labels = [];
  for (let index = 0; index < stages.length; index += 1) {
    const stage = stages[index];
    const sNodes = proj.nodes.filter(/** 匹配阶段工序 */ n => stage.nodeIds.includes(n.id));
    let left = 20;
    if (sNodes.length > 0) {
      let minNodeX = Infinity;
      for (const n of sNodes) minNodeX = Math.min(minNodeX, x(n.graphPos?.x || minX));
      left = Math.max(16, minNodeX - 24);
    }
    const cleanName = stage.name.replace(/^阶段\s*[^:：]+[:：]\s*/, '');
    labels.push(`<div class="process-stage" style="left:${left / width * 100}%">${escapeHtml(cleanName)}</div>`);
  }
  return labels.join('');
}

/** 渲染折线图主画布与图例。 */
function renderProcessGraph(proj, selectedNode, stages) {
  const positions = proj.nodes.map(/** 读取节点预设坐标 */ n => n.graphPos || { x: 180, y: 185 });
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of positions) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const width = Math.max(1000, Math.max(stages.length * 520, maxX + 380));
  const x = /** X 轴水平线性映射 */ value => minX === maxX ? width / 2 : 160 + (value - minX) / (maxX - minX) * (width - 320);
  const y = /** Y 轴垂直层高计算 */ value => 90 + value * 1.4;
  const height = y(maxY) + 130;
  const nodes = positions.map(/** 计算画布绝对点坐标 */ p => ({ x: x(p.x), y: y(p.y) }));
  const paths = buildGraphPaths(proj, x, y);
  const labels = placeProcessLabels(nodes, paths, { width, height });
  const linesHtml = paths.map(/** 生成折线 SVG */ path => `<polyline points="${path.points.map(/** 格式化坐标对 */ p => `${p.x},${p.y}`).join(' ')}" class="graph-polyline ${path.kind}" />`).join('');
  const stageLabels = renderStageLabels(stages, proj, { x, minX, width });

  const nodeElements = [];
  for (let i = 0; i < proj.nodes.length; i += 1) {
    const pos = { left: nodes[i].x / width * 100, top: nodes[i].y, labelLeft: labels[i].x / width * 100, labelTop: labels[i].y };
    nodeElements.push(renderProcessNode(proj.nodes[i], selectedNode, pos));
  }

  const roleTracks = [];
  const seenRoles = new Set();
  for (const n of proj.nodes) {
    if (!seenRoles.has(n.role)) {
      seenRoles.add(n.role);
      roleTracks.push(`<div class="role-track-guide" style="top:${y(n.graphPos?.y || 185)}px"><span class="role-track-label">${escapeHtml(n.roleName)}</span></div>`);
    }
  }

  return `<div class="linegraph-container" id="linegraph-scroll-container" tabindex="0" aria-label="任务流转图，可横向滚动">
    <div class="linegraph-canvas" style="min-width:${width}px;height:${height}px">
      ${stageLabels}
      ${roleTracks.join('')}
      <svg class="linegraph-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">${linesHtml}</svg>
      ${nodeElements.join('')}
    </div>
  </div>
  <div class="linegraph-legend-bar secondary-text" aria-label="图例">
    <span><i class="process-legend-line" aria-hidden="true"></i>已推进</span>
    <span><i class="process-legend-line future" aria-hidden="true"></i>待推进</span>
    <span><i class="process-legend-line branch" aria-hidden="true"></i>并行</span>
    <span>✓ 已验收</span><span>✓ 完成待验收</span><span>▶ 进行中</span><span>○ 未开始</span>
  </div>`;
}

/** 射线求交检验折线线段是否碰撞特定矩形遮挡框。 */
function processSegmentHitsBox(a, b, box) {
  let start = 0;
  let end = 1;
  for (const axis of ['x', 'y']) {
    const delta = b[axis] - a[axis];
    const low = box[axis];
    const high = low + (axis === 'x' ? box.width : box.height);
    if (delta === 0) {
      if (a[axis] < low || a[axis] > high) return false;
      continue;
    }
    const near = (low - a[axis]) / delta;
    const far = (high - a[axis]) / delta;
    start = Math.max(start, Math.min(near, far));
    end = Math.min(end, Math.max(near, far));
    if (start > end) return false;
  }
  return true;
}

/** 检查矩形是否超出可用画布安全边界。 */
function isBoxOutOfBounds(box, bounds) {
  return box.x < 8 || box.x + box.width > bounds.width - 8 || box.y < 45 || box.y + box.height > bounds.height;
}

/** 检查测试候选矩形是否与既有元素或折线相撞。 */
function isBoxColliding(box, bounds, occupied, segments) {
  if (isBoxOutOfBounds(box, bounds)) return true;
  for (const other of occupied) {
    if (box.x < other.x + other.width && box.x + box.width > other.x && box.y < other.y + other.height && box.y + box.height > other.y) return true;
  }
  for (const [a, b] of segments) {
    if (processSegmentHitsBox(a, b, box)) return true;
  }
  return false;
}

/** 生成节点周边的所有备选摆放坐标组合（圆点严格居于标题正上方/正下方，零横向漂移）。 */
function generateLabelCandidates(node) {
  const candidates = [];
  for (const gap of [22, -75, 36, -88, -120, 50, -105, 68]) {
    candidates.push({ x: node.x, y: node.y + gap });
  }
  return candidates;
}

/** 搜索单节点周边的合适标签摆放坐标。 */
function searchNodeLabelSlot(node, bounds, occupied, segments) {
  const candidates = generateLabelCandidates(node);
  for (const candidate of candidates) {
    const box = { x: candidate.x - 100, y: candidate.y - 6, width: 200, height: 50 };
    if (!isBoxColliding(box, bounds, occupied, segments)) return candidate;
  }
  return null;
}

/** 为所有节点计算无遮挡的文本卡片落点坐标。 */
function placeProcessLabels(nodes, paths, bounds) {
  const occupied = [];
  for (const p of nodes) {
    occupied.push({ x: p.x - 18, y: p.y - 18, width: 36, height: 36 });
    occupied.push({ x: 0, y: p.y - 14, width: 100, height: 28 });
  }
  const segments = [];
  for (const path of paths) {
    for (let i = 1; i < path.points.length; i += 1) {
      segments.push([path.points[i - 1], path.points[i]]);
    }
  }
  const result = [];
  for (const node of nodes) {
    const chosen = searchNodeLabelSlot(node, bounds, occupied, segments);
    if (!chosen) throw new Error('节点标签没有可用空白位置');
    occupied.push({ x: chosen.x - 100, y: chosen.y - 6, width: 200, height: 50 });
    result.push(chosen);
  }
  return result;
}

/** 寻找标题最佳断句索引（优先中文标点、空格或连词）。 */
function findTitleSplitIndex(title) {
  if (title.includes('：')) return title.indexOf('：') + 1;
  if (title.includes('、')) {
    const commas = [...title.matchAll(/、/g)].map(/** 获取索引 */ m => m.index);
    const mid = title.length / 2;
    commas.sort(/** 靠近中点优先 */ (a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    return commas[0] + 1;
  }
  if (title.includes(' ')) {
    const spaces = [...title.matchAll(/ /g)].map(/** 获取索引 */ m => m.index).filter(/** 排除边缘 */ i => i >= 4 && i <= title.length - 4);
    if (spaces.length > 0) {
      const mid = title.length / 2;
      spaces.sort(/** 靠近中点优先 */ (a, b) => Math.abs(a - mid) - Math.abs(b - mid));
      return spaces[0];
    }
  }
  const conns = [...title.matchAll(/与|和|及/g)].map(/** 获取索引 */ m => m.index).filter(/** 排除边缘 */ i => i >= 4 && i <= title.length - 4);
  if (conns.length > 0) {
    const mid = title.length / 2;
    conns.sort(/** 靠近中点优先 */ (a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    return conns[0];
  }
  return Math.round(title.length / 2);
}

/** 格式化折线图节点卡片标题文本（按标点或词义边界折行，防单字掉落，单行放得下则单行）。 */
function formatProcessNodeTitleHtml(title) {
  if (title.length <= 15) {
    return `<span style="white-space:nowrap;">${escapeHtml(title)}</span>`;
  }
  const splitIdx = findTitleSplitIndex(title);
  const line1 = title.slice(0, splitIdx).trim();
  const line2 = title.slice(splitIdx).trim();
  return `<span style="white-space:nowrap;">${escapeHtml(line1)}</span><br><span style="white-space:nowrap;">${escapeHtml(line2)}</span>`;
}

/** 渲染单个图节点圆点与浮动工序名称卡片。 */
function renderProcessNode(node, selectedNode, position) {
  const matched = isNodeMatched(node);
  if (!matched) return '';
  const selected = node.id === selectedNode?.id;
  const label = nodeStatus(node);
  // 圆点只放图形符号；状态词未登记时用中性点，避免印成别的状态。
  const dotLabel = /^[✓▶✕?○]/.test(label) ? label.slice(0, 1) : '·';
  const titleHtml = formatProcessNodeTitleHtml(node.title);
  return `<button class="line-node-dot ${selected ? 'selected' : ''}" id="line-dot-${escapeHtml(node.id)}"
      style="left:${position.left}%;top:${position.top}px" data-view-action="select-node" data-id="${escapeHtml(node.id)}"
      data-status="${escapeHtml(node.status || '')}"
      aria-label="查看${escapeHtml(node.title)}">${dotLabel}</button>
    <button class="line-node-card ${selected ? 'selected' : ''}" id="line-card-${escapeHtml(node.id)}"
      style="left:${position.labelLeft}%;top:${position.labelTop}px" data-view-action="select-node" data-id="${escapeHtml(node.id)}"
      data-status="${escapeHtml(node.status || '')}"
      title="${escapeHtml(node.title)} · ${label}">
      <span class="process-node-title">${titleHtml}</span>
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
  const toolName = rec.tool.replace(/\s*v\d[\d.]*/g, '').replace(/\s*[（(].*?[）)]/g, '');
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

if (typeof window !== 'undefined') {
  window.renderProcessGraph = renderProcessGraph;
}
