/**
 * 时间范围筛选、大列表分页与图形缩放控制器 (scripts/collapse/time-scope-widget.js)
 * 遵循 STA-20261025-012 标准：
 * 1. 原始记录 (P08) 支持今天/本周/本月/全部、跨天待核对跳转、20 条/页分页与周月切页；
 * 2. 工序树 (P03) 工具条增加「本月」、默认本周、折线图提供 0.5/0.75/1/1.5 缩放控制；
 * 3. Git 视图 (P05) 增加今天/本周/本月过滤、提供图表缩放、移除时间折叠；
 * 4. 问答 (P07) 待处理置顶不挡、已答复下拉今天/本周/本月；
 * 5. 首页 (P01) 待答复最多 5 行超限出「其余到消息页看」、泳道每角色只留当前 1 条；
 * 6. 节点详情 (P02) 关联原始记录最多 5 条超限出「其余到原始记录看」。
 */

const BASE_TODAY = formatDateToStandardString(new Date());

/** 初始化或读取时间范围与分页全局状态。 */
function getTimeScopeState() {
  if (!AppState.rawRecordsScope) AppState.rawRecordsScope = 'today';
  if (!AppState.rawRecordsPage) AppState.rawRecordsPage = 1;
  if (!AppState.rawRecordsWeekOffset) AppState.rawRecordsWeekOffset = 0;
  if (!AppState.rawRecordsMonthOffset) AppState.rawRecordsMonthOffset = 0;
  if (!AppState.gitTimeScope) AppState.gitTimeScope = 'week';
  if (!AppState.questionsAnsweredScope) AppState.questionsAnsweredScope = 'today';
  if (!AppState.graphZoom) AppState.graphZoom = 1;
  if (AppState.nodetreeWeekOffset === undefined) AppState.nodetreeWeekOffset = 0;
  if (AppState.nodetreeMonthOffset === undefined) AppState.nodetreeMonthOffset = 0;
  return AppState;
}

