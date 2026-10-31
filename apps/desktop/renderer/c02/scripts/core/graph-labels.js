/**
 * 工序折线图的计划步序列标签、卡片双行断词、状态分档、图例条目、连线计数与阶段提示；
 * 只读当前布局生成 HTML 片段，不写回记录、不重复读库。
 */

/** 渲染计划步序列标签：标签居中压在列的横坐标上。 */
function renderStageLabels(columns) {
  const labels = [];
  for (const column of columns) {
    labels.push(`<div class="process-stage" style="left:${column.x}px;transform:translateX(-50%)">${escapeHtml(column.label)}</div>`);
  }
  return labels.join('');
}

/** 按节点中文状态文案映射过往、当前、未来三档外观类名。 */
function c02NodeStateClass(statusText) {
  if (statusText === '进行中' || statusText === '受阻' || statusText === '待确认') return 'state-current';
  if (statusText === '已验收' || statusText === '完成待验收' || statusText === '已完成') return 'state-past';
  return 'state-future';
}

/** 格式化卡片标题：短标题单行，长标题在分隔点或连字符处分成两行，不断开完整词汇。 */
function c02FormatCardTitle(text) {
  const str = String(text || '');
  if (str.length <= 10) return escapeHtml(str);
  const dotIdx = str.lastIndexOf(' · ');
  if (dotIdx > 0 && dotIdx <= 9) {
    return `${escapeHtml(str.slice(0, dotIdx + 3))}<br>${escapeHtml(str.slice(dotIdx + 3))}`;
  }
  const dashIdx = str.lastIndexOf('-', 10);
  const splitDash = dashIdx > 0 ? dashIdx : str.indexOf('-');
  if (splitDash > 0 && splitDash < str.length - 1) {
    return `${escapeHtml(str.slice(0, splitDash + 1))}<br>${escapeHtml(str.slice(splitDash + 1))}`;
  }
  if (dotIdx > 0) {
    return `${escapeHtml(str.slice(0, dotIdx + 3))}<br>${escapeHtml(str.slice(dotIdx + 3))}`;
  }
  const mid = Math.ceil(str.length / 2);
  return `${escapeHtml(str.slice(0, mid))}<br>${escapeHtml(str.slice(mid))}`;
}

/** 图例条目只列图中真实出现的线型：阶段顺序、修订自连与任务依赖各一条。 */
function processLegendItems(layout) {
  const items = [];
  if (layout.orderLines.length > 0) {
    items.push('<span><i class="process-legend-line" aria-hidden="true"></i>同一计划版本内相邻阶段（阶段顺序，非依赖关系）</span>');
  }
  if (layout.revisionLines.length > 0) {
    items.push('<span><i class="process-legend-line revision" aria-hidden="true"></i>同阶段的上一版 → 这一版</span>');
  }
  if (layout.dependencyLines.length > 0) {
    items.push('<span><i class="process-legend-line dependency" aria-hidden="true"></i>任务依赖（来自 task_dependency）</span>');
  }
  if (layout.contextCount > 0) {
    items.push('<span><i class="process-legend-dot" aria-hidden="true"></i>范围外参照（只为接上前后节点）</span>');
  }
  return items.join('');
}

/** 三类连线分开计数；依赖线另有总数与未连线数，另报范围外参照数，不把没画出来的算成画了。 */
function processLineStats(layout) {
  return `<p class="secondary-text linegraph-line-stats" style="margin:6px 0 0;">阶段线 ${layout.orderLines.length} 条 · 修订自连 ${layout.revisionLines.length} 条 · 任务依赖线 ${layout.dependencyLines.length} 条（共 ${layout.dependencyTotal} 条，未连线 ${layout.dependencyUnconnected} 条） · 范围外参照 ${layout.contextCount} 项</p>`;
}

/** 阶段提示原文：未找到阶段的节点数如实写出，没有异常时不显示。 */
function processStageNotice(layout) {
  const notice = layout.notice || { unmatched: 0 };
  if (!notice.unmatched) return '';
  return `<p class="secondary-text linegraph-stage-notice" style="margin:6px 0 0;">${escapeHtml(`${notice.unmatched} 个节点在库内没有对应阶段，已归入「阶段未提供」列，不参与连线。`)}</p>`;
}
