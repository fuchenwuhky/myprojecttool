/**
 * 通用月历组件与档案馆双节渲染器 (scripts/collapse/calendar-widget.js)
 * 1. 成品与证据 (P06) 与 档案馆 (P04) 共用相同月历组件；
 * 2. 关闭时展示「今天 · 真实月日」或所选日期，展开为月历浮层，不挤占左右栏；
 * 3. 可翻范围为今天往前十二个月到本月，将来日期禁用；
 * 4. 有数据为黑且可选，无数据或将来为灰且不可选；
 * 5. 档案馆分为「长期文档」(POS/BRD/GOV/MPL) 与「按日期」(其余分类) 上下两截。
 */

const CALENDAR_BASE_TODAY = formatDateToStandardString(new Date());

/** 月历可翻范围：从今天往前十二个月到本月，不硬编码年份。 */
function getCalendarBounds() {
  const y = Number(CALENDAR_BASE_TODAY.slice(0, 4));
  const m = Number(CALENDAR_BASE_TODAY.slice(5, 7));
  const startMonth = m + 1 - 12;
  const minYear = startMonth <= 0 ? y - 1 : y;
  return { minY: minYear, minM: startMonth <= 0 ? startMonth + 12 : startMonth, maxY: y, maxM: m };
}

/** 初始化或读取全局日历组件交互状态。 */
function getCalendarState() {
  const baseY = Number(CALENDAR_BASE_TODAY.slice(0, 4));
  const baseM = Number(CALENDAR_BASE_TODAY.slice(5, 7));
  if (!AppState.calendarDate) AppState.calendarDate = CALENDAR_BASE_TODAY;
  if (!AppState.calendarYear) AppState.calendarYear = baseY;
  if (!AppState.calendarMonth) AppState.calendarMonth = baseM;
  if (AppState.calendarOpen === undefined) AppState.calendarOpen = false;
  return AppState;
}

/** 取「X月X日」文本，去掉前导零。 */
function formatCalendarMonthDay(dateStr) {
  const parts = String(dateStr).split('-');
  return `${Number(parts[1])}月${Number(parts[2])}日`;
}