/** 格式化日期对象为 YYYY-MM-DD 字符串。 */
function formatDateToStandardString(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 计算指定周偏移量下的周一与周日日期。 */
function getCalculatedWeekRange(offset) {
  const base = new Date(`${BASE_TODAY}T00:00:00`);
  base.setDate(base.getDate() + (offset * 7));
  const day = base.getDay();
  const diffToMon = (day === 0 ? -6 : 1) - day;
  const mon = new Date(base);
  mon.setDate(base.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);

  return { start: formatDateToStandardString(mon), end: formatDateToStandardString(sun) };
}

/** 计算指定月偏移量下的年月字符串与展示文本。 */
function getCalculatedMonthRange(offset) {
  const baseY = Number(BASE_TODAY.slice(0, 4));
  const baseM = Number(BASE_TODAY.slice(5, 7));
  let y = baseY;
  let m = baseM + offset;
  while (m < 1) { y -= 1; m += 12; }
  while (m > 12) { y += 1; m -= 12; }
  const ym = `${y}-${String(m).padStart(2, '0')}`;
  return { ym, label: `${y}年${m}月` };
}

/** 校验日期字符串是否落入指定时间范围。 */
function checkDateInScope(dateStr, scope, offsets) {
  if (!dateStr) return false;
  const d = String(dateStr).slice(0, 10);
  if (scope === 'all') return true;
  if (scope === 'today') return d === BASE_TODAY;
  if (scope === 'week') {
    const range = getCalculatedWeekRange(offsets.week || 0);
    return d >= range.start && d <= range.end;
  }
  if (scope === 'month') {
    const range = getCalculatedMonthRange(offsets.month || 0);
    return d.slice(0, 7) === range.ym;
  }
  return true;
}

/** 切换原始事实记录的时间范围过滤。 */
function handleRawRecordsScopeChange(scope) {
  const state = getTimeScopeState();
  state.rawRecordsScope = scope;
  state.rawRecordsPage = 1;
  state.rawRecordsWeekOffset = 0;
  state.rawRecordsMonthOffset = 0;
  renderCurrentView();
}
window.handleRawRecordsScopeChange = handleRawRecordsScopeChange;

/** 切换原始记录周偏移量。 */
function changeRawRecordsWeek(dir) {
  const state = getTimeScopeState();
  state.rawRecordsWeekOffset += dir;
  state.rawRecordsPage = 1;
  renderCurrentView();
}
window.changeRawRecordsWeek = changeRawRecordsWeek;

/** 切换原始记录月份偏移量。 */
function changeRawRecordsMonth(dir) {
  const state = getTimeScopeState();
  state.rawRecordsMonthOffset += dir;
  state.rawRecordsPage = 1;
  renderCurrentView();
}
window.changeRawRecordsMonth = changeRawRecordsMonth;

/** 切换原始记录分页页码。 */
function changeRawRecordsPage(pageNum) {
  const state = getTimeScopeState();
  state.rawRecordsPage = pageNum;
  renderCurrentView();
}
window.changeRawRecordsPage = changeRawRecordsPage;

/** 计算日期对应的周或月偏移量。 */
function calcDateOffset(dStr, mode) {
  if (mode === 'month') {
    const s = String(dStr).slice(0, 7);
    return (Number(s.slice(0, 4)) - Number(BASE_TODAY.slice(0, 4))) * 12 + (Number(s.slice(5, 7)) - Number(BASE_TODAY.slice(5, 7)));
  }
  const t = new Date(String(dStr).slice(0, 10) + 'T00:00:00'), b = new Date(BASE_TODAY + 'T00:00:00');
  const tMon = new Date(t), bMon = new Date(b);
  tMon.setDate(t.getDate() + ((t.getDay() === 0 ? -6 : 1) - t.getDay()));
  bMon.setDate(b.getDate() + ((b.getDay() === 0 ? -6 : 1) - b.getDay()));
  return Math.round((tMon.getTime() - bMon.getTime()) / 604800000);
}

/** 跳转查看待核对原始记录（保留当前时间范围模式，定位到对应周/月）。 */
function jumpToPendingRecordDate(dateStr) {
  const state = getTimeScopeState();
  state.rawRecordsTab = 'pending';
  if (state.rawRecordsScope === 'week') state.rawRecordsWeekOffset = calcDateOffset(dateStr, 'week');
  else if (state.rawRecordsScope === 'month') state.rawRecordsMonthOffset = calcDateOffset(dateStr, 'month');
  else if (state.rawRecordsScope === 'today') { state.rawRecordsScope = 'week'; state.rawRecordsWeekOffset = calcDateOffset(dateStr, 'week'); }
  state.rawRecordsPage = 1;
  renderCurrentView();
}
window.jumpToPendingRecordDate = jumpToPendingRecordDate;

/** 渲染原始记录时间范围周月副标题栏。 */
function renderRawRecordsRangeSubtitle(state) {
  if (state.rawRecordsScope === 'week') {
    const r = getCalculatedWeekRange(state.rawRecordsWeekOffset), next = state.rawRecordsWeekOffset < 0;
    return `<div class="raw-range-subtitle"><button type="button" class="btn-subtle" onclick="changeRawRecordsWeek(-1)">◀ 上一周</button><span class="range-text">${r.start} 至 ${r.end}</span><button type="button" class="btn-subtle" onclick="changeRawRecordsWeek(1)" ${next ? '' : 'disabled'}>下一周 ▶</button></div>`;
  }
  if (state.rawRecordsScope === 'month') {
    const r = getCalculatedMonthRange(state.rawRecordsMonthOffset), next = state.rawRecordsMonthOffset < 0;
    return `<div class="raw-range-subtitle"><button type="button" class="btn-subtle" onclick="changeRawRecordsMonth(-1)">◀ 上一月</button><span class="range-text">${r.label}</span><button type="button" class="btn-subtle" onclick="changeRawRecordsMonth(1)" ${next ? '' : 'disabled'}>下一月 ▶</button></div>`;
  }
  return '';
}

/** 统计当前范围内与范围外的待核实记录。 */
function summarizePendingRecords(records, scope, offsets) {
  let inCount = 0, outCount = 0, firstOut = null;
  for (const r of records || []) {
    if (r.status !== 'pending') continue;
    if (checkDateInScope(r.occurredAt, scope, offsets)) inCount += 1;
    else { outCount += 1; if (!firstOut) firstOut = r; }
  }
  return { inCount, outCount, firstOut };
}

/** 渲染待核实提示条：无论当前范围是否有记录均做提示，范围外支持跳转。 */
function renderOutsidePendingNotice(proj, state) {
  const offsets = { week: state.rawRecordsWeekOffset, month: state.rawRecordsMonthOffset };
  const { inCount, outCount, firstOut } = summarizePendingRecords(proj.rawRecords, state.rawRecordsScope, offsets);
  if (inCount === 0 && outCount === 0) return '';
  const dStr = firstOut ? String(firstOut.occurredAt || '').slice(0, 10) : '';
  const inMsg = inCount > 0 ? `当前时间范围内有 ${inCount} 条待核实记录` : '当前范围暂无待核实记录';
  const inAction = inCount > 0 && state.rawRecordsTab !== 'pending' ? ` <button type="button" class="text-link" onclick="setRawRecordsTab('pending')">查看待核实 →</button>` : '';
  const outMsg = outCount > 0 ? `（另有范围外 ${outCount} 条，发生于 ${dStr} <button type="button" class="text-link" onclick="jumpToPendingRecordDate('${dStr}')">跳转查看 →</button>）` : '';
  return `<div class="outside-pending-bar"><span>${inMsg}</span>${inAction}${outMsg}</div>`;
}

/** 渲染通用分页控制栏。 */
function renderPaginationBar(total, pageSize, currentPage, changeFunc) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (totalPages <= 1) return '';
  const canPrev = currentPage > 1, canNext = currentPage < totalPages;
  return `<div class="pagination-bar" role="navigation" aria-label="分页导航"><button type="button" class="btn-subtle pagination-btn" onclick="${changeFunc}(${currentPage - 1})" ${canPrev ? '' : 'disabled'}>上一页</button><span class="pagination-info">第 ${currentPage} / ${totalPages} 页 (共 ${total} 条)</span><button type="button" class="btn-subtle pagination-btn" onclick="${changeFunc}(${currentPage + 1})" ${canNext ? '' : 'disabled'}>下一页</button></div>`;
}

