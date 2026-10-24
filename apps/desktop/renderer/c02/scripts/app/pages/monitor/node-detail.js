/**
 * P04 节点详情：来源页返回、节点元数据、计划与实际时间线、输入依据、产出与关联记录。
 */

/** 渲染节点详情：没有节点时显示空态，有节点时按区块展示。 */
function renderNodeDetailView() {
  const proj = getProject();
  const node = proj.nodes.find(/** 找当前节点。 */ (item) => item.id === AppState.currentNodeId) || proj.nodes[0];
  if (!node) return renderNodeDetailEmpty();
  return `
    <div class="view-node-detail">
      ${renderDetailBackBar()}
      <div class="detail-header-card">
        ${renderDetailHeading(node)}
        ${renderDetailMetaGrid(node)}
        ${renderDetailTimeline(node)}
      </div>
      ${renderDetailInputs(node)}
      ${renderDetailOutputs(node)}
      ${renderDetailRecords(proj, node)}
    </div>
  `;
}

/** 节点详情空态：当前项目没有可用节点。 */
function renderNodeDetailEmpty() {
  return `
    <div class="empty-state-card">
      <h2>暂无工序节点详情</h2>
      <p>当前项目无可用工序节点，无法查看工序详情。</p>
      <button class="btn-primary" onclick="navigateTo('nodetree')">返回工序树</button>
    </div>
  `;
}

/** 顶部返回栏：按来源页给出返回文案与现场保留说明。 */
function renderDetailBackBar() {
  const returnLabel = PAGE_TITLES[AppState.previousPage] || '上一页';
  return `
    <div style="display:flex; align-items:center; justify-content:space-between;">
      <button class="btn-secondary" onclick="returnToPreviousPage()">← 返回 ${escapeHtml(returnLabel)} (保留浏览现场)</button>
      <div style="font-size:12px; color:var(--text-muted);">${escapeHtml(detailContextNotice())}</div>
    </div>
  `;
}

/** 来源现场说明：只描述实际保存的现场，未识别的来源按通用文案。 */
function detailContextNotice() {
  const notices = {
    nodetree: '来源现场：已保留工序节点树折叠层级、筛选与浏览位置',
    workbench: '来源现场：已保留工作台看板聚焦位置',
    plans: '来源现场：已保留工作计划阅读与选择现场',
    artifacts: '来源现场：已保留成品与证据筛选与浏览现场',
    'raw-records': '来源现场：已保留原始事实记录页签、滚动与检索现场'
  };
  return notices[AppState.previousPage] || '来源现场：已保留来源页面浏览现场';
}

/** 节点头部：角色、编号、状态、标题与所属计划入口。 */
function renderDetailHeading(node) {
  const planButton = node.relatedPlanId
    ? `<button class="btn-secondary" onclick="navigateTo('plans', { planId: '${escapeHtml(node.relatedPlanId)}' })">查看所属计划书</button>`
    : '<span class="secondary-text">未关联计划书</span>';
  return `
    <div style="display:flex; justify-content:space-between; align-items:flex-start;">
      <div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="badge badge-role-${escapeHtml(node.roleColor || 'neutral')}">${escapeHtml(node.roleName || '角色未登记')}</span>
          <span style="font-family:var(--font-mono); font-size:13px; color:var(--text-muted);">${escapeHtml(node.id)}</span>
          ${renderDetailStatus(node.status)}
        </div>
        <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">${escapeHtml(node.title)}</h1>
      </div>
      ${planButton}
    </div>
  `;
}

/** 节点状态标签：过去、现在、未来三态。 */
function renderDetailStatus(status) {
  if (status === 'completed') return '<span class="badge badge-status-past">✓ 已验收 (过去)</span>';
  if (status === 'in_progress') return '<span class="badge badge-status-present">▶ 进行中 (现在)</span>';
  return '<span class="badge badge-status-future">○ 未开始 (未来)</span>';
}

