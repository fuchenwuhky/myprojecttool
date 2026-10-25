/**
 * C02 前端页面草案 - 成品证据与原始事实记录视图
 * 包含交付物多维检索与只读排版预览、原始事实记录多页签列表与归属任务确认操作。
 */

/** 根据阶段、文件类型与所属工序筛选交付物证据清单。 */
function filterArtifactsList(artifacts, filter) {
  const result = [];
  for (const a of artifacts) {
    if (filter.stage !== 'all' && a.stage !== filter.stage) continue;
    if (filter.type !== 'all' && a.type !== filter.type) continue;
    if (filter.node !== 'all' && a.nodeId !== filter.node) continue;
    result.push(a);
  }
  return result;
}

/** 渲染文件类型筛选下拉项。 */
function renderArtifactTypeOptions(currentType) {
  const types = [
    { value: 'all', label: '所有类型' },
    { value: 'markdown', label: 'Markdown 设计/交接规范' },
    { value: 'image', label: '页面截图（示例）' },
    { value: 'test-log', label: '文本测试记录' },
    { value: 'binary', label: '打包固件/二进制文件' }
  ];
  const opts = [];
  for (const t of types) {
    const sel = currentType === t.value ? 'selected' : '';
    opts.push(`<option value="${t.value}" ${sel}>${t.label}</option>`);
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

/** 渲染所属阶段筛选下拉项。 */
function renderArtifactStageOptions(currentStage) {
  const stages = [
    { value: 'all', label: '所有阶段' },
    { value: 'C02', label: '第二周期 (C02)' },
    { value: 'C01', label: '第一周期 (C01)' }
  ];
  const opts = [];
  for (const s of stages) {
    const sel = currentStage === s.value ? 'selected' : '';
    opts.push(`<option value="${s.value}" ${sel}>${s.label}</option>`);
  }
  return opts.join('');
}

/** 渲染成品与证据顶部的多维筛选工具栏。 */
function renderArtifactsFilterBar(proj, filter, totalCount) {
  const stageOpts = renderArtifactStageOptions(filter.stage);
  const nodeOpts = renderArtifactNodeOptions(proj.nodes, filter.node);
  const typeOpts = renderArtifactTypeOptions(filter.type);

  return `<div class="evidence-filter-bar">
    <div style="display:flex; align-items:center; gap:6px;">
      <label style="font-size:12px; color:var(--text-muted);">筛选阶段:</label>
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

/** 渲染测试页面截图类型交付物正文。 */
function renderArtifactImageContent(art) {
  const src = escapeHtml(art.imageSrc || 'screenshots/01-questions-clean-1280.png');
  return `<div class="artifact-image-pane">
    <div class="artifact-sample-badge">【示例图片】自动化测试验证后截屏，非外部链接</div>
    <div class="artifact-image-wrap">
      <img src="${src}" alt="${escapeHtml(art.title)}" class="artifact-preview-img">
    </div>
    <p class="artifact-image-caption">${escapeHtml(art.previewContent || '')}</p>
  </div>`;
}

/** 渲染测试记录统计指标卡片。 */
function renderTestStatsCards(summary) {
  const total = summary.total || 0;
  const passed = summary.passed || 0;
  const failed = summary.failed || 0;
  const failClass = failed > 0 ? 'fail' : 'zero';
  return `<div class="test-stats-grid">
    <div class="test-stat-card"><span class="stat-num">${total}</span><span class="stat-label">运行测试项</span></div>
    <div class="test-stat-card pass"><span class="stat-num">${passed}</span><span class="stat-label">通过</span></div>
    <div class="test-stat-card ${failClass}"><span class="stat-num">${failed}</span><span class="stat-label">失败</span></div>
  </div>`;
}

/** 渲染测试记录与执行统计指标正文。 */
function renderArtifactTestLogContent(art) {
  const summary = art.testSummary || { runner: '自动化测试套件', total: 0, passed: 0, failed: 0, duration: '0s' };
  const cardsHtml = renderTestStatsCards(summary);
  return `<div class="artifact-test-summary">
    <div class="test-summary-header">
      <span class="test-badge-pass">自动化测试执行记录（示例数据）</span>
      <span class="test-duration">耗时：${escapeHtml(summary.duration || '4.8s')}</span>
    </div>
    ${cardsHtml}
  </div>
  <div class="test-log-pane">
    <div class="log-title">测试控制台日志输出</div>
    <pre class="artifact-text artifact-log-pre">${escapeHtml(art.previewContent)}</pre>
  </div>`;
}

/** 渲染不能在浏览器中直接预览的二进制文件说明。 */
function renderArtifactBinaryContent(art) {
  return `<div class="artifact-unavailable">
    <strong>此文件不能在浏览器中直接预览</strong>
    <p>${escapeHtml(art.previewContent)}</p>
    <div class="artifact-file-specs">文件大小：${escapeHtml(art.size)} · SHA-256：<code>${escapeHtml(art.sha256)}</code></div>
    <button class="btn-secondary" onclick="showMockFolderModal('${escapeHtml(art.title)}')">在文件夹中定位（演示）</button>
  </div>`;
}

/** 根据文件类型分发交付物预览正文内容。 */
function renderArtifactBodyContent(art) {
  if (!art.previewable) return renderArtifactBinaryContent(art);
  if (art.type === 'markdown') return renderArtifactMarkdownContent(art);
  if (art.type === 'image') return renderArtifactImageContent(art);
  if (art.type === 'test-log') return renderArtifactTestLogContent(art);
  return `<pre class="artifact-text">${escapeHtml(art.previewContent)}</pre>`;
}

/** 渲染选中交付物的元信息横条。 */
function renderArtifactMetaBar(art) {
  const shortSha = art.sha256 ? `${art.sha256.slice(0, 8)}...` : '未提供';
  return `<div class="artifact-meta-bar">
    <span class="meta-item"><strong>类型：</strong>${escapeHtml(art.typeName || art.type)}</span>
    <span class="meta-item"><strong>所属节点：</strong>${escapeHtml(art.nodeTitle || art.nodeId)}</span>
    <span class="meta-item"><strong>提交任职：</strong>${escapeHtml(art.author)}</span>
    <span class="meta-item"><strong>SHA-256：</strong><code>${escapeHtml(shortSha)}</code></span>
  </div>`;
}

/** 渲染交付物右侧只读阅读与预览面板。 */
function renderArtifactPreviewPane(selectedArtifact) {
  if (!selectedArtifact) return '<div class="artifact-empty-pane">请在左侧选择要查看的成品或证据</div>';
  const metaBarHtml = renderArtifactMetaBar(selectedArtifact);
  const bodyHtml = renderArtifactBodyContent(selectedArtifact);

  return `<section class="artifact-reader">
    <div class="artifact-reader-heading">
      <h2 class="artifact-reader-title" title="${escapeHtml(selectedArtifact.title)}">${escapeHtml(selectedArtifact.title)}</h2>
      <button class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${selectedArtifact.nodeId}' })">查看所属任务 →</button>
    </div>
    ${metaBarHtml}
    <details class="artifact-metadata">
      <summary>完整文件校验值与信息</summary>
      <dl>
        <dt>文件名</dt><dd>${escapeHtml(selectedArtifact.title)}</dd>
        <dt>大小</dt><dd>${escapeHtml(selectedArtifact.size)}</dd>
        <dt>提交任职</dt><dd>${escapeHtml(selectedArtifact.author)}</dd>
        <dt>SHA-256</dt><dd><code>${escapeHtml(selectedArtifact.sha256)}</code></dd>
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

/** 渲染单行成品表格数据行。 */
function renderSingleArtifactRow(art, isSelected) {
  const dateStr = shortDate(art.createdAt || art.timestamp);
  const cleanTitle = art.title.replace(/^[A-Z]+-\d+-\d+\s+/, '');
  return `<tr class="${isSelected ? 'selected' : ''}" onclick="previewArtifact('${art.id}')" style="cursor:pointer;">
    <td><button type="button" class="text-link file-name" onclick="previewArtifact('${art.id}'); event.stopPropagation();">${escapeHtml(cleanTitle)}</button></td>
    <td><span class="secondary-text file-type">${escapeHtml(art.typeName || art.type)}</span></td>
    <td>${escapeHtml(dateStr)}</td>
    <td>${escapeHtml(art.size)}</td>
  </tr>`;
}

/** 渲染交付物表格数据行集合。 */
function renderArtifactTableRows(artifacts, selectedArtifact) {
  if (!artifacts.length) return '<tr><td colspan="4" class="table-empty">没有符合筛选条件的文件</td></tr>';
  const rows = [];
  for (const art of artifacts) {
    const isSelected = art.id === selectedArtifact?.id;
    rows.push(renderSingleArtifactRow(art, isSelected));
  }
  return rows.join('');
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
  const earRows = renderArtifactTableRows(earlierArtifacts, selectedArtifact);
  const icon = showEarlier ? '▼' : '▶';
  const label = showEarlier ? '收起' : '展开';

  return `<button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('artifactsEarlier')">
    <span>${icon} 更早的成品 · ${earlierArtifacts.length} 项</span>
    <span class="secondary-text">${label}</span>
  </button>
  ${showEarlier ? `<div class="table-responsive evidence-table-wrap" style="margin-top:8px;"><table class="data-table evidence-table"><colgroup><col style="width:40%"><col style="width:20%"><col style="width:23%"><col style="width:17%"></colgroup><tbody>${earRows}</tbody></table></div>` : ''}`;
}

/** 渲染成品与证据主视图 (P06)。 */
function renderArtifactsView() {
  const proj = getProject();
  if (AppState.scenario === 'empty' || proj.artifacts.length === 0) {
    return `<div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
      <h2 style="font-size:16px;">成品与证据暂无数据</h2>
      <p style="color:var(--text-muted); font-size:12px; margin-top:6px;">未检测到已登记的交付物或证据</p>
      <button class="btn-primary" style="margin-top:12px;" onclick="setScenario('normal')">恢复正常示例</button>
    </div>`;
  }

  const filtered = filterArtifactsList(proj.artifacts, AppState.artifactFilter);
  const selectedArtifact = findSelectedArtifact(filtered, proj.artifacts);
  const { currentArtifacts, earlierArtifacts } = splitArtifactsByCycle(filtered);
  const showEarlier = Boolean(AppState.collapseState?.artifactsEarlier);

  const filterBarHtml = renderArtifactsFilterBar(proj, AppState.artifactFilter, filtered.length);
  const curRows = renderArtifactTableRows(currentArtifacts, selectedArtifact);
  const earlierBlock = renderEarlierArtifactsBlock(earlierArtifacts, showEarlier, selectedArtifact);
  const previewHtml = renderArtifactPreviewPane(selectedArtifact);

  return `<div class="evidence-container">
    <div class="page-title-row"><div><h1 class="page-title">成品与证据</h1></div></div>
    ${filterBarHtml}
    <div class="artifacts-layout">
      <div class="artifacts-sidebar">
        <div class="table-responsive evidence-table-wrap">
          <table class="data-table evidence-table">
            <colgroup><col style="width:40%"><col style="width:20%"><col style="width:23%"><col style="width:17%"></colgroup>
            <thead><tr><th>名称</th><th>类型</th><th>时间</th><th>大小</th></tr></thead>
            <tbody>${curRows}</tbody>
          </table>
        </div>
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

/** 切换当前选定预览的交付物编号并即时重绘视图。 */
function previewArtifact(artId) {
  AppState.selectedArtifactId = artId;
  renderCurrentView();
}

/** 兼容旧代码调用交付物选择。 */
function selectArtifact(artId) {
  previewArtifact(artId);
}

/** 弹出本地文件管理器模拟高亮对话框。 */
function showMockFolderModal(filename) {
  showModal({
    title: '【演示】本地文件资源管理器定位',
    content: `<div>
      <p>已模拟在操作系统资源管理器中高亮选中文件：</p>
      <code style="display:block; margin:8px 0; padding:8px; background:var(--bg-card-subtle); border:1px solid var(--border-light);">${escapeHtml(filename)}</code>
      <p style="font-size:12px; color:var(--text-muted);">说明：此为草案原型交互演示，未调用系统底层进程。</p>
    </div>`,
    confirmText: '好的'
  });
}

/** 渲染原始事实记录主视图 (P08)。 */
function renderRawRecordsView() {
  const proj = getProject();
  let pendingCount = 0;
  for (const r of proj.rawRecords) if (r.status === 'pending') pendingCount += 1;

  if (AppState.scenario === 'empty' || proj.rawRecords.length === 0) {
    return `<div style="display:flex; flex-direction:column; gap:16px;">
      <div class="page-title-row"><div><h1 class="page-title">原始事实记录</h1></div></div>
      <div class="empty-state-card">
        <h2>暂无原始事实记录</h2>
        <p>当前项目尚未检测到任何待确认或已归属的采集原始事实条目。</p>
        <button class="btn-primary" onclick="setScenario('normal')">恢复正常示例</button>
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
      <button class="raw-tab-btn ${isAll ? 'active' : ''}" id="tab-btn-all" onclick="setRawRecordsTab('all')">全部记录 (${proj.rawRecords.length})</button>
      <button class="raw-tab-btn ${!isAll ? 'active' : ''}" id="tab-btn-pending" onclick="setRawRecordsTab('pending')">待核对归属 (${pendingCount})</button>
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
  let pendingCount = 0;
  for (const r of proj.rawRecords) if (r.status === 'pending') pendingCount += 1;
  const tabAll = document.getElementById('tab-btn-all');
  const tabPending = document.getElementById('tab-btn-pending');
  if (tabAll) tabAll.textContent = `全部记录 (${proj.rawRecords.length})`;
  if (tabPending) tabPending.textContent = `待核对归属 (${pendingCount})`;
  updateTopBar();
}

/** 切换原始事实记录页签（全部记录或待核对归属）。 */
function setRawRecordsTab(tab) {
  AppState.rawRecordsTab = tab;
  const tabAll = document.getElementById('tab-btn-all');
  const tabPending = document.getElementById('tab-btn-pending');
  if (tabAll) tabAll.classList.toggle('active', tab === 'all');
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
  if (AppState.scenario === 'no_permission') return;
  reassignRecord(recId);
}

/** 将特定原始记录重新标注为待核对状态。 */
function markRecordAsPending(recId) {
  if (AppState.scenario === 'no_permission') return;
  const proj = getProject();
  let rec = null;
  for (const r of proj.rawRecords) if (r.id === recId) { rec = r; break; }
  if (rec) {
    rec.suggestedNode = rec.associatedNode;
    rec.status = 'pending';
    rec.statusText = '等你确认归属';
    rec.associatedNode = '待核对';
    updateRawRecordsTable();
  }
}

/** 弹出单条原始事实记录所属工序任务的人工指定与重归属模态框。 */
function reassignRecord(recId) {
  if (AppState.scenario === 'no_permission') return;
  const proj = getProject();
  let rec = null;
  for (const r of proj.rawRecords) if (r.id === recId) { rec = r; break; }
  if (!rec) return;
  const preferred = rec.status === 'pending' ? rec.suggestedNode : rec.associatedNode;
  const options = [];
  for (const n of proj.nodes) {
    const sel = n.id === preferred ? 'selected' : '';
    options.push(`<option value="${escapeHtml(n.id)}" ${sel}>${escapeHtml(n.title)}</option>`);
  }
  const hasPreferred = proj.nodes.some(/** 匹配首选工序 */ n => n.id === preferred);
  showModal({
    title: '确认所属任务（演示）',
    content: `<p>${escapeHtml(recordSummary(rec))}</p>
      <label for="reassign-select">这条记录属于哪项任务？</label>
      <select id="reassign-select" required style="width:100%;"><option value="" ${hasPreferred ? '' : 'selected'}>请选择任务</option>${options.join('')}</select>
      <p class="secondary-text">仅修改本页示例数据，原始内容保持不变。</p>`,
    confirmText: '确认归属',
    onConfirm: /** 确认归属并保存 */ () => {
      const select = document.getElementById('reassign-select');
      if (AppState.scenario === 'no_permission') return false;
      if (!select?.reportValidity() || !proj.nodes.some(/** 匹配有效工序 */ n => n.id === select.value)) return false;
      rec.associatedNode = select.value;
      rec.status = 'confirmed';
      rec.statusText = '已确认归属';
      updateRawRecordsTable();
    }
  });
}

if (typeof window !== 'undefined') {
  window.renderArtifactsView = renderArtifactsView;
}
