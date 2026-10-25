/**
 * 通用月历组件与档案馆双节渲染器 (scripts/collapse/calendar-widget.js)
 * 遵循 STA-20261025-012 标准：
 * 1. 成品与证据 (P06) 与 档案馆 (P04) 共用相同月历组件；
 * 2. 关闭时展示「今天 · 10月25日」或所选日期，展开为月历浮层，不挤占左右栏；
 * 3. 支持 2025-10 至 2026-10 跨年翻月与「回到今天」，将来日期禁用；
 * 4. 0 档最浅，1~3 档按条数加深，最多四档深浅；档案馆深浅只按十六类计算；
 * 5. 档案馆分为「长期文档」(POS/BRD/GOV/MPL) 与「按日期」(其余十六类) 上下两截。
 */

const LONG_TERM_PREFIXES = ['POS', 'BRD', 'GOV', 'MPL'];
const CALENDAR_BASE_TODAY = '2026-10-25';

/** 初始化或读取全局日历组件交互状态。 */
function getCalendarState() {
  if (!AppState.calendarDate) AppState.calendarDate = CALENDAR_BASE_TODAY;
  if (!AppState.calendarYear) AppState.calendarYear = 2026;
  if (!AppState.calendarMonth) AppState.calendarMonth = 10;
  if (AppState.calendarOpen === undefined) AppState.calendarOpen = false;
  return AppState;
}

/** 格式化日期按钮展示文本。 */
function formatCalendarDateLabel(dateStr) {
  if (dateStr === CALENDAR_BASE_TODAY) return '今天 · 10月25日';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) {
    return `${parts[0]}年${parseInt(parts[1], 10)}月${parseInt(parts[2], 10)}日`;
  }
  return dateStr;
}

/** 统计特定日期在交付物列表中的条数。 */
function countArtifactsOnDate(dateStr, artifacts) {
  let count = 0;
  for (const a of artifacts || []) {
    const d = String(a.createdAt || '').slice(0, 10);
    if (d === dateStr) count += 1;
  }
  return count;
}

/** 统计特定日期在十六类按日期归档文档中的条目数。 */
function countPlansOnDate(dateStr, plans) {
  let count = 0;
  for (const p of plans || []) {
    if (LONG_TERM_PREFIXES.includes(p.prefix)) continue;
    if (p.date === dateStr) count += 1;
  }
  return count;
}

/** 计算特定日期在特定页面中的数据条数（用于热力深浅）。 */
function countDayItemsForCalendar(page, dateStr, proj) {
  if (page === 'artifacts') return countArtifactsOnDate(dateStr, proj.artifacts);
  if (page === 'archive') return countPlansOnDate(dateStr, proj.plans);
  return 0;
}

/** 根据数据条目数量计算四档热力深浅等级 (0 ~ 3)。 */
function getCalendarHeatmapTier(count) {
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 4) return 2;
  return 3;
}

/** 切换日历浮层的展开与收起。 */
function toggleCalendarPopover(page) {
  const state = getCalendarState();
  state.calendarOpen = !state.calendarOpen;
  renderCurrentView();
}
window.toggleCalendarPopover = toggleCalendarPopover;

/** 跨月份导航（支持 2025-10 至 2026-10）。 */
function navigateCalendarMonth(dir) {
  const state = getCalendarState();
  let y = state.calendarYear;
  let m = state.calendarMonth + dir;
  if (m < 1) { y -= 1; m = 12; }
  else if (m > 12) { y += 1; m = 1; }

  if (y < 2025 || (y === 2025 && m < 10)) { y = 2025; m = 10; }
  if (y > 2026 || (y === 2026 && m > 10)) { y = 2026; m = 10; }

  state.calendarYear = y;
  state.calendarMonth = m;
  renderCurrentView();
}
window.navigateCalendarMonth = navigateCalendarMonth;

/** 将月历选中日期重置为今天。 */
function returnCalendarToToday() {
  const state = getCalendarState();
  state.calendarYear = 2026;
  state.calendarMonth = 10;
  state.calendarDate = CALENDAR_BASE_TODAY;
  state.calendarOpen = false;
  renderCurrentView();
}
window.returnCalendarToToday = returnCalendarToToday;

/** 选中特定日期并重新渲染当前视图。 */
function selectCalendarDate(dateStr) {
  const state = getCalendarState();
  if (dateStr > CALENDAR_BASE_TODAY) return;
  state.calendarDate = dateStr;
  state.calendarOpen = false;
  renderCurrentView();
}
window.selectCalendarDate = selectCalendarDate;

