/**
 * C02 生产渲染层 - 项目选择首屏与工作台看板视图
 * 多项目空间切换展示、卡片网格以及角色泳道看板与当前任务摘要。
 */

/** 目录不可用的提示原文：可用时返回空串，不用默认文案冒充检查结果。 */
function projectDirectoryNotice(p) {
  const dir = p.directory || {};
  if (dir.available !== false) return '';
  return dir.reason || '目录不可用（服务未给出原因）';
}

/** 打开不可用目录的真实提示；只显示检查结果，不切换项目、不写任何记录。 */
function showUnavailableDirectoryPrompt(projectId) {
  const row = LiveRows.rowOf(projectId);
  if (!row) return;
  const dir = row.directory || {};
  showModal({
    title: `目录不可用：${row.name}`,
    content: `<div style="font-size:13px; display:flex; flex-direction:column; gap:8px;">
      <div><span style="color:var(--text-muted);">登记目录：</span><code>${escapeHtml(dir.checkedPath || row.rootPath || '未提供')}</code></div>
      <div><span style="color:var(--text-muted);">服务检查结果：</span><strong>${escapeHtml(dir.reason || '未提供原因')}</strong></div>
      <p style="margin:0; color:var(--text-muted);">这次只是打开检查结果，不会改动真实磁盘或文件，也没有切换当前项目。可随时再次点开这张卡片。</p>
    </div>`,
    confirmText: '知道了'
  });
}
window.showUnavailableDirectoryPrompt = showUnavailableDirectoryPrompt;

/** 渲染单个项目选择卡片；目录不可用时只显示检查结果，不进入项目。 */
function renderSingleProjectCard(p, isCurrent) {
  const activeClass = isCurrent ? 'active-project' : '';
  const statusBadge = p.status === 'active' ? 'badge-status-success' : 'badge-status-past';
  const statusText = p.status === 'active' ? '当前项目' : '空闲中';
  const notice = projectDirectoryNotice(p);
  const clickAction = notice
    ? `showUnavailableDirectoryPrompt('${p.id}')`
    : `switchProject('${p.id}'); navigateTo('workbench');`;
  const noticeHtml = notice
    ? `<div style="margin-top:6px; font-size:12px; color:var(--status-warning, #d97706);">⚠ ${escapeHtml(notice)}</div>`
    : '';
  return `<div class="project-select-card ${activeClass}" onclick="${clickAction}">
    <div class="project-card-top">
      <div>
        <div class="badge ${statusBadge}">● ${statusText}</div>
        <h2 class="project-card-title" style="margin-top:6px;">${escapeHtml(p.name)}</h2>
        <div class="project-card-path">${escapeHtml(p.rootPath || (p.directory || {}).checkedPath || '')}</div>
        ${noticeHtml}
      </div>
    </div>
    <div class="project-card-footer">
      <span>${escapeHtml(p.currentCycle)}</span>
      <span>登记于 ${escapeHtml(p.lastOpened || '未提供')}</span>
    </div>
  </div>`;
}

