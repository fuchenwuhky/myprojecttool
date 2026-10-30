/**
 * 工序折线图的阶段标签、图例条目与阶段提示；只读项目行数据生成 HTML 片段，
 * 不写回记录。从 content-view.js 拆出，保持单文件行数与函数职责边界。
 */

/** 渲染工序阶段列标签集合；当前范围内没有可见节点的列不画标签，避免标签堆在左侧。 */
function renderStageLabels(stages, proj, layout) {
  const { x, minX, width } = layout;
  const labels = [];
  for (let index = 0; index < stages.length; index += 1) {
    const stage = stages[index];
    const sNodes = proj.nodes.filter(/** 匹配阶段工序 */ n => stage.nodeIds.includes(n.id));
    if (sNodes.length === 0) continue;
    let minNodeX = Infinity;
    for (const n of sNodes) minNodeX = Math.min(minNodeX, x(n.graphPos?.x || minX));
    const left = Math.max(16, minNodeX - 24);
    const cleanName = stage.name.replace(/^阶段\s*[^:：]+[:：]\s*/, '');
    labels.push(`<div class="process-stage" style="left:${left / width * 100}%">${escapeHtml(cleanName)}</div>`);
  }
  return labels.join('');
}

/** 图例条目只列图中真实出现的线型；实线写明是同一计划版本内的阶段顺序，不是依赖关系。 */
function processLegendItems(paths) {
  const kinds = new Set(paths.map(/** 收集实际线型。 */ (path) => path.kind));
  const items = [];
  if (kinds.has('')) items.push('<span><i class="process-legend-line" aria-hidden="true"></i>同一计划版本内相邻阶段（阶段顺序，非依赖关系）</span>');
  if (kinds.has('future')) items.push('<span><i class="process-legend-line future" aria-hidden="true"></i>待推进</span>');
  if (kinds.has('branch')) items.push('<span><i class="process-legend-line branch" aria-hidden="true"></i>并行</span>');
  return items.join('');
}

/** 阶段提示原文：未找到阶段的节点数与列内并列名称如实写出，没有异常时不显示。 */
function processStageNotice(proj) {
  const notice = proj.stageNotice || null;
  if (!notice) return '';
  const parts = [];
  if (notice.unmatched > 0) parts.push(`${notice.unmatched} 个节点在库内没有对应阶段，单列成「阶段未提供」，不参与连线。`);
  for (const variant of notice.variants || []) {
    const text = variant.names.map(/** 名称与条数。 */ ([name, count]) => `「${name}」${count} 项`).join('、');
    parts.push(`第 ${variant.ordinal} 列存在不同名称：${text}；列名取出现最多的一种。`);
  }
  return parts.length === 0 ? '' : `<p class="secondary-text linegraph-stage-notice" style="margin:6px 0 0;">${escapeHtml(parts.join(''))}</p>`;
}