/** 元数据网格：执行者、模型、任职编号与开工上报状态。 */
function renderDetailMetaGrid(node) {
  return `
    <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:12px; padding:12px; background:var(--bg-card-subtle); border-radius:6px; font-size:12px;">
      ${renderMetaCell('负责执行者', node.assignee || '未登记')}
      ${renderMetaCell('智能体与模型', node.model || '未登记')}
      ${renderMetaCell('任职编号', node.appointmentId || '未登记')}
      ${renderMetaCell('开工上报状态', node.reportStatusText || '未登记')}
    </div>
  `;
}

/** 单个元数据格：字段名与取值。 */
function renderMetaCell(label, value) {
  return `
    <div>
      <span style="color:var(--text-muted);">${escapeHtml(label)}:</span>
      <div style="font-weight:600; color:var(--text-main); margin-top:2px;">${escapeHtml(value)}</div>
    </div>
  `;
}

/** 时间线：计划工期与实际进度两栏。 */
function renderDetailTimeline(node) {
  const timeline = node.timeline || {};
  const progress = Number(timeline.progressPercent) || 0;
  return `
    <div style="border-top:1px solid var(--border-light); padding-top:12px;">
      <div style="font-weight:600; font-size:12px; color:var(--text-main); margin-bottom:8px;">工序执行时间线 (Timeline)</div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; font-size:12px;">
        <div style="background:var(--bg-card-subtle); border:1px solid var(--border-light); padding:10px; border-radius:6px;">
          <span style="color:var(--text-muted);">计划工期:</span>
          <div style="font-weight:600; margin-top:2px;">${escapeHtml(timeline.planStart || '未提供')} 至 ${escapeHtml(timeline.planEnd || '未提供')}</div>
        </div>
        <div style="background:var(--bg-card-subtle); border:1px solid var(--border-light); padding:10px; border-radius:6px;">
          <span style="color:var(--text-muted);">实际执行进度:</span>
          <div style="font-weight:600; margin-top:2px; display:flex; justify-content:space-between;">
            <span>开始: ${escapeHtml(timeline.actualStart || '未开始')} / 状态: ${escapeHtml(timeline.actualEnd || '进行中')}</span>
            <span class="badge ${node.status === 'completed' ? 'badge-status-past' : 'badge-status-present'}">${progress}%</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

/** 输入依据清单：类型、标题、路径与预览入口。 */
function renderDetailInputs(node) {
  const inputs = node.inputs || [];
  const body = inputs.length > 0
    ? `<table class="data-table">
        <thead><tr><th style="width:120px;">类型</th><th>文档 / 指令标题</th><th>文件路径</th><th style="width:100px;">操作</th></tr></thead>
        <tbody>${inputs.map(/** 渲染一行依据。 */ (input, index) => renderInputRow(node.id, input, index)).join('')}</tbody>
      </table>`
    : '<p style="color:var(--text-muted); font-size:12px;">暂无前置输入文档</p>';
  return `
    <div class="detail-section-card">
      <div class="detail-section-title">
        <span>输入依据清单 (收到什么)</span>
        <span style="font-size:12px; color:var(--text-muted);">${inputs.length} 项依据</span>
      </div>
      ${body}
    </div>
  `;
}

/** 单条输入依据行；预览按钮携带节点编号与序号。 */
function renderInputRow(nodeId, input, index) {
  return `
    <tr>
      <td><span class="badge badge-role-neutral">${escapeHtml(input.type || '未分类')}</span></td>
      <td><strong>${escapeHtml(input.title || '未命名')}</strong></td>
      <td><code style="font-size:11px;">${escapeHtml(input.path || '未提供')}</code></td>
      <td><button class="btn-secondary" style="font-size:11px; padding:2px 8px;"
        onclick="previewInputDoc('${escapeHtml(nodeId)}', ${index})">查看依据</button></td>
    </tr>
  `;
}

/** 产出与证据清单：类别、名称、大小、哈希与证据页入口。 */
function renderDetailOutputs(node) {
  const outputs = node.outputs || [];
  const body = outputs.length > 0
    ? `<table class="data-table">
        <thead><tr><th style="width:100px;">类别</th><th>产出名称</th><th>大小</th><th>SHA-256 完整性哈希</th><th style="width:100px;">操作</th></tr></thead>
        <tbody>${outputs.map(renderOutputRow).join('')}</tbody>
      </table>`
    : '<p style="color:var(--text-muted); font-size:12px;">尚未提交交付产物</p>';
  return `
    <div class="detail-section-card">
      <div class="detail-section-title">
        <span>产出结果与固化证据 (产出什么)</span>
        <span style="font-size:12px; color:var(--text-muted);">${outputs.length} 项交付</span>
      </div>
      ${body}
    </div>
  `;
}

/** 单条产出行；没有哈希时如实显示未计算。 */
function renderOutputRow(output) {
  return `
    <tr>
      <td><span class="badge badge-role-neutral">${escapeHtml(output.type || '未分类')}</span></td>
      <td><strong>${escapeHtml(output.title || '未命名')}</strong></td>
      <td>${escapeHtml(output.size || '未提供')}</td>
      <td><code style="font-size:11px;">${escapeHtml(output.sha || '未计算')}</code></td>
      <td><button class="btn-subtle" style="font-size:11px;" onclick="navigateTo('artifacts')">去证据页</button></td>
    </tr>
  `;
}

/** 关联原始记录：只列出节点声明且确实存在的记录。 */
function renderDetailRecords(proj, node) {
  const ids = node.relatedRecords || [];
  const records = ids.map(/** 按编号查找记录。 */ (id) => proj.rawRecords.find(/** 找同编号记录。 */ (record) => record.id === id))
    .filter(/** 去掉不存在的记录。 */ (record) => Boolean(record));
  return `
    <div class="detail-section-card">
      <div class="detail-section-title">
        <span>支撑本节点的事实原始记录</span>
        <span style="font-size:12px; color:var(--text-muted);">${records.length} 条事实支撑</span>
      </div>
      ${records.length > 0 ? `<div style="display:flex; flex-direction:column; gap:8px;">${records.map(renderRelatedRecord).join('')}</div>`
        : '<p style="color:var(--text-muted); font-size:12px;">暂无关联的原始采集记录</p>'}
    </div>
  `;
}

/** 单条关联记录：编号、类型、内容与发生时间。 */
function renderRelatedRecord(record) {
  const type = record.type || record.kind || '未分类';
  return `
    <div style="display:flex; align-items:center; justify-content:space-between; padding:8px 12px; background:var(--bg-card-subtle); border-radius:4px; font-size:12px;">
      <div>
        <span style="font-family:var(--font-mono); color:var(--text-muted); margin-right:8px;">${escapeHtml(record.id)}</span>
        <strong>${escapeHtml(type)}</strong>: ${escapeHtml(recordSummary(record))}
      </div>
      <span style="color:var(--text-muted); font-size:11px;">${escapeHtml(record.occurredAt || '时间未提供')}</span>
    </div>
  `;
}

/** 预览输入依据正文：使用受控 Markdown 渲染，内容缺失时明确说明。 */
function previewInputDoc(nodeId, inputIndex) {
  const proj = getProject();
  const node = proj.nodes.find(/** 找目标节点。 */ (item) => item.id === nodeId);
  const doc = node && node.inputs ? node.inputs[inputIndex] : null;
  if (!doc) {
    showModal({ title: '输入依据预览', content: '<p>该依据不存在或已被移除。</p>', confirmText: '关闭' });
    return;
  }
  showModal({
    title: `输入依据预览: ${doc.title || '未命名'}`,
    content: `
      <div>
        <div style="font-size:11px; color:var(--text-muted); margin-bottom:10px;">文件路径: <code>${escapeHtml(doc.path || '未提供')}</code></div>
        <div class="markdown-rendered-view" style="max-height:300px; overflow-y:auto; padding:12px; background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:6px;">
          ${renderMarkdownToHtml(doc.previewContent || '暂无内容预览')}
        </div>
      </div>
    `,
    confirmText: '关闭'
  });
}
