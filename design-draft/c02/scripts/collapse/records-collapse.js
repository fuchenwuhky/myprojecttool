/**
 * 原始记录与成品证据折叠分段渲染器 (scripts/collapse/records-collapse.js)
 * 承载 P08 原始事实记录、P06 成品与证据以及 Git/Team 视图的分段扩展。
 */

/** 渲染原始记录详情展开折叠块。 */
function renderRecordDetails(rec, pending, locked) {
  const pendingBtn = pending ? '' : `<button class="btn-subtle" data-view-action="mark-pending" data-id="${escapeHtml(rec.id)}" ${locked ? 'disabled' : ''}>设为待核对</button>`;
  return `<details class="record-details"><summary>${escapeHtml(rec.type)} · 查看原文</summary>
    <p>${escapeHtml(rec.content)}</p>
    <dl><dt>记录编号</dt><dd>${escapeHtml(rec.id)}</dd><dt>来源</dt><dd>${escapeHtml(rec.tool)}</dd>
      <dt>会话</dt><dd>${escapeHtml(rec.session)}</dd><dt>发生时间</dt><dd>${escapeHtml(rec.occurredAt)}</dd>
      <dt>接收时间</dt><dd>${escapeHtml(rec.receivedAt)}</dd><dt>归属</dt><dd>${escapeHtml(rec.associatedNode)}</dd></dl>
    ${pendingBtn}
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
  for (const n of nodes) {
    if (n.id === targetId) return n;
  }
  return null;
}

/** 重写 P08 单行渲染：状态与操作并排在右侧单元格居中对齐。 */
function renderRecordRow(rec, proj) {
  const pending = rec.status === 'pending';
  const node = findRecordNode(proj.nodes, rec.associatedNode);
  const locked = AppState.scenario === 'no_permission';
  const date = shortDate(rec.occurredAt);
  const cleanTool = rec.tool.replace(/\s*v\d[\d.]*/g, '').replace(/\s*[（(].*?[）)]/g, '');
  const taskHtml = renderRecordTaskLink(node, pending);
  const statusLabel = pending ? '待核对' : '已确认';
  const actionLabel = pending ? '确认归属' : '修改归属';
  const actionAction = pending ? 'confirm-record' : 'reassign-record';

  return `<tr data-record-id="${escapeHtml(rec.id)}">
    <td class="record-time"><span class="record-primary">${escapeHtml(date.split(' ')[0])}</span><span class="record-secondary">${escapeHtml(date.split(' ')[1] || '发生时间未知')}</span></td>
    <td><strong class="record-summary record-primary" title="${escapeHtml(recordSummary(rec))}">${escapeHtml(recordSummary(rec))}</strong>
      ${renderRecordDetails(rec, pending, locked)}
    </td>
    <td>${escapeHtml(cleanTool)}</td>
    <td><div class="record-assignment"><div class="record-primary">${taskHtml}</div></div></td>
    <td class="record-action"><div class="record-action-group"><span class="record-secondary record-status-inline ${pending ? 'pending' : ''}">${statusLabel}</span><button class="btn-subtle" data-view-action="${actionAction}" data-id="${escapeHtml(rec.id)}" ${locked ? 'disabled' : ''}>${actionLabel}</button></div></td>
  </tr>`;
}

/** 过滤待核对或全部原始记录。 */
function getRecordsByTab(records, tab) {
  if (tab !== 'pending') return records;
  const list = [];
  for (const r of records) {
    if (r.status === 'pending') list.push(r);
  }
  return list;
}

/** 过滤原始事实记录条目。 */
function filterRawRecordsList(records, tab, q) {
  const list = getRecordsByTab(records, tab);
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
  const recordsToShow = filterRawRecordsList(proj.rawRecords, AppState.rawRecordsTab, q);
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

if (typeof window !== 'undefined') {
  window.renderRecordRow = renderRecordRow;
  window.renderRawRecordsTableContent = renderRawRecordsTableContent;

  window._origRenderGitView = window.renderGitView;
  window.renderGitView = renderGitViewUnified;

  window._origRenderTeamView = window.renderTeamView;
  window.renderTeamView = renderTeamViewUnified;
}
