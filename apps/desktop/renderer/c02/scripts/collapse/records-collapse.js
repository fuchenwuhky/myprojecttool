/**
 * 原始记录与成品证据折叠分段渲染器 (scripts/collapse/records-collapse.js)
 * 承载 P08 原始事实记录、P06 成品与证据以及 Git/Team 视图的分段扩展。
 */

const RECORD_KIND_MAP = {
  shell: '命令', command: '命令', run_command: '命令', bash: '命令', exec: '命令',
  read: '阅读', read_file: '阅读', view: '阅读', cat: '阅读',
  file: '修改', edit_file: '修改', write_file: '修改', modify: '修改', write: '修改',
  search: '搜索', find: '搜索', grep: '搜索', search_web: '搜索', glob: '搜索',
  session_start: '会话开始', start: '会话开始', init: '会话开始',
  usage: '用量', token: '用量', cost: '用量'
};

/** 将内部采集类别英文代码转为人话对照。 */
function humanizeRecordKind(kind) {
  const k = String(kind || '').toLowerCase().trim();
  return RECORD_KIND_MAP[k] || '工具活动';
}

/** 清理文本中的机内前缀与机内名，使之符合人话呈现。 */
function cleanMachineNames(text) {
  let str = String(text || '');
  str = str.replace(/^(event_msg|response_item|tool_activity)\s*[·•\-_:]\s*/i, '');
  str = str.replace(/类别\s*shell\b/gi, '命令');
  str = str.replace(/类别\s*read\b/gi, '阅读');
  str = str.replace(/类别\s*file\b/gi, '修改');
  str = str.replace(/类别\s*search\b/gi, '搜索');
  str = str.replace(/类别\s*session_start\b/gi, '会话开始');
  str = str.replace(/类别\s*usage\b/gi, '用量');
  str = str.replace(/\btool_activity\b/gi, '工具活动');
  return str.trim();
}

/** 格式化来源展示，不把裸 UUID 当作唯一可见名。 */
function humanizeSource(tool) {
  const raw = String(tool || '').replace(/\s*v\d[\d.]*/g, '').replace(/\s*[（(].*?[）)]/g, '').trim();
  if (!raw) return '未知来源';
  const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  const hex32Regex = /^[0-9a-fA-F]{32,}$/;
  if (uuidRegex.test(raw) || hex32Regex.test(raw)) {
    return `采集探针 (${raw.slice(0, 8)})`;
  }
  return raw;
}

/** 渲染原始记录详情展开折叠块；只展示采集事实，不提供页面改状态入口。 */
function renderRecordDetails(rec) {
  const kindLabel = humanizeRecordKind(rec.type);
  const cleanContent = cleanMachineNames(rec.content);
  const cleanTool = humanizeSource(rec.tool);
  return `<details class="record-details"><summary>${escapeHtml(kindLabel)} · 查看原文</summary>
    <p>${escapeHtml(cleanContent)}</p>
    <dl><dt>记录编号</dt><dd>${escapeHtml(rec.id)}</dd><dt>来源</dt><dd>${escapeHtml(cleanTool)}</dd>
      <dt>会话</dt><dd>${escapeHtml(rec.session)}</dd><dt>发生时间</dt><dd>${escapeHtml(rec.occurredAt)}</dd>
      <dt>接收时间</dt><dd>${escapeHtml(rec.receivedAt)}</dd><dt>归属</dt><dd>${escapeHtml(rec.associatedNode)}</dd></dl>
  </details>`;
}

/** 渲染所属任务列的工序链接或无归属占位。 */
function renderRecordTaskLink(node, pending) {
  if (node) {
    return `<button class="text-link record-task" data-view-action="node-detail" data-id="${escapeHtml(node.id)}" title="${escapeHtml(node.title)}">${escapeHtml(node.title)}</button>`;
  }
  return `<span>${pending ? '尚未确认归属' : '历史工序'}</span>`;
}

/** 查找原始记录关联的工序节点对象。 */
function findRecordNode(nodes, targetId) {
  if (!Array.isArray(nodes)) return null;
  for (const n of nodes) {
    if (n.id === targetId) return n;
  }
  return null;
}