/** 渲染项目选择页的卡片网格列表。 */
function renderProjectCardsGrid(projKeys) {
  const cards = [];
  for (const k of projKeys) {
    const p = PROJECT_ROWS[k];
    if (!p) continue;
    const isCurrent = p.id === AppState.currentProjectId;
    cards.push(renderSingleProjectCard(p, isCurrent));
  }
  return `<div class="project-cards-grid">${cards.join('')}</div>`;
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
      <p>当前未配置任何已登记工程目录，请点击上方“登记新项目”选择本地目录并登记。</p>
    </div>
  </div>`;
}

/** 渲染首屏项目选择视图 (P01)。 */
function renderProjectSelectView() {
  if (AppState.scenario === 'empty') return renderProjectSelectEmptyState();
  const projKeys = LIVE_ORDER.slice();
  const gridHtml = renderProjectCardsGrid(projKeys);

  return `<div class="view-project-select">
    <div class="page-title-row">
      <div><h1 class="page-title">项目选择</h1></div>
      <button class="btn-primary" onclick="showRegisterProjectModal()">+ 登记新项目</button>
    </div>
    ${gridHtml}
    <div class="project-quick-actions">
      <div class="action-box" onclick="showRegisterProjectModal()">
        <div style="font-weight:600; color:var(--text-main);">登记新项目</div>
      </div>
      <div class="action-box" onclick="showTemplatePreviewPrompt()">
        <div style="font-weight:600; color:var(--text-main);">模板预演（只读）</div>
        <div style="font-size:12px; color:var(--text-muted);">只看会创建／跳过哪些文件，不执行初始化</div>
      </div>
    </div>
  </div>`;
}

/** 单份模板预演文件的动作文字：动作名来自服务，未列出的原样显示。 */
function templateActionText(action) {
  if (action === 'create') return '将创建';
  if (action === 'skip') return '已存在，跳过';
  if (action === 'conflict') return '冲突，不覆盖';
  return String(action || '未提供动作');
}

/** 渲染模板预演文件清单行；哈希与动作都来自服务。 */
function renderTemplatePreviewFiles(files) {
  if (!files.length) return '<p class="secondary-text" style="font-size:12px;">这份模板没有文件。</p>';
  const rows = files.map(/** 逐份列出。 */ (file) => `<tr>
      <td><code style="font-size:11px;">${escapeHtml(file.path)}</code></td>
      <td>${escapeHtml(c02SizeText(file.bytes))}</td>
      <td><code style="font-size:11px;">${escapeHtml(String(file.sha256 || '').slice(0, 16))}…</code></td>
      <td>${escapeHtml(templateActionText(file.action))}${file.reason ? `（${escapeHtml(file.reason)}）` : ''}</td>
    </tr>`);
  return `<table class="data-table"><thead><tr><th>文件</th><th>大小</th><th>SHA-256</th><th>动作</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>`;
}

/** 打开模板预演：对当前项目做只读预演，不执行初始化、不创建任何文件。 */
async function showTemplatePreviewPrompt() {
  const bridge = c02Bridge();
  const row = LiveRows.rowOf(AppState.currentProjectId);
  if (!bridge || !row) return;
  try {
    const list = c02Unwrap(await bridge.listTemplates({}));
    const first = (list.items || [])[0];
    if (!first) {
      showModal({ title: '模板预演', content: '<p style="font-size:13px;">服务没有内置模板。</p>', confirmText: '知道了' });
      return;
    }
    const preview = c02Unwrap(await bridge.previewTemplate({ projectId: row.id, templateId: first.id, variables: {} }));
    showModal({
      title: `模板预演：${first.name} v${first.version}（只读）`,
      content: `<div style="font-size:12px; display:flex; flex-direction:column; gap:10px;">
        <div><span style="color:var(--text-muted);">来源／许可：</span>${escapeHtml(first.sourceRef)} · ${escapeHtml(first.license)}（${escapeHtml(first.licenseStatus)}）</div>
        <div><span style="color:var(--text-muted);">预演时间：</span>${escapeHtml(preview.preparedAt)}</div>
        <div><span style="color:var(--text-muted);">预演哈希：</span><code>${escapeHtml(preview.previewHash)}</code></div>
        ${renderTemplatePreviewFiles(preview.files || [])}
        <p style="margin:0; color:var(--text-muted);">这只是预演结果：没有执行初始化，没有创建或覆盖任何文件。</p>
      </div>`,
      confirmText: '关闭'
    });
  } catch (error) {
    showModal({ title: '模板预演未取到结果', content: `<p style="font-size:13px;">${escapeHtml(String(error.message || error))}</p>`, confirmText: '知道了' });
  }
}
window.showTemplatePreviewPrompt = showTemplatePreviewPrompt;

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
function renderWorkbenchBottom(currentNode, pendingRecords, pendingCount) {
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
      <h2 class="block-title"><span>等你确认</span><span class="quiet-status pending">${pendingCount} 项待处理</span></h2>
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
    </div>`;
  }

  const roleMap = new Map();
  for (const n of proj.nodes) roleMap.set(n.role, n.roleName);
  let currentNode = proj.nodes[0];
  for (const n of proj.nodes) if (n.isCurrent) { currentNode = n; break; }
  const pendingRecords = [];
  for (const r of proj.rawRecords) if (r.status === 'pending') pendingRecords.push(r);

  const lanesHtml = renderKanbanLanes(Array.from(roleMap.entries()), proj);
  const pendingCount = typeof proj.pendingCount === 'number' ? proj.pendingCount : pendingRecords.length;
  const bottomHtml = renderWorkbenchBottom(currentNode, pendingRecords, pendingCount);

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
    : getWeekRange();
  return end >= range.start && start <= range.end;
}

/** 校验节点时间是否落在指定月区间。 */
function checkNodeInMonthScope(start, end, monthOffset) {
  const range = typeof getCalculatedMonthRange === 'function'
    ? getCalculatedMonthRange(monthOffset)
    : { ym: formatLocalDate(new Date()).slice(0, 7) };
  return start.slice(0, 7) <= range.ym && end.slice(0, 7) >= range.ym;
}

/** 校验节点时间范围是否覆盖指定的一天；单日节点当天的起止相同。 */
function checkNodeInDayScope(start, end, day) {
  return start <= day && day <= end;
}

/** 校验节点时间范围是否匹配过滤条件；没有可解析日期的节点进不了任何按日/周/月的档位。 */
function matchesNodeTime(period, timeFilter, day) {
  if (timeFilter === 'all') return true;
  const { start, end } = parseNodePeriodDates(period);
  if (!start) return false;
  if (timeFilter === 'today') return checkNodeInDayScope(start, end, formatLocalDate(new Date()));
  if (timeFilter === 'day') return !!day && checkNodeInDayScope(start, end, day);
  return matchesCalendarScope(start, end, timeFilter);
}

/** 周、月与更早三档的判定；偏移量取自时间范围控件，未初始化时按当期算。 */
function matchesCalendarScope(start, end, timeFilter) {
  if (timeFilter === 'earlier') return end < getWeekRange().monStr;
  const state = typeof getTimeScopeState === 'function' ? getTimeScopeState() : {};
  if (timeFilter === 'week') return checkNodeInWeekScope(start, end, state.nodetreeWeekOffset || 0);
  if (timeFilter === 'month') return checkNodeInMonthScope(start, end, state.nodetreeMonthOffset || 0);
  return true;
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

/** 判断节点是否符合角色、状态与检索条件；时间条件单独判断，供范围外参照只放宽时间。 */
function isNodeMatchedExceptTime(n) {
  const filter = AppState.nodeTreeFilter;
  if (filter.role !== 'all' && n.role !== filter.role) return false;
  if (!matchesNodeStatus(n, filter.status)) return false;
  return matchesNodeSearch(n, filter.search);
}

/** 判断单项工序节点是否符合当前页面多维筛选条件。 */
function isNodeMatched(n) {
  const filter = AppState.nodeTreeFilter;
  if (!isNodeMatchedExceptTime(n)) return false;
  if (filter.viewMode === 'list' && n.isEarlierCycle) return true;
  return matchesNodeTime(n.period, filter.time, filter.day);
}

if (typeof window !== 'undefined') {
  window.renderProjectSelectView = renderProjectSelectView;
  window.renderWorkbenchView = renderWorkbenchView;
}
