/**
 * C02 生产渲染层 - 工序节点详情视图 (P04)
 * 包含来源现场保留通知、节点元数据、时间线进度、前置输入依据、交付物完整性哈希与原始事实关联。
 */

/** 获取对应来源页面的浏览现场保留提示文案。 */
function getNodeContextNotice(previousPage) {
  const NOTICES = {
    nodetree: '来源现场：已保留工序节点树折叠层级、筛选与浏览位置',
    workbench: '来源现场：已保留工作台看板聚焦位置',
    plans: '来源现场：已保留工作计划阅读与选择现场',
    artifacts: '来源现场：已保留成品与证据筛选与浏览现场',
    'raw-records': '来源现场：已保留原始事实记录页签、滚动与检索现场'
  };
  return NOTICES[previousPage] || '来源现场：已保留来源页面浏览现场';
}

/** 获取执行者的开工上报规范文案。 */
function getNodeReportStatus(node) {
  const proj = getProject();
  const roles = proj.members?.activeRoles || [];
  for (const m of roles) {
    if (m.id === node.appointmentId || m.assignee === node.assignee) {
      return m.reportStatusText || (m.reportStatus === 'reported' ? '已登记' : '未开工上报');
    }
  }
  return '未开工上报';
}

/** 渲染详情页顶部执行者元数据区块。 */
function renderNodeDetailMetaGrid(node) {
  const repText = getNodeReportStatus(node);
  const isReported = repText.startsWith('已');
  const repColor = isReported ? 'var(--status-success)' : 'var(--status-warning, #d97706)';
  const repIcon = isReported ? '✓ ' : '⚠ ';
  return `<div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:12px; padding:12px; background:var(--bg-card-subtle); border-radius:6px; font-size:12px;">
    <div><span style="color:var(--text-muted);">负责执行者:</span><div style="font-weight:600; color:var(--text-main); margin-top:2px;">${escapeHtml(node.assignee)}</div></div>
    <div><span style="color:var(--text-muted);">智能体与模型:</span><div style="font-weight:600; color:var(--text-main); margin-top:2px;">${escapeHtml(node.model)}</div></div>
    <div><span style="color:var(--text-muted);">任职编号:</span><div style="font-weight:600; color:var(--text-main); margin-top:2px;">${escapeHtml(node.appointmentId)}</div></div>
    <div><span style="color:var(--text-muted);">开工上报状态:</span><div style="font-weight:600; color:${repColor}; margin-top:2px;">${repIcon}${escapeHtml(repText)}</div></div>
  </div>`;
}

/** 渲染详情页顶部工序时间概览区块。 */
function renderNodeDetailTimelineRow(node) {
  const progressBadge = node.status === 'completed' ? 'badge-status-past' : 'badge-status-present';
  return `<div style="border-top:1px solid var(--border-light); padding-top:12px;">
    <div style="font-weight:600; font-size:12px; color:var(--text-main); margin-bottom:8px;">工序时间</div>
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; font-size:12px;">
      <div style="background:var(--bg-card-subtle); border:1px solid var(--border-light); padding:10px; border-radius:6px;">
        <span style="color:var(--text-muted);">计划工期:</span>
        <div style="font-weight:600; margin-top:2px;">${escapeHtml(node.timeline.planStart)} 至 ${escapeHtml(node.timeline.planEnd)}</div>
      </div>
      <div style="background:var(--bg-card-subtle); border:1px solid var(--border-light); padding:10px; border-radius:6px;">
        <span style="color:var(--text-muted);">实际执行进度:</span>
        <div style="font-weight:600; margin-top:2px; display:flex; justify-content:space-between;">
          <span>开始: ${escapeHtml(node.timeline.actualStart || '未开始')} / 状态: ${escapeHtml(node.timeline.actualEnd || '进行中')}</span>
          <span class="badge ${progressBadge}">${node.timeline.progressPercent || 0}%</span>
        </div>
      </div>
    </div>
  </div>`;
}

/** 渲染节点详情页头部概览、元数据与执行时间线。 */
function renderNodeDetailHeaderCard(node) {
  const statusBadge = renderNodeStatusBadge(node);
  const metaGridHtml = renderNodeDetailMetaGrid(node);
  const timelineHtml = renderNodeDetailTimelineRow(node);

  return `<div class="detail-header-card">
    <div style="display:flex; justify-content:space-between; align-items:flex-start;">
      <div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="badge badge-role-${node.roleColor}">${escapeHtml(node.roleName)}</span>
          <span style="font-family:var(--font-mono); font-size:13px; color:var(--text-muted);">${escapeHtml(node.id)}</span>
          ${statusBadge}
        </div>
        <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">${escapeHtml(node.title)}</h1>
      </div>
      <button class="btn-secondary" onclick="navigateTo('plans', { planId: '${node.relatedPlanId}' })">查看所属计划书</button>
    </div>
    ${metaGridHtml}
    ${timelineHtml}
  </div>`;
}

