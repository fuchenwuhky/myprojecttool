/**
 * C02 生产渲染层 - 成品证据与原始事实记录视图
 * 包含交付物多维检索与只读排版预览、原始事实记录多页签列表与归属任务确认操作。
 */

/** 根据阶段、文件类型与所属工序筛选交付物证据清单。 */
function filterArtifactsList(artifacts, filter) {
  const result = [];
  for (const a of artifacts) {
    if (filter.stage !== 'all' && c02StageOf(a.path) !== filter.stage) continue;
    if (filter.type !== 'all' && a.type !== filter.type) continue;
    if (filter.node !== 'all' && a.nodeId !== filter.node) continue;
    result.push(a);
  }
  return result;
}

/** 由文件路径取周期标记；路径里没有 C0x 段时归入「未标注周期」。 */
function c02StageOf(path) {
  const match = String(path || '').toUpperCase().match(/\/C0(\d)\//);
  return match ? `C0${match[1]}` : 'unknown';
}

/** 渲染文件类型筛选下拉项；选项按当前证据清单里真实出现的扩展名生成。 */
function renderArtifactTypeOptions(currentType, artifacts) {
  const seen = [];
  for (const art of artifacts || []) {
    if (seen.indexOf(art.type) < 0) seen.push(art.type);
  }
  seen.sort();
  const opts = [`<option value="all" ${currentType === 'all' ? 'selected' : ''}>所有类型</option>`];
  for (const ext of seen) {
    const sel = currentType === ext ? 'selected' : '';
    opts.push(`<option value="${escapeHtml(ext)}" ${sel}>${escapeHtml(c02ArtifactKind('.' + ext))}</option>`);
  }
  return opts.join('');
}

/** 渲染所属工序节点筛选下拉项。 */
function renderArtifactNodeOptions(nodes, currentNode) {
  const opts = ['<option value="all">全部工序节点</option>'];
  for (const n of nodes) {
    const sel = currentNode === n.id ? 'selected' : '';
    opts.push(`<option value="${escapeHtml(n.id)}" ${sel}>${escapeHtml(n.title)}</option>`);
  }
  return opts.join('');
}

/** 渲染所属阶段筛选下拉项；选项按当前证据路径里真实出现的周期生成。 */
function renderArtifactStageOptions(currentStage, artifacts) {
  const seen = [];
  for (const art of artifacts || []) {
    const stage = c02StageOf(art.path);
    if (seen.indexOf(stage) < 0) seen.push(stage);
  }
  seen.sort();
  const opts = [`<option value="all" ${currentStage === 'all' ? 'selected' : ''}>所有阶段</option>`];
  for (const stage of seen) {
    const sel = currentStage === stage ? 'selected' : '';
    const label = stage === 'unknown' ? '路径未标注周期' : stage;
    opts.push(`<option value="${escapeHtml(stage)}" ${sel}>${escapeHtml(label)}</option>`);
  }
  return opts.join('');
}

/** 渲染成品与证据顶部的多维筛选工具栏。 */
function renderArtifactsFilterBar(proj, filter, totalCount) {
  const stageOpts = renderArtifactStageOptions(filter.stage, proj.artifacts);
  const nodeOpts = renderArtifactNodeOptions(proj.nodes, filter.node);
  const typeOpts = renderArtifactTypeOptions(filter.type, proj.artifacts);

  return `<div class="evidence-filter-bar">
    <div style="display:flex; align-items:center; gap:6px;">
      <label style="font-size:12px; color:var(--text-muted);">所属阶段:</label>
      <select onchange="handleArtifactStageFilter(this.value)">${stageOpts}</select>
    </div>
    <div style="display:flex; align-items:center; gap:6px;">
      <label style="font-size:12px; color:var(--text-muted);">所属节点:</label>
      <select onchange="handleArtifactNodeFilter(this.value)">${nodeOpts}</select>
    </div>
    <div style="display:flex; align-items:center; gap:6px;">
      <label style="font-size:12px; color:var(--text-muted);">文件类型:</label>
      <select onchange="handleArtifactTypeFilter(this.value)">${typeOpts}</select>
    </div>
    <span style="margin-left:auto; font-size:12px; color:var(--text-muted);">共显示 ${totalCount} 项</span>
  </div>`;
}

/** 渲染 Markdown 类型交付物排版阅读正文。 */
function renderArtifactMarkdownContent(art) {
  return `<article class="markdown-rendered-view artifact-markdown-view">${renderMarkdownToHtml(art.previewContent)}</article>`;
}

/** 渲染图片类型交付物正文；服务没给 dataUrl 时如实说明，不补占位图。 */
function renderArtifactImageContent(art) {
  if (!art.imageSrc) {
    return `<div class="artifact-unavailable"><strong>服务没有返回这张图片的可预览内容</strong><p>文件路径：${escapeHtml(art.path)}</p></div>`;
  }
  return `<div class="artifact-image-pane">
    <div class="artifact-image-wrap">
      <img src="${escapeHtml(art.imageSrc)}" alt="${escapeHtml(art.title)}" class="artifact-preview-img">
    </div>
    <p class="artifact-image-caption">${escapeHtml(art.path)}</p>
  </div>`;
}

/** 渲染不支持预览的格式说明；大小与哈希都取服务返回值。 */
function renderArtifactUnsupportedContent(art) {
  return `<div class="artifact-unavailable">
    <strong>此格式不在只读预览范围内</strong>
    <p>${escapeHtml(art.typeLabel)}，服务未提供正文预览。</p>
    <div class="artifact-file-specs">文件大小：${escapeHtml(art.sizeText)} · SHA-256：<code>${escapeHtml(art.sha256 || '服务未提供')}</code></div>
  </div>`;
}

/** 渲染正在读取或读取失败的状态；失败给真实原因与重新读取入口。 */
function renderArtifactReadState(art) {
  const reason = (window.__c02SliceErrors || {}).artifactDoc || '服务未返回文件内容';
  return `<div class="artifact-unavailable">
    <strong>文件内容读取失败</strong>
    <p>${escapeHtml(reason)}。真实文件没有被改动。</p>
    <button type="button" class="btn-secondary" style="margin-top:8px;" onclick="previewArtifact('${art.id}', true)">重新读取</button>
  </div>`;
}

/** 根据读取到的真实内容分发交付物预览正文。 */
function renderArtifactBodyContent(art) {
  if (art.docState === 'loading') return '<p class="secondary-text">正在读取文件内容…</p>';
  if (art.docState === 'failed') return renderArtifactReadState(art);
  if (!art.previewable) return renderArtifactUnsupportedContent(art);
  if (art.imageSrc) return renderArtifactImageContent(art);
  if (art.previewContent === null || art.previewContent === undefined) return '<p class="secondary-text">尚未读取文件内容。</p>';
  if (art.type === 'md') return renderArtifactMarkdownContent(art);
  return `<pre class="artifact-text artifact-log-pre">${escapeHtml(art.previewContent)}</pre>`;
}

/** 渲染选中交付物的元信息横条：类型、版本关联与实算哈希。 */
function renderArtifactMetaBar(art) {
  const shortSha = art.sha256 ? `${art.sha256.slice(0, 8)}...` : '服务未提供';
  return `<div class="artifact-meta-bar">
    <span class="meta-item"><strong>类型：</strong>${escapeHtml(art.typeLabel || art.type)}（${escapeHtml(art.typeName || '')}）</span>
    <span class="meta-item"><strong>版本：</strong>${escapeHtml(art.versionText || '未关联保存版本')}</span>
    <span class="meta-item"><strong>SHA-256：</strong><code>${escapeHtml(shortSha)}</code></span>
  </div>`;
}

/** 渲染交付物右侧只读阅读与预览面板。 */
function renderArtifactPreviewPane(selectedArtifact) {
  if (!selectedArtifact) return '<div class="artifact-empty-pane">请在左侧选择要查看的成品或证据</div>';
  const metaBarHtml = renderArtifactMetaBar(selectedArtifact);
  const bodyHtml = renderArtifactBodyContent(selectedArtifact);
  const nodeAction = selectedArtifact.nodeId
    ? `<button class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${escapeHtml(selectedArtifact.nodeId)}' })">查看所属任务 →</button>`
    : '<span class="secondary-text" style="font-size:12px;">未登记所属节点</span>';

  return `<section class="artifact-reader">
    <div class="artifact-reader-heading">
      <h2 class="artifact-reader-title" title="${escapeHtml(selectedArtifact.title)}">${escapeHtml(selectedArtifact.title)}</h2>
      ${nodeAction}
    </div>
    ${metaBarHtml}
    <details class="artifact-metadata">
      <summary>完整文件校验值与信息</summary>
      <dl>
        <dt>文件路径</dt><dd><code>${escapeHtml(selectedArtifact.path)}</code></dd>
        <dt>大小</dt><dd>${escapeHtml(selectedArtifact.sizeText)}</dd>
        <dt>修改日期</dt><dd>${escapeHtml(selectedArtifact.date || '未提供')}</dd>
        <dt>类别</dt><dd>${escapeHtml(selectedArtifact.typeName || '未提供')}</dd>
        <dt>版本关联</dt><dd>${escapeHtml(selectedArtifact.versionText || '未关联保存版本')}</dd>
        <dt>SHA-256</dt><dd><code>${escapeHtml(selectedArtifact.sha256 || '服务未提供')}</code></dd>
      </dl>
    </details>
    ${bodyHtml}
  </section>`;
}

/** 查找当前处于选中预览状态的交付物对象。 */
function findSelectedArtifact(filtered, artifacts) {
  for (const a of filtered) if (a.id === AppState.selectedArtifactId) return a;
  return filtered[0] || artifacts[0] || null;
}

/** 渲染单个成品交付物选择卡片。 */
function renderSingleArtifactCard(art, isSelected) {
  const dateStr = shortDate(art.createdAt || art.timestamp);
  const cleanTitle = art.title.replace(/^[A-Z]+-\d+-\d+\s+/, '');
  const selClass = isSelected ? 'selected' : '';

  return `<button type="button" class="artifact-card-item ${selClass}" onclick="previewArtifact('${art.id}')">
    <div class="artifact-card-title" title="${escapeHtml(art.title)}">${escapeHtml(cleanTitle)}</div>
    <div class="artifact-card-subline">
      <span class="artifact-card-type">${escapeHtml(art.typeLabel || art.typeName || art.type)}</span>
      <span class="artifact-card-time">${escapeHtml(dateStr)}</span>
      <span class="artifact-card-size">${escapeHtml(art.sizeText || '')}</span>
    </div>
  </button>`;
}

/** 渲染成品交付物卡片列表集合。 */
function renderArtifactCardList(artifacts, selectedArtifact) {
  if (!artifacts.length) return '<div class="table-empty" style="padding:24px 12px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:6px;">没有符合筛选条件的文件</div>';
  const cards = [];
  for (const art of artifacts) {
    const isSelected = art.id === selectedArtifact?.id;
    cards.push(renderSingleArtifactCard(art, isSelected));
  }
  return `<div class="artifacts-list" role="list">${cards.join('')}</div>`;
}

/** 拆分成品当前周期与早期周期集合。 */
function splitArtifactsByCycle(artifacts) {
  const current = [];
  const earlier = [];
  for (const a of artifacts) {
    if (a.isEarlierCycle) earlier.push(a);
    else current.push(a);
  }
  return { currentArtifacts: current, earlierArtifacts: earlier };
}

/** 渲染更早的成品折叠分段块。 */
function renderEarlierArtifactsBlock(earlierArtifacts, showEarlier, selectedArtifact) {
  if (earlierArtifacts.length === 0) return '';
  const earCards = renderArtifactCardList(earlierArtifacts, selectedArtifact);
  const icon = showEarlier ? '▼' : '▶';
  const label = showEarlier ? '收起' : '展开';

  return `<button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('artifactsEarlier')">
    <span>${icon} 更早的成品 · ${earlierArtifacts.length} 项</span>
    <span class="secondary-text">${label}</span>
  </button>
  ${showEarlier ? earCards : ''}`;
}

/** 渲染成品与证据主视图 (P06)。 */
function renderArtifactsView() {
  const proj = getProject();
  if (AppState.scenario === 'empty' || proj.artifacts.length === 0) {
    return `<div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
      <h2 style="font-size:16px;">成品与证据暂无数据</h2>
      <p style="color:var(--text-muted); font-size:12px; margin-top:6px;">当前项目还没有登记交付物或证据。</p>
    </div>`;
  }

  const filtered = filterArtifactsList(proj.artifacts, AppState.artifactFilter);
  const selectedArtifact = findSelectedArtifact(filtered, proj.artifacts);
  if (selectedArtifact && !selectedArtifact.previewContent && selectedArtifact.docState === undefined && typeof LiveRows !== 'undefined' && LiveRows.artifactDoc) {
    void LiveRows.artifactDoc(selectedArtifact, false);
  }
  const { currentArtifacts, earlierArtifacts } = splitArtifactsByCycle(filtered);
  const showEarlier = Boolean(AppState.collapseState?.artifactsEarlier);

  const filterBarHtml = renderArtifactsFilterBar(proj, AppState.artifactFilter, filtered.length);
  const curListHtml = renderArtifactCardList(currentArtifacts, selectedArtifact);
  const earlierBlock = renderEarlierArtifactsBlock(earlierArtifacts, showEarlier, selectedArtifact);
  const previewHtml = renderArtifactPreviewPane(selectedArtifact);

  return `<div class="evidence-container">
    <div class="page-title-row"><div><h1 class="page-title">成品与证据</h1></div></div>
    ${filterBarHtml}
    <div class="artifacts-layout">
      <div class="artifacts-sidebar">
        ${curListHtml}
        ${earlierBlock}
      </div>
      <div class="artifacts-reader-pane">
        ${previewHtml}
      </div>
    </div>
  </div>`;
}

/** 响应交付物所属阶段下拉过滤切换。 */
function handleArtifactStageFilter(stage) {
  AppState.artifactFilter.stage = stage;
  renderCurrentView();
}

/** 响应交付物类型下拉过滤切换。 */
function handleArtifactTypeFilter(type) {
  AppState.artifactFilter.type = type;
  renderCurrentView();
}

/** 响应交付物归属工序节点下拉过滤切换。 */
function handleArtifactNodeFilter(node) {
  AppState.artifactFilter.node = node;
  renderCurrentView();
}

/** 切换当前选定预览的交付物编号；需要时按需读取真实文件内容。 */
function previewArtifact(artId, refresh) {
  AppState.selectedArtifactId = artId;
  const row = LiveRows.rowOf(AppState.currentProjectId);
  if (row) {
    const art = (row.artifacts || []).find(/** 按路径找证据行。 */ (item) => item.id === artId);
    if (art) void LiveRows.artifactDoc(art, Boolean(refresh));
  }
  renderCurrentView();
}

/** 兼容旧代码调用交付物选择。 */
function selectArtifact(artId) {
  previewArtifact(artId);
}

/** 渲染原始事实记录主视图 (P08)。 */
function renderRawRecordsView() {
  const proj = getProject();
  const pendingCount = proj.pendingCount ?? 0;

  if (AppState.scenario === 'empty' || proj.rawRecords.length === 0) {
    return `<div style="display:flex; flex-direction:column; gap:16px;">
      <div class="page-title-row"><div><h1 class="page-title">原始事实记录</h1></div></div>
      <div class="empty-state-card">
        <h2>暂无原始事实记录</h2>
        <p>当前项目尚未检测到任何待确认或已归属的采集原始事实条目。</p>
      </div>
    </div>`;
  }

  const isAll = AppState.rawRecordsTab === 'all';
  return `<div style="display:flex; flex-direction:column; gap:16px;">
    <div class="page-title-row raw-records-toolbar">
      <div><h1 class="page-title">原始事实记录</h1></div>
      <div style="display:flex; align-items:center; gap:8px;">
        <input type="search" id="raw-records-search-input" aria-label="搜索记录" placeholder="搜索内容或来源" value="${escapeHtml(AppState.rawRecordsSearch)}" oninput="handleRawRecordsSearch(this.value)" style="width:200px;">
      </div>
    </div>
    <div class="raw-records-tabs">
      <button class="raw-tab-btn ${isAll ? 'active' : ''}" id="tab-btn-all" onclick="setRawRecordsTab('verified')">已核实 (${proj.rawRecords.length - pendingCount})</button>
      <button class="raw-tab-btn ${!isAll ? 'active' : ''}" id="tab-btn-pending" onclick="setRawRecordsTab('pending')">待核实 (${pendingCount})</button>
    </div>
    <div id="raw-records-table-area">${renderRawRecordsTableContent(proj)}</div>
  </div>`;
}

/** 校验单条记录是否匹配检索关键字。 */
function isRecordMatched(r, query) {
  if (!query) return true;
  if (r.content.toLowerCase().includes(query)) return true;
  if (recordSummary(r).toLowerCase().includes(query)) return true;
  if (r.id.toLowerCase().includes(query)) return true;
  if (r.tool.toLowerCase().includes(query)) return true;
  return false;
}

/** 渲染原始事实记录表格数据行。 */
function renderRawRecordsTableContent(proj) {
  const records = [];
  const query = AppState.rawRecordsSearch.toLowerCase().trim();
  for (const r of proj.rawRecords) {
    if (AppState.rawRecordsTab === 'pending' && r.status !== 'pending') continue;
    if (AppState.rawRecordsTab === 'verified' && r.status === 'pending') continue;
    if (isRecordMatched(r, query)) records.push(r);
  }
  const rows = [];
  for (const rec of records) rows.push(renderRecordRow(rec, proj));
  const tbodyHtml = rows.length ? rows.join('') : '<tr><td colspan="5" class="table-empty">暂无匹配的原始记录</td></tr>';

  return `<div class="table-responsive records-table-wrap">
    <table class="data-table records-table">
      <colgroup><col style="width:14%"><col style="width:34%"><col style="width:16%"><col style="width:25%"><col style="width:11%"></colgroup>
      <thead><tr><th>发生时间</th><th>记录</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead>
      <tbody>${tbodyHtml}</tbody>
    </table>
  </div>`;
}

/** 局部重绘原始事实记录表格区域及页签计数角标。 */
function updateRawRecordsTable() {
  const tableArea = document.getElementById('raw-records-table-area');
  const proj = getProject();
  if (tableArea) tableArea.innerHTML = renderRawRecordsTableContent(proj);
  const tabAll = document.getElementById('tab-btn-all');
  const tabPending = document.getElementById('tab-btn-pending');
  const vCount = proj.rawRecords.length - (proj.pendingCount ?? 0);
  if (tabAll) tabAll.textContent = `已核实 (${vCount})`;
  if (tabPending) tabPending.textContent = `待核实 (${proj.pendingCount ?? 0})`;
  updateTopBar();
}

/** 切换原始事实记录页签（全部记录或待核对归属）。 */
async function setRawRecordsTab(tab) {
  AppState.rawRecordsTab = tab;
  AppState.rawRecordsPage = 1;
  AppState.sessionCursorStack = [];
  AppState.currentSessionCursor = null;
  AppState.sessionPageNum = 1;
  if (AppState.currentSessionRef && typeof fetchSessionObservations === 'function') {
    await fetchSessionObservations(AppState.currentSessionRef, { pendingOnly: tab === 'pending' });
  }
  if (typeof renderCurrentView === 'function') {
    renderCurrentView();
    return;
  }
  const tabAll = document.getElementById('tab-btn-all');
  const tabPending = document.getElementById('tab-btn-pending');
  if (tabAll) tabAll.classList.toggle('active', tab !== 'pending');
  if (tabPending) tabPending.classList.toggle('active', tab === 'pending');
  updateRawRecordsTable();
}

/** 响应原始事实记录输入关键字检索。 */
function handleRawRecordsSearch(val) {
  AppState.rawRecordsSearch = val;
  updateRawRecordsTable();
}

/** 确认单条原始事实记录归属并弹出选择归属对话框。 */
function confirmRecordAssignment(recId) {
  reassignRecord(recId);
}

/** 弹出单条原始事实记录所属工序任务的人工指定与重归属模态框。 */
function reassignRecord(recId) {
  const proj = getProject();
  let rec = null;
  for (const r of proj.rawRecords) if (r.id === recId) { rec = r; break; }
  if (!rec) return;
  const preferred = rec.associatedNode;
  const options = [];
  for (const n of proj.nodes) {
    const sel = n.id === preferred ? 'selected' : '';
    options.push(`<option value="${escapeHtml(n.id)}" ${sel}>${escapeHtml(n.title)}</option>`);
  }
  const hasPreferred = proj.nodes.some(/** 匹配首选工序 */ n => n.id === preferred);
  showModal({
    title: '确认所属任务',
    content: `<p>${escapeHtml(recordSummary(rec))}</p>
      <label for="reassign-select">这条记录属于哪项任务？</label>
      <select id="reassign-select" required style="width:100%;"><option value="" ${hasPreferred ? '' : 'selected'}>请选择任务</option>${options.join('')}</select>
      <div id="reassign-error" class="secondary-text" style="color:var(--status-error);"></div>`,
    confirmText: '确认归属',
    onConfirm: /** 提交归属并等待服务端确认 */ async () => {
      const select = document.getElementById('reassign-select');
      if (!select?.reportValidity() || !proj.nodes.some(/** 匹配有效工序 */ n => n.id === select.value)) return false;
      const error = await c02AssignObservation(recId, select.value);
      if (error) {
        const box = document.getElementById('reassign-error');
        if (box) box.textContent = `未能确认归属：${error}`;
        return false;
      }
      updateRawRecordsTable();
    }
  });
}

if (typeof window !== 'undefined') {
  window.renderArtifactsView = renderArtifactsView;
  window.renderRawRecordsView = renderRawRecordsView;
}
