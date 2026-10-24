/**
 * P08 原始事实记录：全部/待核对页签、搜索、表格与真实归属入口。
 */

/** 渲染原始记录页：没有记录时显示空态，有记录时给出检索与表格。 */
function renderRawRecordsView() {
  const proj = getProject();
  if (proj.rawRecords.length === 0) return renderRawRecordsEmpty();
  return `
    <div style="display:flex; flex-direction:column; gap:16px;">
      ${renderRawRecordsToolbar()}
      ${renderRawRecordsTabs(proj)}
      <div id="raw-records-table-area">${renderRawRecordsTableContent(proj)}</div>
    </div>
  `;
}

/** 原始记录空态：等待采集或模块同步后再展示；不提供示例恢复。 */
function renderRawRecordsEmpty() {
  return `
    <div style="display:flex; flex-direction:column; gap:16px;">
      <div class="page-title-row"><div><h1 class="page-title">原始事实记录</h1></div></div>
      <div class="empty-state-card">
        <h2>暂无原始事实记录</h2>
        <p>当前项目还没有采集到任何待确认或已归属的原始事实条目。</p>
      </div>
    </div>
  `;
}

/** 记录页工具栏：标题与搜索框；搜索框独立存在，局部刷新时不重建。 */
function renderRawRecordsToolbar() {
  return `
    <div class="page-title-row raw-records-toolbar">
      <div><h1 class="page-title">原始事实记录</h1></div>
      <div style="display:flex; align-items:center; gap:8px;">
        <input type="search" id="raw-records-search-input" aria-label="搜索记录" placeholder="搜索内容或来源"
          value="${escapeHtml(AppState.rawRecordsSearch)}" oninput="handleRawRecordsSearch(this.value)" style="width:200px;">
      </div>
    </div>
  `;
}

/** 全部 / 待核对双页签；计数与表格来自同一数据来源。 */
function renderRawRecordsTabs(proj) {
  const pending = proj.rawRecords.filter(/** 统计待核对记录。 */ (record) => record.status === 'pending').length;
  return `
    <div class="raw-records-tabs">
      <button class="raw-tab-btn ${AppState.rawRecordsTab === 'all' ? 'active' : ''}" id="tab-btn-all"
        onclick="setRawRecordsTab('all')">全部记录 (${proj.rawRecords.length})</button>
      <button class="raw-tab-btn ${AppState.rawRecordsTab === 'pending' ? 'active' : ''}" id="tab-btn-pending"
        onclick="setRawRecordsTab('pending')">待核对归属 (${pending})</button>
    </div>
  `;
}

/** 表格内容：按页签与关键字过滤后逐行渲染；无匹配时给出表内空态。 */
function renderRawRecordsTableContent(proj) {
  const records = filterRecords(proj.rawRecords);
  return `
    <div class="table-responsive records-table-wrap">
      <table class="data-table records-table">
        <colgroup><col style="width:14%"><col style="width:34%"><col style="width:16%"><col style="width:25%"><col style="width:11%"></colgroup>
        <thead><tr><th>发生时间</th><th>发生了什么</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead>
        <tbody>${records.length > 0 ? records.map(/** 渲染一条记录。 */ (record) => renderRecordRow(record, proj)).join('')
          : '<tr><td colspan="5" class="table-empty">暂无匹配的原始记录</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

/** 按页签与关键字筛选记录；关键字匹配摘要、正文、编号与来源工具。 */
function filterRecords(records) {
  const byTab = AppState.rawRecordsTab === 'pending'
    ? records.filter(/** 只看待核对。 */ (record) => record.status === 'pending')
    : records;
  if (!AppState.rawRecordsSearch) return byTab;
  const query = AppState.rawRecordsSearch.toLowerCase().trim();
  return byTab.filter(/** 任一字段包含关键字即保留。 */ (record) => [record.content, recordSummary(record), record.id, record.tool]
    .some(/** 字段包含关键字。 */ (value) => String(value || '').toLowerCase().includes(query)));
}

/** 局部刷新表格与页签计数，不重建搜索框，保持焦点与输入法状态。 */
function updateRawRecordsTable() {
  const proj = getProject();
  const area = document.getElementById('raw-records-table-area');
  if (area) area.innerHTML = renderRawRecordsTableContent(proj);
  updateTabCounts(proj);
  updateTopBar();
}

/** 写回两个页签的记录计数。 */
function updateTabCounts(proj) {
  const pending = proj.rawRecords.filter(/** 统计待核对。 */ (record) => record.status === 'pending').length;
  const allTab = document.getElementById('tab-btn-all');
  const pendingTab = document.getElementById('tab-btn-pending');
  if (allTab) allTab.textContent = `全部记录 (${proj.rawRecords.length})`;
  if (pendingTab) pendingTab.textContent = `待核对归属 (${pending})`;
}

/** 切换页签：只改高亮与表格，不重建工具栏。 */
function setRawRecordsTab(tab) {
  AppState.rawRecordsTab = tab;
  const allTab = document.getElementById('tab-btn-all');
  const pendingTab = document.getElementById('tab-btn-pending');
  if (allTab) allTab.classList.toggle('active', tab === 'all');
  if (pendingTab) pendingTab.classList.toggle('active', tab === 'pending');
  updateRawRecordsTable();
}

/** 搜索输入：只刷新表格。 */
function handleRawRecordsSearch(value) {
  AppState.rawRecordsSearch = value;
  updateRawRecordsTable();
}

/** 确认归属：与修改归属走同一真实入口。 */
function confirmRecordAssignment(recordId) {
  reassignRecord(recordId);
}

/** 打开真实归属面板；记录缺少观察编号时如实说明无法写入。 */
function reassignRecord(recordId) {
  const proj = getProject();
  const record = proj.rawRecords.find(/** 找目标记录。 */ (item) => item.id === recordId);
  if (!record) return;
  if (!record.observationId) {
    showModal({
      title: '无法写入归属',
      content: '<p>该记录没有对应的观察编号，不能写入归属。请以真实记录区块中的“指定步骤”完成归属。</p>',
      confirmText: '关闭'
    });
    return;
  }
  if (typeof c02OpenAssign === 'function') {
    void c02OpenAssign(record.observationId);
    return;
  }
  alertServiceUnavailable('修改记录归属');
}
