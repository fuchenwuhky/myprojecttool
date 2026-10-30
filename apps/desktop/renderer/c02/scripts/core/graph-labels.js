/**
 * 工序折线图的阶段列标签、图例条目、连线计数与阶段提示；只读当前布局生成 HTML 片段，
 * 不写回记录、不重复读库。从 content-view.js 拆出，保持单文件行数与函数职责边界。
 */

/** 渲染阶段列标签集合：标签居中压在列的横坐标上，列号与列名都来自库内阶段事实。 */
function renderStageLabels(columns) {
  const labels = [];
  for (const column of columns) {
    labels.push(`<div class="process-stage" style="left:${column.x}px;transform:translateX(-50%)">${escapeHtml(column.label)}</div>`);
  }
  return labels.join('');
}

/** 图例条目只列图中真实出现的线型；顺序线写明是同一计划版本内的阶段顺序，依赖线单列一条。 */
function processLegendItems(layout) {
  const items = [];
  if (layout.orderLines.length > 0) {
    items.push('<span><i class="process-legend-line" aria-hidden="true"></i>同一计划版本内相邻阶段（阶段顺序，非依赖关系）</span>');
  }
  if (layout.dependencyLines.length > 0) {
    items.push('<span><i class="process-legend-line dependency" aria-hidden="true"></i>任务依赖（来自 task_dependency）</span>');
  }
  return items.join('');
}

/** 两类连线分开计数；依赖线另有总数与未连线数，不把没画出来的算成画了。 */
function processLineStats(layout) {
  return `<p class="secondary-text linegraph-line-stats" style="margin:6px 0 0;">顺序线 ${layout.orderLines.length} 条 · 任务依赖线 ${layout.dependencyLines.length} 条（共 ${layout.dependencyTotal} 条，未连线 ${layout.dependencyUnconnected} 条）</p>`;
}

/** 阶段提示原文：未找到阶段的节点数与列内并列名称如实写出，没有异常时不显示。 */
function processStageNotice(layout) {
  const notice = layout.notice || { unmatched: 0, variants: [] };
  const parts = [];
  if (notice.unmatched > 0) parts.push(`${notice.unmatched} 个节点在库内没有对应阶段，单列成「阶段未提供」，不参与连线。`);
  for (const variant of notice.variants || []) {
    const text = variant.names.map(/** 名称与条数。 */ ([name, count]) => `「${name}」${count} 项`).join('、');
    parts.push(`第 ${variant.ordinal} 列存在不同名称：${text}；列名取出现最多的一种。`);
  }
  return parts.length === 0 ? '' : `<p class="secondary-text linegraph-stage-notice" style="margin:6px 0 0;">${escapeHtml(parts.join(''))}</p>`;
}