/** 重写 P08 单行渲染：状态与操作并排在右侧单元格居中对齐。 */
function renderRecordRow(rec, proj) {
  const pending = rec.status === 'pending';
  const node = findRecordNode(proj.nodes, rec.associatedNode);
  const date = shortDate(rec.occurredAt);
  const dateParts = date.split(' ');
  const dateSecondary = dateParts[1]
    ? `<span class="record-secondary">${escapeHtml(dateParts[1])}</span>`
    : '';
  const cleanTool = humanizeSource(rec.tool);
  const taskHtml = renderRecordTaskLink(node, pending);
  const statusLabel = pending ? '待核对' : '已确认';
  const actionLabel = pending ? '确认归属' : '修改归属';
  const actionAction = pending ? 'confirm-record' : 'reassign-record';

  const cleanSummary = cleanMachineNames(recordSummary(rec));

  return `<tr data-record-id="${escapeHtml(rec.id)}">
    <td class="record-time"><span class="record-primary">${escapeHtml(dateParts[0])}</span>${dateSecondary}</td>
    <td><strong class="record-summary record-primary" title="${escapeHtml(cleanSummary)}">${escapeHtml(cleanSummary)}</strong>
      ${renderRecordDetails(rec)}
    </td>
    <td>${escapeHtml(cleanTool)}</td>
    <td><div class="record-assignment"><div class="record-primary">${taskHtml}</div></div></td>
    <td class="record-action"><div class="record-action-group"><span class="record-secondary record-status-inline ${pending ? 'pending' : ''}">${statusLabel}</span><button class="btn-subtle" data-view-action="${actionAction}" data-id="${escapeHtml(rec.id)}">${actionLabel}</button></div></td>
  </tr>`;
}

/** 过滤待核对或全部原始记录，待核对列表优先取 pendingOnly 专线拉取的数据。 */
function getRecordsByTab(proj, tab) {
  if (tab === 'pending') {
    if (proj.pendingRecords && proj.pendingRecords.length > 0) return proj.pendingRecords;
    const list = [];
    for (const r of (proj.rawRecords || [])) if (r.status === 'pending') list.push(r);
    return list;
  }
  const list = [];
  for (const r of (proj.rawRecords || [])) if (r.status !== 'pending') list.push(r);
  return list;
}

/** 过滤原始事实记录条目。 */
function filterRawRecordsList(proj, tab, q) {
  const list = getRecordsByTab(proj, tab);
  if (!q) return list;
  const result = [];
  for (const r of list) {
    const matched = r.content.toLowerCase().includes(q)
      || recordSummary(r).toLowerCase().includes(q)
      || r.id.toLowerCase().includes(q)
      || r.tool.toLowerCase().includes(q);
    if (matched) result.push(r);
  }
  return result;
}

/** 拆分当前周期与历史周期原始记录。 */
function splitRawRecordsByCycle(records) {
  const current = [];
  const earlier = [];
  for (const r of records) {
    if (r.isEarlierCycle) earlier.push(r);
    else current.push(r);
  }
  return { currentRecords: current, earlierRecords: earlier };
}

/** 渲染原始记录表格行集合。 */
function renderRecordsTableRows(records, proj) {
  const rows = [];
  for (const rec of records) {
    rows.push(renderRecordRow(rec, proj));
  }
  return rows.join('');
}

/** 渲染原始记录历史折叠区分块。 */
function renderRawEarlierRecordsBlock(earlierRecords, showEarlier, proj) {
  if (!earlierRecords.length) return '';
  const earLimit = window.getChunkLimit('raw-earlier');
  const earVisible = earlierRecords.slice(0, earLimit);
  const earRemain = earlierRecords.length - earVisible.length;
  const earRows = renderRecordsTableRows(earVisible, proj);
  const moreBtn = earRemain > 0 ? `<button type="button" class="more-items-bar" onclick="loadMoreListChunk('raw-earlier')">还有 ${earRemain} 项</button>` : '';

  return `<button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('rawEarlier')">
      <span>${showEarlier ? '▼' : '▶'} 更早的记录 · ${earlierRecords.length} 条</span>
      <span class="secondary-text">${showEarlier ? '收起' : '展开'}</span>
    </button>
    ${showEarlier ? `
      <div class="table-responsive records-table-wrap" style="margin-top:8px;">
        <table class="data-table records-table">
          <colgroup><col style="width:13%"><col style="width:32%"><col style="width:15%"><col style="width:25%"><col style="width:15%"></colgroup>
          <tbody>${earRows}</tbody>
        </table>
      </div>
      ${moreBtn}
    ` : ''}`;
}

