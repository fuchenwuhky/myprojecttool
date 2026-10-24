/**
 * C02 记录页：把记录页空态卡片替换为带筛选的真实表格，支持类型/会话筛选与加载更多。
 */

/** 记录页状态；与浮层面板状态分开，互不影响。 */
function c02PageRecordsState() {
  if (!window.__c02PageState) {
    window.__c02PageState = { mode: 'all', kind: null, sessionRef: null, kinds: [], sessions: [], items: [], cursor: null, total: 0, visibleAt: {} };
  }
  return window.__c02PageState;
}

/** 记录首次在界面出现的时刻；同一记录重复加载沿用首次可见时间。 */
function c02VisibleAtOf(state, id) {
  if (!state.visibleAt) state.visibleAt = {};
  if (!state.visibleAt[id]) state.visibleAt[id] = new Date().toISOString();
  return state.visibleAt[id];
}

/** 记录页查询参数：模式 + 类型 + 会话 + 每页 100。 */
function c02PageRecordParams(projectId, state) {
  var params = { projectId: projectId, limit: 100 };
  if (state.mode === 'pending') params.pendingOnly = true;
  if (state.mode === 'today') params.since = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  if (state.kind) params.kind = state.kind;
  if (state.sessionRef) params.sessionRef = state.sessionRef;
  if (state.cursor) params.cursor = state.cursor;
  return params;
}

/** 记录页筛选条：模式按钮 + 类型/会话下拉。 */
function c02PageFiltersHtml(state) {
  var modes = '<div style="display:flex;gap:6px">';
  var keys = ['all', 'pending', 'today'];
  for (var i = 0; i < keys.length; i += 1) {
    var bg = keys[i] === state.mode ? '#e0e7ff' : '#f9fafb';
    modes += '<button data-c02-page-filter="' + keys[i] + '" style="border:1px solid #e5e7eb;border-radius:6px;'
      + 'background:' + bg + ';cursor:pointer">' + c02ModeLabel(keys[i]) + '</button>';
  }
  modes += '</div>';
  return modes + c02KindSelectHtml(state) + c02SessionSelectHtml(state);
}

/** 转义外部文本；摘要来自日志，不能当 HTML 直接插入。 */
function c02Escape(value) {
  return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 记一条时间；缺失时如实写未提供，不用当前时间补位。 */
function c02TimeText(value) {
  return value ? new Date(value).toLocaleString() : '未提供';
}

/** 记录页表格行：发生、接收、可见三个时间分开，步骤只显示名称或“未知”。 */
function c02PageRowsHtml(state, items) {
  return items.map(/** 渲染一行。 */ function row(item) {
    var step = item.attributedStageName || '未知';
    var mark = item.pendingReview ? '待核对' : '已归属';
    return '<tr><td>' + c02Escape(c02TimeText(item.occurredAt)) + '</td><td>' + c02Escape(c02TimeText(item.receivedAt))
      + '</td><td>' + c02Escape(c02TimeText(c02VisibleAtOf(state, item.id))) + '</td><td>' + c02Escape(item.kind)
      + '</td><td>' + c02Escape(step) + '</td><td>' + c02Escape(item.summary) + '</td><td>' + mark + '</td></tr>';
  }).join('');
}

/** 记录页正文：标题、筛选、表格、加载更多。 */
function c02RecordsPageHtml(state, items) {
  var table = '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
    + '<th>发生时间</th><th>接收时间</th><th>可见时间</th><th>类型</th><th>步骤</th><th>摘要</th><th>状态</th></tr></thead><tbody>'
    + c02PageRowsHtml(state, items) + '</tbody></table>';
  var more = state.cursor ? '<button data-c02-page-more style="margin-top:8px;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">加载更多</button>' : '';
  return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">'
    + '<strong>真实记录 · 已加载 ' + items.length + ' / 共 ' + state.total + ' 条</strong>'
    + '<button data-c02-page-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">刷新</button></div>'
    + c02PageFiltersHtml(state) + table + more;
}

/** 取结果里的 items；结构不符时返回空数组。 */
function c02ResultItems(result) {
  if (!result || !result.data || !result.data.items) return [];
  return result.data.items;
}

/** 记录页数据：会话与类型分布，只在首次加载时取。 */
async function c02LoadPageFilters(bridge, projectId, state) {
  if (state.kinds.length === 0) {
    state.kinds = c02ResultItems(await bridge.observationKinds({ projectId: projectId }));
  }
  if (state.sessions.length === 0) {
    state.sessions = c02ResultItems(await bridge.observationSessions({ projectId: projectId }));
  }
  var overview = await bridge.projectOverview({ projectId: projectId });
  if (overview && overview.data) state.total = overview.data.records;
}

/** 取下一页游标；没有分页信息时为空。 */
function c02NextCursor(page) {
  return page && page.data ? page.data.nextCursor : null;
}

/** 拉取并渲染记录页；记录页已由页面模块渲染真实表格或真实空态时不再覆盖。 */
async function c02LoadRecordsPage(mode) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  var card = document.querySelector('.empty-state-card');
  if (!bridge || projectId === null || !card) return;
  var generation = c02Generation();
  var state = c02PageRecordsState();
  if (mode) state.mode = mode;
  state.cursor = null;
  try {
    await c02LoadPageFilters(bridge, projectId, state);
    if (c02Stale(generation)) return;
    var page = await bridge.listObservations(c02PageRecordParams(projectId, state));
    if (c02Stale(generation)) return;
    state.items = c02ItemsOf(page);
    state.cursor = c02NextCursor(page);
    if (state.items.length === 0) return;
    card.innerHTML = c02RecordsPageHtml(state, state.items);
    c02WirePageFilters(card, state);
  } catch { /* 读取失败保留原空态 */ }
}

/** 记录页“加载更多”：追加下一页；项目已切换时丢弃结果。 */
async function c02LoadMoreRecordsPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  var state = c02PageRecordsState();
  if (!bridge || projectId === null || !state.cursor) return;
  var generation = c02Generation();
  try {
    var page = await bridge.listObservations(c02PageRecordParams(projectId, state));
    if (c02Stale(generation)) return;
    state.items = state.items.concat(c02ItemsOf(page));
    state.cursor = c02NextCursor(page);
    var card = document.querySelector('.empty-state-card');
    if (card) {
      card.innerHTML = c02RecordsPageHtml(state, state.items);
      c02WirePageFilters(card, state);
    }
  } catch { /* 加载更多失败保留已加载内容 */ }
}

/** 绑定记录页筛选与按钮。 */
function c02WirePageFilters(card, state) {
  var buttons = card.querySelectorAll('[data-c02-page-filter]');
  for (var i = 0; i < buttons.length; i += 1) {
    buttons[i].onclick = /** 切换模式。 */ function click() {
      void c02LoadRecordsPage(this.getAttribute('data-c02-page-filter'));
    };
  }
  var kind = card.querySelector('[data-c02-kind]');
  if (kind) kind.onchange = /** 切换类型。 */ function change(event) {
    state.kind = event.target.value || null;
    void c02LoadRecordsPage();
  };
  var session = card.querySelector('[data-c02-session]');
  if (session) session.onchange = /** 切换会话。 */ function change(event) {
    state.sessionRef = event.target.value || null;
    void c02LoadRecordsPage();
  };
  var refresh = card.querySelector('[data-c02-page-refresh]');
  if (refresh) refresh.onclick = /** 重新拉取。 */ function click() { void c02LoadRecordsPage(); };
  var more = card.querySelector('[data-c02-page-more]');
  if (more) more.onclick = /** 加载更多。 */ function click() { void c02LoadMoreRecordsPage(); };
}