/** 获取待处理的原始记录数据源。 */
function getRawRecordsSource(proj, isPending) {
  if (isPending && proj.pendingRecords && proj.pendingRecords.length > 0) return proj.pendingRecords;
  const list = [];
  for (const r of (proj.rawRecords || [])) {
    if (isPending ? (r.status === 'pending') : (r.status !== 'pending')) list.push(r);
  }
  return list;
}

/** 收集时间范围与查询匹配的记录条目。 */
function collectScopedRawRecords(proj, state, query) {
  const offsets = { week: state.rawRecordsWeekOffset, month: state.rawRecordsMonthOffset };
  const matched = [];
  const isPending = (state.rawRecordsTab || AppState.rawRecordsTab) === 'pending';
  const records = getRawRecordsSource(proj, isPending);
  for (const r of records) {
    if (checkDateInScope(r.occurredAt, state.rawRecordsScope, offsets) && isRecordMatched(r, query)) matched.push(r);
  }
  return matched;
}

/** 渲染原始记录完整表格区域。 */
function renderRawRecordsWithScopeAndPaging(proj) {
  const state = getTimeScopeState();
  const q = (AppState.rawRecordsSearch || '').toLowerCase().trim();
  const matched = collectScopedRawRecords(proj, state, q);
  const pageSize = 20, total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (state.rawRecordsPage > totalPages) state.rawRecordsPage = totalPages;
  const startIdx = (state.rawRecordsPage - 1) * pageSize;
  const pageItems = matched.slice(startIdx, startIdx + pageSize);
  const rows = [];
  for (const rec of pageItems) rows.push(renderRecordRow(rec, proj));
  const tbodyHtml = rows.length ? rows.join('') : '<tr><td colspan="5" class="table-empty">当前范围暂无匹配记录</td></tr>';
  const tableHtml = `<div class="table-responsive records-table-wrap"><table class="data-table records-table"><colgroup><col style="width:13%"><col style="width:32%"><col style="width:15%"><col style="width:25%"><col style="width:15%"></colgroup><thead><tr><th>发生时间</th><th>记录</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead><tbody>${tbodyHtml}</tbody></table></div>`;
  return `${tableHtml}${renderPaginationBar(total, pageSize, state.rawRecordsPage, 'changeRawRecordsPage')}`;
}

/** 渲染原始记录时间范围下拉选项 HTML。 */
function renderRawScopeOptions(currentScope) {
  const rawScopes = [
    { val: 'today', label: '今天' }, { val: 'week', label: '本周' },
    { val: 'month', label: '本月' }, { val: 'all', label: '全部时间' }
  ];
  let res = '';
  for (const o of rawScopes) res += `<option value="${o.val}" ${currentScope === o.val ? 'selected' : ''}>${o.label}</option>`;
  return res;
}