/** 渲染原始事实记录表格主体。 */
function renderRawRecordsTableContent(proj) {
  const q = (AppState.rawRecordsSearch || '').toLowerCase().trim();
  const recordsToShow = filterRawRecordsList(proj, AppState.rawRecordsTab, q);
  if (recordsToShow.length === 0) {
    return '<div class="table-responsive records-table-wrap"><table class="data-table records-table"><thead><tr><th>发生时间</th><th>记录</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead><tbody><tr><td colspan="5" class="table-empty">暂无匹配的原始记录</td></tr></tbody></table></div>';
  }
  const { currentRecords, earlierRecords } = splitRawRecordsByCycle(recordsToShow);
  const showEarlier = Boolean(q && earlierRecords.length > 0) || Boolean(AppState.collapseState?.rawEarlier);
  const curVisible = currentRecords.slice(0, window.getChunkLimit('raw-current'));
  const curRemain = currentRecords.length - curVisible.length;

  const curRows = renderRecordsTableRows(curVisible, proj);
  const curTbody = curVisible.length ? curRows : '<tr><td colspan="5" class="table-empty">当前周期暂无匹配记录</td></tr>';
  const curMoreBtn = curRemain > 0 ? `<button type="button" class="more-items-bar" onclick="loadMoreListChunk('raw-current')">还有 ${curRemain} 项</button>` : '';
  const earlierBlock = renderRawEarlierRecordsBlock(earlierRecords, showEarlier, proj);

  return `<div class="table-responsive records-table-wrap">
      <table class="data-table records-table">
        <colgroup><col style="width:13%"><col style="width:32%"><col style="width:15%"><col style="width:25%"><col style="width:15%"></colgroup>
        <thead><tr><th>发生时间</th><th>记录</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead>
        <tbody>${curTbody}</tbody>
      </table>
    </div>
    ${curMoreBtn}
    ${earlierBlock}`;
}

/** 重写 Git 视图加载按钮文案为统一口径。 */
function renderGitViewUnified() {
  const raw = window._origRenderGitView ? window._origRenderGitView() : '';
  return raw.replace(/加载更多（剩余\s*(\d+)\s*条）/g, '还有 $1 条');
}

/** 重写成员与分工任职历史文案为统一口径。 */
function renderTeamViewUnified() {
  const raw = window._origRenderTeamView ? window._origRenderTeamView() : '';
  return raw.replace(/<summary>过往任职\s*·\s*(\d+)\s*条<\/summary>/g, '<summary>任职历史 · $1 条</summary>');
}


/** 比较两个会话的展示先后顺序：优先按最近时间，无时间排后，再按条数。 */
function compareSessions(a, b) {
  if (a.lastAt && b.lastAt) return b.lastAt.localeCompare(a.lastAt);
  if (a.lastAt) return -1;
  if (b.lastAt) return 1;
  return b.count - a.count;
}

/** 检查记录列表中是否已存在指定编号的记录。 */
function hasRecordId(records, id) {
  for (const r of records) if (r.id === id) return true;
  return false;
}

/** 检查会话记录中是否全为已核实状态。 */
function isSessionAllVerified(records) {
  for (const r of records) if (r.status === 'pending') return false;
  return true;
}

/** 初始化服务返回的会话字典。 */
function initServerSessionsMap(serverSessions) {
  const map = new Map();
  for (const s of serverSessions) {
    if (s && s.sessionRef) {
      map.set(s.sessionRef, {
        sessionRef: s.sessionRef, source: '', count: Number(s.count) || 0,
        lastAt: s.lastAt || '', lastSummary: '', pendingCount: 0, records: []
      });
    }
  }
  return map;
}

/** 更新会话的最新发生时间与摘要。 */
function updateSessionLatest(sess, occurredAt, content) {
  if (!occurredAt) return;
  if (!sess.lastAt || occurredAt > sess.lastAt) {
    sess.lastAt = occurredAt;
    if (content) sess.lastSummary = content;
  }
}

/** 将单条事实记录合并到会话统计对象中。 */
function mergeRecordIntoSession(sess, r, hasServerSessions) {
  if (hasRecordId(sess.records, r.id)) return;
  sess.records.push(r);
  if (!hasServerSessions) sess.count += 1;
  if (r.status === 'pending') sess.pendingCount += 1;
  if (!sess.source) sess.source = r.tool || '';
  if (!sess.lastSummary) sess.lastSummary = r.content || '';
  updateSessionLatest(sess, r.occurredAt, r.content);
}

