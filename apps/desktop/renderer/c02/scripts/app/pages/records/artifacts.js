/**
 * P06 成品与证据：阶段 × 类型 × 所属节点筛选、文件表与只读预览。
 */

/** 渲染成品与证据页：无数据时空态，有数据时筛选条 + 文件表 + 预览。 */
function renderArtifactsView() {
  const proj = getProject();
  if (proj.artifacts.length === 0) return renderArtifactsEmpty();
  const filtered = filterArtifacts(proj.artifacts);
  const selected = filtered.find(/** 找当前选中成品。 */ (item) => item.id === AppState.selectedArtifactId)
    || filtered[0] || proj.artifacts[0];
  return `
    <div class="evidence-container">
      <div class="page-title-row"><div><h1 class="page-title">成品与证据</h1></div></div>
      ${renderArtifactFilters(proj, filtered)}
      ${renderArtifactTable(filtered, selected)}
      ${filtered.length > 0 ? renderArtifactReader(selected) : ''}
    </div>
  `;
}

/** 成品页空态：没有已登记交付物。 */
function renderArtifactsEmpty() {
  return `
    <div class="empty-state-card">
      <h2>成品与证据暂无数据</h2>
      <p>当前项目还没有已登记的交付物或证据文件。</p>
    </div>
  `;
}

/** 按阶段、类型、所属节点过滤成品；三个条件同时满足才保留。 */
function filterArtifacts(artifacts) {
  const filter = AppState.artifactFilter;
  return artifacts.filter(/** 逐项判断三个筛选条件。 */ (item) => {
    if (filter.stage !== 'all' && item.stage !== filter.stage) return false;
    if (filter.type !== 'all' && item.type !== filter.type) return false;
    if (filter.node !== 'all' && item.nodeId !== filter.node) return false;
    return true;
  });
}

/** 筛选条：阶段、所属节点、文件类型与结果计数。 */
function renderArtifactFilters(proj, filtered) {
  const stages = uniqueValues(proj.artifacts, 'stage');
  const types = uniqueValues(proj.artifacts, 'type');
  return `
    <div class="evidence-filter-bar">
      ${renderFilterGroup('筛选阶段', 'handleArtifactStageFilter', [['all', '所有阶段']]
        .concat(stages.map(/** 阶段转选项。 */ (stage) => [stage, stage])), AppState.artifactFilter.stage)}
      ${renderFilterGroup('所属节点', 'handleArtifactNodeFilter', [['all', '全部工序节点']]
        .concat(proj.nodes.map(/** 节点转选项。 */ (node) => [node.id, node.title])), AppState.artifactFilter.node)}
      ${renderFilterGroup('文件类型', 'handleArtifactTypeFilter', [['all', '所有类型']]
        .concat(types.map(/** 类型转选项。 */ (type) => [type, type])), AppState.artifactFilter.type)}
      <span style="margin-left:auto; font-size:12px; color:var(--text-muted);">共显示 ${filtered.length} 项</span>
    </div>
  `;
}

/** 取某一字段的去重非空值，保持原出现顺序。 */
function uniqueValues(items, key) {
  const values = [];
  for (const item of items) {
    const value = item[key];
    if (value && !values.includes(value)) values.push(value);
  }
  return values;
}

/** 生成一个带标签的筛选下拉。 */
function renderFilterGroup(label, handler, options, current) {
  const items = options.map(/** 生成选项。 */ (entry) => {
    const selected = entry[0] === current ? 'selected' : '';
    return `<option value="${escapeHtml(entry[0])}" ${selected}>${escapeHtml(entry[1])}</option>`;
  }).join('');
  return `
    <div style="display:flex; align-items:center; gap:6px;">
      <label style="font-size:12px; color:var(--text-muted);">${escapeHtml(label)}:</label>
      <select onchange="${handler}(this.value)">${items}</select>
    </div>
  `;
}