/** 获取原始记录切片错误信息。 */
function getRecordsErrorMessage(proj) {
  if (proj.recordsError) return proj.recordsError;
  const s = window.__c02SliceErrors;
  return s ? (s.records || s.summary || '') : '';
}

/** 渲染原始记录异常状态卡片（未连接、失败或空态）。 */
function renderRawRecordsStateCard(proj, bridge) {
  if (!bridge) {
    return `<div class="empty-state-card" style="border-left:4px solid var(--status-error,#cf222e);"><h2>服务未连接</h2><p>未连接到本机采集服务，无法读取原始事实记录。</p></div>`;
  }
  const errMsg = getRecordsErrorMessage(proj);
  if (errMsg) {
    return `<div class="empty-state-card" style="border-left:4px solid var(--status-error,#cf222e);"><h2>读取原始记录失败</h2><p style="color:var(--status-error,#cf222e); font-family:monospace;">${escapeHtml(errMsg)}</p></div>`;
  }
  const loadedCount = (proj.rawRecords || []).length, pendingLen = (proj.pendingRecords || []).length;
  if (AppState.scenario === 'empty' || (loadedCount === 0 && pendingLen === 0)) {
    return `<div class="empty-state-card"><h2>暂无原始事实记录</h2><p>当前项目尚未检测到任何事实条目。</p></div>`;
  }
  return null;
}

/** 统计原始记录的待核实与已核实数量。 */
function countRecordsStats(proj) {
  let pending = 0;
  if (typeof proj.pendingCount === 'number') pending = proj.pendingCount;
  else if (proj.pendingRecords) pending = proj.pendingRecords.length;
  let verified = 0;
  for (const r of (proj.rawRecords || [])) if (r.status !== 'pending') verified += 1;
  return { pending, verified };
}

/** 覆盖重写原始事实记录主视图以对齐下拉与副标题要求。 */
function renderRawRecordsViewEnhanced() {
  const proj = getProject();
  const state = getTimeScopeState();
  const bridge = typeof c02Bridge === 'function' ? c02Bridge() : null;
  const stateCard = renderRawRecordsStateCard(proj, bridge);
  if (stateCard) {
    return `<div style="display:flex; flex-direction:column; gap:16px;"><div class="page-title-row"><div><h1 class="page-title">原始事实记录</h1></div></div>${stateCard}</div>`;
  }
  const stats = countRecordsStats(proj);
  const isPending = (state.rawRecordsTab || AppState.rawRecordsTab) === 'pending';
  const scopeOptsHtml = renderRawScopeOptions(state.rawRecordsScope);
  const subtitleHtml = renderRawRecordsRangeSubtitle(state);
  const outsideNotice = renderOutsidePendingNotice(proj, state);
  const tableAreaHtml = renderRawRecordsWithScopeAndPaging(proj);
  const footnote = stats.pending > 0
    ? `<div class="raw-records-footnote" style="font-size:12px; color:var(--text-muted);">库内待核对归属共 ${stats.pending} 条。</div>` : '';

  return `<div style="display:flex; flex-direction:column; gap:12px;">
    <div class="page-title-row raw-records-toolbar">
      <div><h1 class="page-title">原始事实记录</h1></div>
      <div style="display:flex; align-items:center; gap:8px;">
        <select id="raw-records-scope-select" onchange="handleRawRecordsScopeChange(this.value)">${scopeOptsHtml}</select>
        <input type="search" id="raw-records-search-input" aria-label="搜索记录" placeholder="搜索内容或来源"
          value="${escapeHtml(AppState.rawRecordsSearch || '')}" oninput="handleRawRecordsSearch(this.value)" style="width:200px;">
      </div>
    </div>
    <div class="raw-records-tabs">
      <button class="raw-tab-btn ${!isPending ? 'active' : ''}" id="tab-btn-all" onclick="setRawRecordsTab('verified')">已核实 (${stats.verified})</button>
      <button class="raw-tab-btn ${isPending ? 'active' : ''}" id="tab-btn-pending" onclick="setRawRecordsTab('pending')">待核实 (${stats.pending})</button>
    </div>
    ${footnote}
    ${subtitleHtml}
    ${outsideNotice}
    <div id="raw-records-table-area">${tableAreaHtml}</div>
  </div>`;
}