/** 渲染单个月历日期单元格。 */
function renderCalendarDayCell(dateInfo, page, proj) {
  const { day, year, month } = dateInfo;
  const mStr = String(month).padStart(2, '0');
  const dStr = String(day).padStart(2, '0');
  const dateStr = `${year}-${mStr}-${dStr}`;
  const isFuture = dateStr > CALENDAR_BASE_TODAY;
  const isSelected = dateStr === AppState.calendarDate;
  const count = isFuture ? 0 : countDayItemsForCalendar(page, dateStr, proj);
  const tier = isFuture ? 0 : getCalendarHeatmapTier(count);

  const disabledAttr = isFuture ? 'disabled' : '';
  const selClass = isSelected ? 'selected-day' : '';
  const futureClass = isFuture ? 'future-day' : '';
  const countText = count > 0 ? `<span class="day-count-badge">${count}</span>` : '';

  return `<button type="button" class="calendar-day tier-${tier} ${selClass} ${futureClass}" ${disabledAttr}
    onclick="selectCalendarDate('${dateStr}')" title="${dateStr}: ${count} 项">
    <span class="day-num">${day}</span>
    ${countText}
  </button>`;
}

/** 渲染月历网格中的全部空白与日期格子。 */
function renderCalendarGridCells(year, month, page, proj) {
  const firstDayOfWeek = new Date(year, month - 1, 1).getDay();
  const leadingBlanks = (firstDayOfWeek === 0 ? 7 : firstDayOfWeek) - 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const cells = [];

  for (let b = 0; b < leadingBlanks; b += 1) {
    cells.push('<div class="calendar-day blank-day" aria-hidden="true"></div>');
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(renderCalendarDayCell({ day: d, year, month }, page, proj));
  }
  return cells.join('');
}

/** 渲染弹出月历面板卡片 HTML。 */
function renderCalendarPopoverCard(page, proj) {
  const state = getCalendarState();
  const y = state.calendarYear;
  const m = state.calendarMonth;
  const canPrev = !(y === 2025 && m === 10);
  const canNext = !(y === 2026 && m === 10);
  const cellsHtml = renderCalendarGridCells(y, m, page, proj);

  return `<div class="calendar-popover" id="calendar-popover-panel">
    <div class="calendar-popover-header">
      <div class="calendar-month-nav">
        <button type="button" class="btn-subtle cal-nav-btn" onclick="navigateCalendarMonth(-1)" ${canPrev ? '' : 'disabled'}>◀</button>
        <strong class="cal-current-label">${y}年 ${m}月</strong>
        <button type="button" class="btn-subtle cal-nav-btn" onclick="navigateCalendarMonth(1)" ${canNext ? '' : 'disabled'}>▶</button>
      </div>
      <button type="button" class="btn-subtle cal-today-btn" onclick="returnCalendarToToday()">回到今天</button>
    </div>
    <div class="calendar-week-labels">
      <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
    </div>
    <div class="calendar-days-grid">${cellsHtml}</div>
    <div class="calendar-legend-hint">
      <span>深浅表示条目数：</span>
      <span class="legend-swatch tier-0">0</span>
      <span class="legend-swatch tier-1">1-2</span>
      <span class="legend-swatch tier-2">3-4</span>
      <span class="legend-swatch tier-3">5+</span>
    </div>
  </div>`;
}

/** 渲染日历切换触发按钮及弹出层容器。 */
function renderCalendarWidget(page, proj) {
  const state = getCalendarState();
  const label = formatCalendarDateLabel(state.calendarDate);
  const popoverHtml = state.calendarOpen ? renderCalendarPopoverCard(page, proj) : '';

  return `<div class="calendar-widget-container" style="position:relative; display:inline-block;">
    <button type="button" class="btn-subtle calendar-trigger-btn" onclick="toggleCalendarPopover('${page}')">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
        <line x1="16" y1="2" x2="16" y2="6"></line>
        <line x1="8" y1="2" x2="8" y2="6"></line>
        <line x1="3" y1="10" x2="21" y2="10"></line>
      </svg>
      <span>${escapeHtml(label)}</span>
    </button>
    ${popoverHtml}
  </div>`;
}
window.renderCalendarWidget = renderCalendarWidget;