/** 整理项目原始事实记录为会话聚合模型。 */
function c02DeriveProjectSessions(proj) {
  const serverSessions = proj.observationSessions || [];
  const map = initServerSessionsMap(serverSessions);
  const allRecords = (proj.rawRecords || []).concat(proj.pendingRecords || []);
  const hasServer = serverSessions.length > 0;

  for (const r of allRecords) {
    const sRef = r.sessionRef || r.session || '未命名会话';
    let sess = map.get(sRef);
    if (!sess) {
      sess = { sessionRef: sRef, source: '', count: 0, lastAt: '', lastSummary: '', pendingCount: 0, records: [] };
      map.set(sRef, sess);
    }
    mergeRecordIntoSession(sess, r, hasServer);
  }

  const result = Array.from(map.values());
  result.sort(compareSessions);
  return result;
}

/** 判断单条会话是否匹配当前搜索关键字。 */
function isSessionMatched(s, q) {
  if (!q) return true;
  if (s.sessionRef.toLowerCase().includes(q)) return true;
  if (humanizeSource(s.source).toLowerCase().includes(q)) return true;
  if (cleanMachineNames(s.lastSummary).toLowerCase().includes(q)) return true;
  return false;
}

/** 检查会话时间是否落在指定时间范围中；无时间的会话始终视为在范围内。 */
function isSessionInTimeScope(s, scope, offsets) {
  if (!s.lastAt || scope === 'all') return true;
  return checkDateInScope(s.lastAt, scope, offsets);
}

/** 检查会话在待核实页签下是否应予跳过。 */
function shouldSkipPendingSession(s, isPendingTab) {
  if (!isPendingTab) return false;
  return s.pendingCount === 0 && isSessionAllVerified(s.records);
}

/** 筛选时间范围与搜索关键词的会话列表；无时间的会话始终展示。 */
function filterScopedSessions(sessions, state, query) {
  const matched = [];
  const q = (query || '').toLowerCase().trim();
  const offsets = { week: state.rawRecordsWeekOffset, month: state.rawRecordsMonthOffset };
  const isPendingTab = (state.rawRecordsTab || AppState.rawRecordsTab) === 'pending';

  for (const s of sessions) {
    if (shouldSkipPendingSession(s, isPendingTab)) continue;
    if (!isSessionInTimeScope(s, state.rawRecordsScope, offsets)) continue;
    if (isSessionMatched(s, q)) matched.push(s);
  }
  return matched;
}

/** 渲染原始记录会话模式下的列表表格。 */
function renderSessionListTable(sessions, proj) {
  if (sessions.length === 0) {
    return `<div class="table-responsive records-table-wrap">
      <table class="data-table records-table">
        <colgroup><col style="width:25%"><col style="width:15%"><col style="width:12%"><col style="width:18%"><col style="width:20%"><col style="width:10%"></colgroup>
        <thead><tr><th>会话</th><th>来源</th><th>条数</th><th>最近活动</th><th>最新概要</th><th>操作</th></tr></thead>
        <tbody><tr><td colspan="6" class="table-empty">当前范围暂无会话记录</td></tr></tbody>
      </table>
    </div>`;
  }
  const rows = [];
  for (const s of sessions) {
    const src = humanizeSource(s.source);
    const timeText = s.lastAt ? escapeHtml(s.lastAt.replace('T', ' ').slice(0, 19)) : '<span style="color:var(--text-muted);">时间未记录</span>';
    const cleanSum = cleanMachineNames(s.lastSummary || '工具活动');
    const pendingPill = s.pendingCount > 0 ? ` <span class="badge badge-warning" style="font-size:11px;">待核实 ${s.pendingCount}</span>` : '';
    rows.push(`<tr>
      <td><strong>${escapeHtml(s.sessionRef)}</strong>${pendingPill}</td>
      <td>${escapeHtml(src)}</td>
      <td>${s.count} 条</td>
      <td>${timeText}</td>
      <td title="${escapeHtml(cleanSum)}">${escapeHtml(cleanSum)}</td>
      <td><button type="button" class="btn-subtle" onclick="openSessionDetail('${escapeHtml(s.sessionRef)}')">查看记录 ▶</button></td>
    </tr>`);
  }
  return `<div class="table-responsive records-table-wrap">
    <table class="data-table records-table">
      <colgroup><col style="width:25%"><col style="width:15%"><col style="width:12%"><col style="width:18%"><col style="width:20%"><col style="width:10%"></colgroup>
      <thead><tr><th>会话</th><th>来源</th><th>条数</th><th>最近活动</th><th>最新概要</th><th>操作</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
  </div>`;
}