/** 渲染前置输入依据清单表格。 */
function renderNodeDetailInputs(inputs, nodeId) {
  if (!inputs.length) {
    return '<div class="detail-section-card"><div class="detail-section-title"><span>输入依据清单 (收到什么)</span><span style="font-size:12px; color:var(--text-muted);">0 项依据</span></div><p style="color:var(--text-muted); font-size:12px;">暂无前置输入文档</p></div>';
  }
  const rows = [];
  for (let idx = 0; idx < inputs.length; idx += 1) {
    const inp = inputs[idx];
    rows.push(`<tr>
      <td><span class="badge badge-role-neutral">${escapeHtml(inp.type)}</span></td>
      <td><strong>${escapeHtml(inp.title)}</strong></td>
      <td><code style="font-size:11px;">${escapeHtml(inp.path)}</code></td>
      <td><button class="btn-secondary" style="font-size:11px; padding:2px 8px;" onclick="previewInputDoc('${nodeId}', ${idx})">查看依据</button></td>
    </tr>`);
  }
  return `<div class="detail-section-card">
    <div class="detail-section-title"><span>输入依据清单 (收到什么)</span><span style="font-size:12px; color:var(--text-muted);">${inputs.length} 项依据</span></div>
    <table class="data-table"><thead><tr><th style="width:120px;">类型</th><th>文档 / 指令标题</th><th>文件路径</th><th style="width:100px;">操作</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>
  </div>`;
}

/** 提取节点所有交付产物（包含所属成品文件与显式产出列表）。 */
function collectNodeOutputs(node, proj) {
  const list = [...(node.outputs || [])];
  const arts = proj.artifacts || [];
  for (const a of arts) {
    if (a.nodeId === node.id) {
      list.push({
        type: a.typeName || a.type || '交付物',
        title: a.title,
        size: a.size || '未知大小',
        sha: a.sha256 ? a.sha256.slice(0, 16) + '...' : (a.sha || '—')
      });
    }
  }
  return list;
}

/** 渲染产出结果与固化证据清单表格。 */
function renderNodeDetailOutputs(node, proj) {
  const outputs = collectNodeOutputs(node, proj);
  if (!outputs.length) {
    return '<div class="detail-section-card"><div class="detail-section-title"><span>产出结果与固化证据 (产出什么)</span><span style="font-size:12px; color:var(--text-muted);">0 项交付</span></div><p style="color:var(--text-muted); font-size:12px;">尚未提交交付产物</p></div>';
  }
  const rows = [];
  for (const out of outputs) {
    rows.push(`<tr>
      <td><span class="badge badge-role-neutral">${escapeHtml(out.type)}</span></td>
      <td><strong>${escapeHtml(out.title)}</strong></td>
      <td>${escapeHtml(out.size)}</td>
      <td><code style="font-size:11px;">${escapeHtml(out.sha)}</code></td>
      <td><button class="btn-subtle" style="font-size:11px;" onclick="navigateTo('artifacts')">去证据页</button></td>
    </tr>`);
  }
  return `<div class="detail-section-card">
    <div class="detail-section-title"><span>产出结果与固化证据 (产出什么)</span><span style="font-size:12px; color:var(--text-muted);">${outputs.length} 项交付</span></div>
    <table class="data-table"><thead><tr><th style="width:100px;">类别</th><th>产出名称</th><th>大小</th><th>SHA-256 完整性哈希</th><th style="width:100px;">操作</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>
  </div>`;
}

/** 渲染支撑本节点的事实原始记录列表（超过 5 条出其余到原始记录看）。 */
function renderNodeDetailRelatedRecords(relatedRecordIds, rawRecords) {
  if (!relatedRecordIds.length) {
    return '<div class="detail-section-card"><div class="detail-section-title"><span>支撑本节点的事实原始记录</span><span style="font-size:12px; color:var(--text-muted);">0 条事实支撑</span></div><p style="color:var(--text-muted); font-size:12px;">暂无关联的原始采集记录</p></div>';
  }
  const items = [];
  for (const recId of relatedRecordIds) {
    let rec = null;
    for (const r of rawRecords) if (r.id === recId) { rec = r; break; }
    if (rec) {
      items.push(`<div style="display:flex; align-items:center; justify-content:space-between; padding:8px 12px; background:var(--bg-card-subtle); border-radius:4px; font-size:12px;">
        <div><span style="font-family:var(--font-mono); color:var(--text-muted); margin-right:8px;">${escapeHtml(rec.id)}</span><strong>${escapeHtml(rec.type)}</strong>: ${escapeHtml(rec.content)}</div>
        <span style="color:var(--text-muted); font-size:11px;">${escapeHtml(rec.occurredAt)}</span>
      </div>`);
    }
  }
  const total = items.length;
  const visible = items.slice(0, 5);
  const extraLink = total > 5 ? '<div style="margin-top:6px;"><button type="button" class="text-link" onclick="navigateTo(\'raw-records\')">其余到原始记录看 →</button></div>' : '';

  return `<div class="detail-section-card">
    <div class="detail-section-title"><span>支撑本节点的事实原始记录</span><span style="font-size:12px; color:var(--text-muted);">${relatedRecordIds.length} 条事实支撑</span></div>
    <div style="display:flex; flex-direction:column; gap:8px;">${visible.join('')}${extraLink}</div>
  </div>`;
}