/** 改变工序折线图与关系图的缩放比例。 */
function applyGraphZoomStep(dir) {
  const levels = [0.5, 0.75, 1, 1.25, 1.5];
  const state = getTimeScopeState();
  let idx = levels.indexOf(state.graphZoom);
  if (idx === -1) idx = 2;
  state.graphZoom = levels[Math.max(0, Math.min(levels.length - 1, idx + dir))];
  renderCurrentView();
}
window.applyGraphZoomStep = applyGraphZoomStep;

/** 恢复图形缩放为 1 原大。 */
function resetGraphZoomFit() {
  getTimeScopeState().graphZoom = 1; renderCurrentView();
}
window.resetGraphZoomFit = resetGraphZoomFit;

/** 渲染折线图与关系图的通用缩放工具栏。 */
function renderGraphZoomControls() {
  const state = getTimeScopeState();
  const label = `${Math.round(state.graphZoom * 100)}%`;
  return `<div class="graph-zoom-bar" role="toolbar" aria-label="图形缩放">
    <button type="button" class="btn-subtle zoom-btn" onclick="applyGraphZoomStep(-1)" title="缩小">缩小</button>
    <span class="zoom-level-label">${label}</span>
    <button type="button" class="btn-subtle zoom-btn" onclick="applyGraphZoomStep(1)" title="放大">放大</button>
    <button type="button" class="btn-subtle zoom-btn" onclick="resetGraphZoomFit()" title="适应">适应</button>
  </div>`;
}
window.renderGraphZoomControls = renderGraphZoomControls;

/** 在工序图外侧加缩放工具栏并套用 zoom；空态与空日提示仍由主渲染器一处给出。 */
function renderProcessGraphWithZoom(proj, selectedNode) {
  const zoomBar = renderGraphZoomControls();
  const state = getTimeScopeState();
  let inner = window._origRenderProcessGraph(proj, selectedNode);
  if (state.graphZoom !== 1 && inner.includes('class="linegraph-canvas"')) {
    // 写进画布已有的 style 属性内部：另起一个 style 属性会作废布局宽高，画布高度会塌成 0。
    const heightMatch = inner.match(/class="linegraph-canvas" style="[^"]*height:(\d+)px/);
    inner = inner.replace(
      'class="linegraph-canvas" style="',
      `class="linegraph-canvas" style="transform:scale(${state.graphZoom});transform-origin:0 0;`
    );
    // 缩放只改变视觉尺寸、不改变布局高度，滚动容器按缩放后的高度撑开，避免底部行被裁掉。
    if (heightMatch) {
      inner = inner.replace('class="linegraph-container"',
        `class="linegraph-container" style="height:${Math.ceil(Number(heightMatch[1]) * state.graphZoom)}px"`);
    }
  }
  return `<div class="linegraph-zoom-wrapper" style="position:relative;">
    <div style="position:absolute; right:12px; top:8px; z-index:10;">${zoomBar}</div>
    ${inner}
  </div>`;
}

/** 切换 Git 视图时间范围并重绘。 */
function handleGitTimeScopeChange(scope) {
  const state = getTimeScopeState();
  state.gitTimeScope = scope;
  state.gitLoadMoreCount = 0;
  renderCurrentView();
}
window.handleGitTimeScopeChange = handleGitTimeScopeChange;

/** 时间筛选渲染期间记录真实已加载条数，供工具栏同时报「已加载」与「时间范围内」。 */
let gitScopeLoadedCount = 0;

/** 覆盖重写 Git 工具栏以加入时间范围下拉与缩放按钮。 */
function renderGitToolbarEnhanced(data) {  const state = getTimeScopeState();
  const scopes = [
    { val: 'today', label: '今天' }, { val: 'week', label: '本周' }, { val: 'month', label: '本月' }
  ];
  const scopeOpts = [];
  for (const o of scopes) {
    const sel = state.gitTimeScope === o.val ? 'selected' : '';
    scopeOpts.push(`<option value="${o.val}" ${sel}>${o.label}</option>`);
  }

  const branchOpts = renderGitBranchOptions(data);
  const branchLabel = data.row.gitBranch || data.row.gitCurrent || '未读取';
  const nextText = data.row.gitNextCursor ? ' · 服务端还有下一页' : ' · 已到最后一页';
  const shown = data.commits.filter(/** 数当前时间范围内可见的提交。 */ (c) => checkDateInScope(c.date, state.gitTimeScope, {})).length;

  const zoomHtml = AppState.gitViewMode === 'graph' ? renderGraphZoomControls() : '';

  return `<div class="git-toolbar">
    <div class="git-mode-switch" role="group" aria-label="查看形式">
      <button type="button" data-git-action="graph" aria-pressed="${AppState.gitViewMode === 'graph'}">分支节点图</button>
      <button type="button" data-git-action="list" aria-pressed="${AppState.gitViewMode === 'list'}">时间列表</button>
    </div>
    <select data-git-scope onchange="handleGitTimeScopeChange(this.value)">${scopeOpts.join('')}</select>
    <select id="git-branch-select" data-git-branch>${branchOpts}</select>
    <span id="git-count" class="git-muted" role="status" tabindex="-1">已加载 ${gitScopeLoadedCount} 条 · 时间范围内 ${shown} 条 · 分支 ${escapeHtml(branchLabel)}${nextText}</span>
    <div style="margin-left:auto;">${zoomHtml}</div>
  </div>`;
}