/** 拆分档案馆文档为长期文档（POS/BRD/GOV/MPL）与当前所选日期的按日期文档。 */
function partitionArchiveDocsByDate(plans, selectedDate, projId) {
  const longTermDocs = [];
  const datedDocs = [];
  for (const p of plans) {
    if (LONG_TERM_PREFIXES.includes(p.prefix)) {
      longTermDocs.push(p);
    } else if (projId !== 'proj-vision' || p.date === selectedDate) {
      datedDocs.push(p);
    }
  }
  return { longTermDocs, datedDocs };
}

/** 渲染档案馆侧栏单个分类分组行。 */
function renderArchiveGroupRow(cat, docs, isExpanded, selectedDocId) {
  const headerHtml = `<div class="archive-cat-header ${isExpanded ? 'expanded' : ''}" onclick="toggleArchiveCategory('${cat.prefix}')">
    <div class="archive-cat-title">
      <span class="archive-cat-arrow">${isExpanded ? '▼' : '▶'}</span>
      <span class="badge badge-mono archive-cat-prefix">${escapeHtml(cat.prefix)}</span>
      <span class="archive-cat-name">${escapeHtml(cat.name)}</span>
    </div>
    <span class="archive-cat-count">${docs.length} 份</span>
  </div>`;

  if (!isExpanded) return headerHtml;
  if (docs.length === 0) {
    return `${headerHtml}<div class="archive-cat-body"><div class="secondary-text" style="padding:6px 12px; font-size:12px;">这一类还没有文档</div></div>`;
  }
  let itemsHtml = '';
  for (const d of docs) {
    itemsHtml += renderSinglePlanListItem(d, selectedDocId);
  }
  return `${headerHtml}<div class="archive-cat-body">${itemsHtml}</div>`;
}

/** 渲染指定分类集合的分组 HTML 列表。 */
function renderArchiveCategoryRows(categories, groups, params) {
  const { selectedDoc, hasQuery, matchedPrefixes } = params;
  const rows = [];
  for (const cat of categories) {
    const isExpanded = isCategoryExpanded(cat.prefix, selectedDoc.prefix, hasQuery, matchedPrefixes);
    rows.push(renderArchiveGroupRow(cat, groups[cat.prefix] || [], isExpanded, selectedDoc.id));
  }
  return rows.join('');
}

/** 渲染档案馆左侧栏双截分类集合（长期文档 + 按日期）。 */
function renderArchiveTwoSectionSidebar(params) {
  const { allPlans, selectedDoc, hasQuery, matchedPrefixes, totalFiltered, proj } = params;
  const state = getCalendarState();
  const { longTermDocs, datedDocs } = partitionArchiveDocsByDate(allPlans, state.calendarDate, proj.id);
  const groupsLong = groupArchiveDocs(longTermDocs);
  const groupsDated = groupArchiveDocs(datedDocs);

  const longCategories = [];
  const datedCategories = [];
  for (const c of ARCHIVE_CATEGORIES) {
    if (LONG_TERM_PREFIXES.includes(c.prefix)) longCategories.push(c);
    else datedCategories.push(c);
  }

  const longRowsHtml = renderArchiveCategoryRows(longCategories, groupsLong, params);
  const datedRowsHtml = renderArchiveCategoryRows(datedCategories, groupsDated, params);
  const calendarWidgetHtml = renderCalendarWidget('archive', proj);

  return `<div class="plans-sidebar">
    <div style="display:flex; gap:6px; align-items:center; margin-bottom:8px;">
      <input type="search" id="plans-search-input" aria-label="检索计划或文档" placeholder="检索标题、编号或正文..."
        value="${escapeHtml(AppState.planSearch || '')}" oninput="handlePlanSearchInput(this.value)" style="flex:1;">
      ${calendarWidgetHtml}
    </div>
    ${hasQuery && totalFiltered === 0 ? '<div class="secondary-text" style="padding:12px 4px;">无匹配的文档</div>' : ''}
    <div class="archive-section-title">长期文档</div>
    <div class="archive-categories-list" style="display:flex; flex-direction:column; gap:2px; margin-bottom:12px;">
      ${longRowsHtml}
    </div>
    <div class="archive-section-title">按日期</div>
    <div class="archive-categories-list" style="display:flex; flex-direction:column; gap:2px;">
      ${datedRowsHtml}
    </div>
  </div>`;
}