/** 查找当前活动工序节点对象。 */
function findCurrentNode(proj) {
  for (const n of proj.nodes) {
    if (n.id === AppState.currentNodeId) return n;
  }
  return proj.nodes[0] || null;
}

/** 提取工序节点前置依据清单（优先节点自身登记，无显式登记时从计划获取）。 */
function collectNodeInputs(node, proj) {
  if (Array.isArray(node.inputs) && node.inputs.length > 0) return node.inputs;
  const plans = proj.plans || [];
  if (plans.length === 0) return [];
  const plan = node.relatedPlanId
    ? plans.find(/** 找对应计划。 */ (p) => p.id === node.relatedPlanId || p.number === node.relatedPlanId)
    : null;
  const target = plan || plans[0];
  return [{ type: '前置依据', title: target.title || '总体工作计划书', path: target.id || 'docs/plans/', previewContent: target.contentMarkdown || '' }];
}

/** 提取与本工序节点直接关联的原始采集记录编号列表。 */
function collectNodeRecordIds(node, proj) {
  if (Array.isArray(node.relatedRecords) && node.relatedRecords.length > 0) {
    return node.relatedRecords;
  }
  const raw = proj.rawRecords || [];
  return raw.filter(/** 匹配任务归属。 */ (r) => r.associatedNode === node.id || r.associatedNode === node.taskId || r.associatedNode === node.appointmentId)
    .map(/** 取记录编号。 */ (r) => r.id);
}

/** 渲染节点详情主视图 (P04)。 */
function renderNodeDetailView() {
  const proj = getProject();
  const node = findCurrentNode(proj);

  if (AppState.scenario === 'empty' || !node) {
    return `<div class="empty-state-card">
      <h2>暂无工序节点详情</h2>
      <p>当前项目无可用工序节点，无法查看工序详情。</p>
      <button class="btn-primary" onclick="navigateTo('nodetree')">返回工序树</button>
    </div>`;
  }

  const returnLabel = PAGE_TITLES[AppState.previousPage] || '上一页';
  const contextNotice = getNodeContextNotice(AppState.previousPage);
  const headerCardHtml = renderNodeDetailHeaderCard(node);
  const inputs = collectNodeInputs(node, proj);
  const inputsHtml = renderNodeDetailInputs(inputs, node.id);
  const outputsHtml = renderNodeDetailOutputs(node, proj);
  const relatedIds = collectNodeRecordIds(node, proj);
  const recordsHtml = renderNodeDetailRelatedRecords(relatedIds, proj.rawRecords || []);

  return `<div class="view-node-detail">
    <div style="display:flex; align-items:center; justify-content:space-between;">
      <button class="btn-secondary" onclick="returnToPreviousPage()">← 返回 ${escapeHtml(returnLabel)} (保留浏览现场)</button>
      <div style="font-size:12px; color:var(--text-muted);">${contextNotice}</div>
    </div>
    ${headerCardHtml}
    ${inputsHtml}
    ${outputsHtml}
    ${recordsHtml}
  </div>`;
}

/** 弹窗预览输入依据 Markdown 文本或原始指令文档。 */
function previewInputDoc(nodeId, inputIdx) {
  const proj = getProject();
  let node = null;
  for (const n of proj.nodes) if (n.id === nodeId) { node = n; break; }
  if (!node) return;
  const inputs = collectNodeInputs(node, proj);
  if (!inputs[inputIdx]) return;
  const doc = inputs[inputIdx];

  showModal({
    title: `输入依据预览: ${doc.title}`,
    content: `<div>
      <div style="font-size:11px; color:var(--text-muted); margin-bottom:10px;">文件路径: <code>${escapeHtml(doc.path)}</code></div>
      <div class="markdown-rendered-view" style="max-height:300px; overflow-y:auto; padding:12px; background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:6px;">
        ${renderMarkdownToHtml(doc.previewContent || '暂无内容预览')}
      </div>
    </div>`,
    confirmText: '关闭'
  });
}

if (typeof window !== 'undefined') {
  window.renderNodeDetailView = renderNodeDetailView;
}