/** 收集指定会话内的过滤后记录集合。 */
function collectSessionDetailRecords(proj, sessionRef, isPending, q) {
  const records = [];
  const all = (isPending && proj.pendingRecords && proj.pendingRecords.length > 0)
    ? proj.pendingRecords : (proj.rawRecords || []);
  for (const r of all) {
    const match = (r.sessionRef === sessionRef || r.session === sessionRef);
    if (match && isRecordMatched(r, q)) records.push(r);
  }
  return records;
}

/** 渲染点进某会话后的会话记录详情视图。 */
function renderSessionDetailView(proj, sessionRef) {
  const isPending = (AppState.rawRecordsTab === 'pending');
  const q = (AppState.rawRecordsSearch || '').toLowerCase().trim();
  const records = collectSessionDetailRecords(proj, sessionRef, isPending, q);

  const state = getTimeScopeState();
  const pageSize = 20, total = records.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (state.rawRecordsPage > totalPages) state.rawRecordsPage = totalPages;
  const startIdx = (state.rawRecordsPage - 1) * pageSize;
  const pageItems = records.slice(startIdx, startIdx + pageSize);

  const rows = [];
  for (const rec of pageItems) rows.push(renderRecordRow(rec, proj));
  const tbodyHtml = rows.length ? rows.join('') : '<tr><td colspan="5" class="table-empty">当前会话暂无匹配记录</td></tr>';

  const tableHtml = `<div class="table-responsive records-table-wrap">
    <table class="data-table records-table">
      <colgroup><col style="width:13%"><col style="width:32%"><col style="width:15%"><col style="width:25%"><col style="width:15%"></colgroup>
      <thead><tr><th>发生时间</th><th>记录</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead>
      <tbody>${tbodyHtml}</tbody>
    </table>
  </div>`;

  const paginationHtml = renderPaginationBar(total, pageSize, state.rawRecordsPage, 'changeRawRecordsPage');

  return `<div style="display:flex; flex-direction:column; gap:8px;">
    <div style="display:flex; align-items:center; justify-content:space-between; padding:4px 0 8px 0; border-bottom:1px solid var(--border-subtle,#e1e4e8);">
      <div style="display:flex; align-items:center; gap:8px;">
        <button type="button" class="btn-subtle" onclick="closeSessionDetail()">◀ 返回会话列表</button>
        <span style="font-weight:600;">会话：${escapeHtml(sessionRef)}</span>
        <span style="font-size:12px; color:var(--text-muted);">(当前会话共 ${records.length} 条记录)</span>
      </div>
    </div>
    ${tableHtml}
    ${paginationHtml}
  </div>`;
}

/** 渲染会话聚合主视图（带分页与时间过滤）。 */
function renderSessionListView(proj) {
  const state = getTimeScopeState();
  const allSessions = c02DeriveProjectSessions(proj);
  const q = (AppState.rawRecordsSearch || '').toLowerCase().trim();
  const filtered = filterScopedSessions(allSessions, state, q);

  const pageSize = 20, total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  if (state.rawRecordsPage > totalPages) state.rawRecordsPage = totalPages;
  const startIdx = (state.rawRecordsPage - 1) * pageSize;
  const pageItems = filtered.slice(startIdx, startIdx + pageSize);

  const tableHtml = renderSessionListTable(pageItems, proj);
  const paging = renderPaginationBar(total, pageSize, state.rawRecordsPage, 'changeRawRecordsPage');
  return `${tableHtml}${paging}`;
}

/** 打开特定会话的记录详情。 */
function openSessionDetail(sessionRef) {
  AppState.currentSessionRef = sessionRef;
  AppState.rawRecordsPage = 1;
  if (typeof renderCurrentView === 'function') renderCurrentView();
}
window.openSessionDetail = openSessionDetail;

/** 关闭当前会话详情并返回会话列表。 */
function closeSessionDetail() {
  AppState.currentSessionRef = null;
  AppState.rawRecordsPage = 1;
  if (typeof renderCurrentView === 'function') renderCurrentView();
}
window.closeSessionDetail = closeSessionDetail;

if (typeof window !== 'undefined') {
  window.renderRecordRow = renderRecordRow;
  window.renderSessionListView = renderSessionListView;
  window.renderSessionDetailView = renderSessionDetailView;
  window.c02DeriveProjectSessions = c02DeriveProjectSessions;
  window.renderRawRecordsTableContent = renderRawRecordsTableContent;

  window._origRenderGitView = window.renderGitView;
  window.renderGitView = renderGitViewUnified;

  window._origRenderTeamView = window.renderTeamView;
  window.renderTeamView = renderTeamViewUnified;
}