/** 覆盖重写档案馆主视图渲染逻辑以对齐双节分类与月历。 */
function renderPlansViewWithCalendar() {
  ensurePlanEditorStyles();
  const proj = getProject();
  ensureArchiveDocsLoaded(proj);
  if (AppState.scenario === 'empty' || proj.plans.length === 0) {
    return `<div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
      <h2 style="font-size:18px; color:var(--text-main);">档案馆暂无文档</h2>
      <p style="color:var(--text-muted); margin-top:8px; font-size:13px;">请在 docs/ 目录下按协作约定文档分类编制各阶段记录。</p>
      <button class="btn-primary" style="margin-top:16px;" onclick="setScenario('normal')">恢复示例档案</button>
    </div>`;
  }

  const q = (AppState.planSearch || '').toLowerCase().trim();
  const filteredPlans = filterPlansByQuery(proj.plans, q);
  const selectedDoc = findSelectedPlan(filteredPlans, proj.plans[0], AppState.selectedPlanId);
  const isApproved = selectedDoc.status === 'approved' || selectedDoc.status === 'active';
  const isReadonlyPerm = AppState.scenario === 'no_permission';
  const matchedPrefixes = collectMatchedPrefixes(filteredPlans);

  const sidebarHtml = renderArchiveTwoSectionSidebar({
    allPlans: filteredPlans, selectedDoc, hasQuery: Boolean(q),
    matchedPrefixes, totalFiltered: filteredPlans.length, proj
  });
  const readerHtml = renderPlanReaderPane(selectedDoc, proj, isApproved, isReadonlyPerm);

  return `<div style="display:flex; flex-direction:column; gap:12px;">
    <div class="page-title-row"><h1 class="page-title">档案馆</h1></div>
    <div class="plans-layout">${sidebarHtml}${readerHtml}</div>
  </div>`;
}

/** 过滤特定日期的交付物集合。 */
function filterArtifactsByCalendarDate(artifacts, dateStr, projId) {
  if (projId && projId !== 'proj-vision') return artifacts || [];
  const result = [];
  for (const a of artifacts || []) {
    const d = String(a.createdAt || '').slice(0, 10);
    if (d === dateStr) result.push(a);
  }
  return result;
}

/** 覆盖重写成品与证据主视图渲染逻辑以支持日历过滤且移除时间折叠。 */
function renderArtifactsViewWithCalendar() {
  const proj = getProject();
  if (AppState.scenario === 'empty' || proj.artifacts.length === 0) {
    return `<div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
      <h2 style="font-size:16px;">成品与证据暂无数据</h2>
      <p style="color:var(--text-muted); font-size:12px; margin-top:6px;">未检测到已登记的交付物或证据</p>
      <button class="btn-primary" style="margin-top:12px;" onclick="setScenario('normal')">恢复正常示例</button>
    </div>`;
  }

  const state = getCalendarState();
  const dayArtifacts = filterArtifactsByCalendarDate(proj.artifacts, state.calendarDate, proj.id);
  const filtered = filterArtifactsList(dayArtifacts, AppState.artifactFilter);
  const selectedArtifact = findSelectedArtifact(filtered, proj.artifacts);
  const curListHtml = renderArtifactCardList(filtered, selectedArtifact);
  const previewHtml = renderArtifactPreviewPane(selectedArtifact);

  const stageOpts = renderArtifactStageOptions(AppState.artifactFilter.stage);
  const nodeOpts = renderArtifactNodeOptions(proj.nodes, AppState.artifactFilter.node);
  const typeOpts = renderArtifactTypeOptions(AppState.artifactFilter.type);
  const calendarHtml = renderCalendarWidget('artifacts', proj);

  const filterBarHtml = `<div class="evidence-filter-bar">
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
    <div style="display:flex; align-items:center; gap:6px; margin-left:auto;">
      ${calendarHtml}
      <span style="font-size:12px; color:var(--text-muted);">共 ${filtered.length} 项</span>
    </div>
  </div>`;

  return `<div class="evidence-container">
    <div class="page-title-row"><div><h1 class="page-title">成品与证据</h1></div></div>
    ${filterBarHtml}
    <div class="artifacts-layout">
      <div class="artifacts-sidebar">${curListHtml}</div>
      <div class="artifacts-reader-pane">${previewHtml}</div>
    </div>
  </div>`;
}

if (typeof window !== 'undefined') {
  window.renderPlansView = renderPlansViewWithCalendar;
  window.renderArtifactsView = renderArtifactsViewWithCalendar;
}