/** 文件表：文件名、提交人、时间与操作；无匹配时给出表内空态。 */
function renderArtifactTable(filtered, selected) {
  return `
    <div class="table-responsive evidence-table-wrap">
      <table class="data-table evidence-table">
        <colgroup><col style="width:47%"><col style="width:21%"><col style="width:21%"><col style="width:11%"></colgroup>
        <thead><tr><th>文件</th><th>提交人</th><th>时间</th><th>操作</th></tr></thead>
        <tbody>${filtered.length > 0 ? filtered.map(/** 渲染一行成品。 */ (item) => renderArtifactRow(item, selected)).join('')
          : '<tr><td colspan="4" class="table-empty">没有符合筛选条件的文件</td></tr>'}</tbody>
      </table>
    </div>
  `;
}

/** 单条成品行：文件名按钮、类型说明、提交人、创建时间与查看按钮。 */
function renderArtifactRow(artifact, selected) {
  const isSelected = selected && artifact.id === selected.id;
  return `
    <tr class="${isSelected ? 'selected' : ''}">
      <td>
        <button class="text-link file-name" onclick="previewArtifact('${escapeHtml(artifact.id)}')">${escapeHtml(stripNumberPrefix(artifact.title))}</button>
        <span class="secondary-text file-type">${escapeHtml(artifact.typeName || artifact.type || '未分类')}</span>
      </td>
      <td>${escapeHtml(authorName(artifact.author))}</td>
      <td>${escapeHtml(shortDate(artifact.createdAt))}</td>
      <td><button class="btn-subtle" onclick="previewArtifact('${escapeHtml(artifact.id)}')">${isSelected ? '正在看' : '查看'}</button></td>
    </tr>
  `;
}

/** 文件名去掉编号前缀，保留可读标题。 */
function stripNumberPrefix(title) {
  return String(title || '未命名').replace(/^[A-Z]+-\d+-\d+\s+/, '');
}

/** 提交人去掉括号补充说明，缺失时如实显示未提供。 */
function authorName(author) {
  const text = String(author || '').split(' (')[0];
  return text || '未提供';
}

/** 文件预览区：标题、元数据与正文；不可预览时说明原因。 */
function renderArtifactReader(artifact) {
  const nodeButton = artifact.nodeId
    ? `<button class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${escapeHtml(artifact.nodeId)}' })">查看所属任务 →</button>`
    : '<span class="secondary-text">未关联任务</span>';
  return `
    <section class="artifact-reader">
      <div class="artifact-reader-heading"><h2>文件预览</h2>${nodeButton}</div>
      <details class="artifact-metadata"><summary>文件信息与完整校验值</summary><dl>
        <dt>文件名</dt><dd>${escapeHtml(artifact.title || '未命名')}</dd>
        <dt>大小</dt><dd>${escapeHtml(artifact.size || '未提供')}</dd>
        <dt>提交任职</dt><dd>${escapeHtml(artifact.author || '未提供')}</dd>
        <dt>SHA-256</dt><dd><code>${escapeHtml(artifact.sha256 || '未计算')}</code></dd>
      </dl></details>
      ${renderArtifactPreview(artifact)}
    </section>
  `;
}

/** 预览正文：Markdown 走受控渲染，文本按原文转义，二进制只说明不可预览。 */
function renderArtifactPreview(artifact) {
  if (!artifact.previewable) {
    return `<div class="artifact-unavailable"><strong>此文件不能直接预览</strong><p>${escapeHtml(artifact.previewContent || '该类型文件只登记哈希，不展示正文。')}</p></div>`;
  }
  if (artifact.type === 'markdown') {
    return `<article class="markdown-rendered-view">${renderMarkdownToHtml(artifact.previewContent || '')}</article>`;
  }
  return `<pre class="artifact-text">${escapeHtml(artifact.previewContent || '')}</pre>`;
}

/** 阶段筛选变化后整页重绘，保持筛选栏与选中项同步。 */
function handleArtifactStageFilter(stage) {
  AppState.artifactFilter.stage = stage;
  renderCurrentView();
}

/** 文件类型筛选变化。 */
function handleArtifactTypeFilter(type) {
  AppState.artifactFilter.type = type;
  renderCurrentView();
}

/** 所属节点筛选变化。 */
function handleArtifactNodeFilter(node) {
  AppState.artifactFilter.node = node;
  renderCurrentView();
}

/** 点击文件名或查看：只记录选中编号，不读取文件内容。 */
function previewArtifact(artifactId) {
  AppState.selectedArtifactId = artifactId;
  renderCurrentView();
}