/** 覆盖重写 Git 视图渲染以应用时间范围过滤与缩放。 */
function renderGitViewWithScope() {
  const state = getTimeScopeState();
  const proj = getProject();
  const originalCommits = proj.gitCommits || [];
  gitScopeLoadedCount = originalCommits.length;

  const scopedCommits = [];
  for (const c of originalCommits) {
    if (checkDateInScope(c.date, state.gitTimeScope, {})) scopedCommits.push(c);
  }
  proj.gitCommits = scopedCommits;

  let html = window._origRenderGitView ? window._origRenderGitView() : '';
  proj.gitCommits = originalCommits;

  if (state.graphZoom !== 1 && AppState.gitViewMode === 'graph') {
    html = html.replace(
      'class="git-graph-canvas" style="',
      `class="git-graph-canvas" style="transform:scale(${state.graphZoom}); transform-origin:0 0; `
    );
  }
  return html.replace(/加载更多（剩余\s*(\d+)\s*条）/g, '还有 $1 条');
}

/** 切换问答已答复条目的时间范围过滤。 */
function handleQuestionsAnsweredScopeChange(scope) {
  const state = getTimeScopeState();
  state.questionsAnsweredScope = scope;
  renderCurrentView();
}
window.handleQuestionsAnsweredScopeChange = handleQuestionsAnsweredScopeChange;

/** 过滤当前时间范围内的已答复问答条目；没有日期的条目不当作今天。 */
function filterAnsweredQuestionsByScope(answeredList) {
  const state = getTimeScopeState();
  const result = [];
  for (const q of answeredList) {
    if (checkDateInScope(q.date, state.questionsAnsweredScope, {})) {
      result.push(q);
    }
  }
  return result;
}

/** 限制工作台待处理条目最多展示 5 行并提供跳转链接。 */
function limitWorkbenchPendingItems(items) {
  if (items.length <= 5) return { visible: items, extraText: '' };
  const visible = items.slice(0, 5);
  const extraText = `<div style="margin-top:8px;">
    <button type="button" class="text-link" onclick="navigateTo('questions')">其余到消息页看 →</button>
  </div>`;
  return { visible, extraText };
}

/** 限制节点详情关联事实记录最多展示 5 条并提供跳转链接。 */
function limitNodeDetailRecords(items) {
  if (items.length <= 5) return { visible: items, extraText: '' };
  const visible = items.slice(0, 5);
  const extraText = `<div style="margin-top:6px;">
    <button type="button" class="text-link" onclick="navigateTo('raw-records')">其余到原始记录看 →</button>
  </div>`;
  return { visible, extraText };
}

/** 挂载全部时间范围扩展与渲染钩子。 */
function installTimeScopeHooks() {
  if (typeof window === 'undefined') return;

  if (window.renderProcessGraph && !window._origRenderProcessGraph) {
    window._origRenderProcessGraph = window.renderProcessGraph;
    window.renderProcessGraph = renderProcessGraphWithZoom;
  }

  if (window.renderRawRecordsView) {
    window.renderRawRecordsView = renderRawRecordsViewEnhanced;
    window.renderRawRecordsTableContent = renderRawRecordsWithScopeAndPaging;
  }

  if (window.renderGitToolbar) {
    window.renderGitToolbar = renderGitToolbarEnhanced;
  }
  if (window.renderGitView) {
    window.renderGitView = renderGitViewWithScope;
  }
}

installTimeScopeHooks();