/** 格式化日期按钮展示文本。 */
function formatCalendarDateLabel(dateStr) {
  if (dateStr === CALENDAR_BASE_TODAY) return `今天 · ${formatCalendarMonthDay(CALENDAR_BASE_TODAY)}`;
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

/** 计算特定日期在特定页面中的数据条数。 */
function countDayItemsForCalendar(page, dateStr, proj) {
  if (page === 'artifacts') return countArtifactsOnDate(dateStr, proj.artifacts);
  if (page === 'archive') return countPlansOnDate(dateStr, proj.plans);
  return 0;
}

/** 切换日历浮层的展开与收起。 */
function toggleCalendarPopover(page) {
  const state = getCalendarState();
  state.calendarOpen = !state.calendarOpen;
  renderCurrentView();
}
window.toggleCalendarPopover = toggleCalendarPopover;

/** 跨月份导航，限制在真实可翻范围内。 */
function navigateCalendarMonth(dir) {
  const state = getCalendarState();
  const bounds = getCalendarBounds();
  let y = state.calendarYear;
  let m = state.calendarMonth + dir;
  if (m < 1) { y -= 1; m = 12; }
  else if (m > 12) { y += 1; m = 1; }

  if (y < bounds.minY || (y === bounds.minY && m < bounds.minM)) { y = bounds.minY; m = bounds.minM; }
  if (y > bounds.maxY || (y === bounds.maxY && m > bounds.maxM)) { y = bounds.maxY; m = bounds.maxM; }

  state.calendarYear = y;
  state.calendarMonth = m;
  renderCurrentView();
}
window.navigateCalendarMonth = navigateCalendarMonth;

/** 将月历选中日期重置为今天。 */
function returnCalendarToToday() {
  const state = getCalendarState();
  state.calendarYear = Number(CALENDAR_BASE_TODAY.slice(0, 4));
  state.calendarMonth = Number(CALENDAR_BASE_TODAY.slice(5, 7));
  state.calendarDate = CALENDAR_BASE_TODAY;
  state.userSelectedDate = true;
  state.calendarOpen = false;
  renderCurrentView();
}
window.returnCalendarToToday = returnCalendarToToday;

/** 选中特定日期并重新渲染当前视图。 */
function selectCalendarDate(dateStr) {
  const state = getCalendarState();
  if (dateStr > CALENDAR_BASE_TODAY) return;
  state.calendarDate = dateStr;
  state.userSelectedDate = true;
  state.calendarOpen = false;
  renderCurrentView();
}
window.selectCalendarDate = selectCalendarDate;

/** 渲染单个月历日期单元格（黑灰逻辑：有数据为黑且可选，无数据或将来为灰且不可选）。 */
function renderCalendarDayCell(dateInfo, page, proj) {
  const { day, year, month } = dateInfo;
  const mStr = String(month).padStart(2, '0');
  const dStr = String(day).padStart(2, '0');
  const dateStr = `${year}-${mStr}-${dStr}`;
  const isFuture = dateStr > CALENDAR_BASE_TODAY;
  const isSelected = dateStr === AppState.calendarDate;
  const count = isFuture ? 0 : countDayItemsForCalendar(page, dateStr, proj);
  const hasData = count > 0 && !isFuture;

  const dayClass = hasData ? 'has-data' : 'no-data';
  const selClass = isSelected ? 'selected-day' : '';
  const futureClass = isFuture ? 'future-day' : '';
  const disabledAttr = hasData ? '' : 'disabled';
  const clickHandler = hasData ? `onclick="selectCalendarDate('${dateStr}')"` : '';
  const titleAttr = hasData ? `${dateStr}: ${count} 项` : `${dateStr}: 无数据`;

  return `<button type="button" class="calendar-day ${dayClass} ${selClass} ${futureClass}" ${disabledAttr}
    ${clickHandler} title="${titleAttr}">
    <span class="day-num">${day}</span>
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
  const bounds = getCalendarBounds();
  const canPrev = !(y === bounds.minY && m === bounds.minM);
  const canNext = !(y === bounds.maxY && m === bounds.maxM);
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
function partitionArchiveDocsByDate(plans, selectedDate) {
  const longTermDocs = [];
  const datedDocs = [];
  const state = getCalendarState();
  const applyFilter = Boolean(state.userSelectedDate);
  for (const p of plans || []) {
    if (LONG_TERM_PREFIXES.includes(p.prefix)) {
      longTermDocs.push(p);
    } else if (!applyFilter || p.date === selectedDate) {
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
  const { longTermDocs, datedDocs } = partitionArchiveDocsByDate(allPlans, state.calendarDate);
  const groupsLong = groupArchiveDocs(longTermDocs);
  const groupsDated = groupArchiveDocs(datedDocs);

  const longCategories = [];
  const datedCategories = [];
  for (const c of ARCHIVE_CATEGORIES) {
    if (LONG_TERM_PREFIXES.includes(c.prefix)) longCategories.push(c);
    else datedCategories.push(c);
  }
  datedCategories.push(OTHER_ARCHIVE_CATEGORY);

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
  const proj = getProject();
  ensureArchiveDocsLoaded(proj);
  if (AppState.scenario === 'empty' || proj.plans.length === 0) {
    return `<div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
      <h2 style="font-size:18px; color:var(--text-main);">档案馆暂无文档</h2>
      <p style="color:var(--text-muted); margin-top:8px; font-size:13px;">当前项目 docs/ 目录下还没有可归档的文档。</p>
      <button class="btn-secondary" style="margin-top:16px;" onclick="navigateTo('workbench')">返回工作台</button>
    </div>`;
  }

  const q = (AppState.planSearch || '').toLowerCase().trim();
  const filteredPlans = filterPlansByQuery(proj.plans, q);
  const selectedDoc = findSelectedPlan(filteredPlans, proj.plans[0], AppState.selectedPlanId);
  const matchedPrefixes = collectMatchedPrefixes(filteredPlans);

  const sidebarHtml = renderArchiveTwoSectionSidebar({
    allPlans: filteredPlans, selectedDoc, hasQuery: Boolean(q),
    matchedPrefixes, totalFiltered: filteredPlans.length, proj
  });
  const readerHtml = renderPlanReaderPane(selectedDoc);

  return `<div style="display:flex; flex-direction:column; gap:12px;">
    <div class="page-title-row"><h1 class="page-title">档案馆</h1></div>
    <div class="plans-layout">${sidebarHtml}${readerHtml}</div>
  </div>`;
}

/** 过滤特定日期的交付物集合。 */
function filterArtifactsByCalendarDate(artifacts, dateStr) {
  const state = getCalendarState();
  const applyFilter = Boolean(state.userSelectedDate);
  if (!applyFilter) return artifacts || [];
  const result = [];
  for (const a of artifacts || []) {
    const d = String(a.createdAt || a.date || '').slice(0, 10);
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
      <p style="color:var(--text-muted); font-size:12px; margin-top:6px;">当前项目还没有登记的交付物或证据文件。</p>
      <button class="btn-secondary" style="margin-top:12px;" onclick="navigateTo('workbench')">返回工作台</button>
    </div>`;
  }

  const state = getCalendarState();
  const dayArtifacts = filterArtifactsByCalendarDate(proj.artifacts, state.calendarDate);
  const filtered = filterArtifactsList(dayArtifacts, AppState.artifactFilter);
  const selectedArtifact = findSelectedArtifact(filtered, proj.artifacts);
  if (selectedArtifact && !selectedArtifact.previewContent && selectedArtifact.docState === undefined && typeof LiveRows !== 'undefined' && LiveRows.artifactDoc) {
    void LiveRows.artifactDoc(selectedArtifact, false);
  }
  const curListHtml = renderArtifactCardList(filtered, selectedArtifact);
  const previewHtml = renderArtifactPreviewPane(selectedArtifact);

  const stageOpts = renderArtifactStageOptions(AppState.artifactFilter.stage, proj.artifacts);
  const nodeOpts = renderArtifactNodeOptions(proj.nodes, AppState.artifactFilter.node);
  const typeOpts = renderArtifactTypeOptions(AppState.artifactFilter.type, proj.artifacts);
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
