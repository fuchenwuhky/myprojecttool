/**
 * C02 生产渲染层主逻辑与交互控制器 (App Controller)
 * 纯原生 JS 实现，零外部依赖；数据一律来自本地服务适配层，无示例数据。
 */

// 全局应用状态
const AppState = {
  currentProjectId: null,
  currentPage: 'project-select',
  previousPage: 'project-select',
  previousState: {},
  currentNodeId: null,
  scenario: 'loading',
  nodeTreeFilter: {
    role: 'all',
    status: 'all',
    search: '',
    time: 'today',
    day: null,
    viewMode: 'linegraph',
    expandedProjects: {},
    expandedCycles: {},
    expandedStages: {}
  },
  rawRecordsTab: 'all',
  rawRecordsSearch: '',
  selectedPlanId: 'PLN-20261021-001',
  selectedArtifactId: 'ART-001',
  artifactFilter: { stage: 'all', type: 'all', node: 'all' },
  gitBranch: 'all',
  gitViewMode: 'graph',
  gitSelectedHash: null,
  gitLoadMoreCount: 0,
  nodeTreeSelectedId: null,
  hideFloating: false,
  expandedArchiveCategories: {}
};

// 页面中文名称映射 (用于动态生成面包屑与返回文案)
const PAGE_TITLES = {
  'project-select': '项目选择',
  'workbench': '工作台看板',
  'nodetree': '工序节点树',
  'node-detail': '节点详情',
  'plans': '档案馆',
  'archive': '档案馆',
  'artifacts': '成品与证据',
  'git': 'Git 提交记录',
  'raw-records': '原始事实记录',
  'questions': '消息与业务问答',
  'team': '成员与分工',
  'settings': '系统设置'
};

/** 取当前活动项目行；无项目时退回共享空行，视图按空态渲染。 */
function getProject() {
  if (!window.__c02EmptyRow) {
    window.__c02EmptyRow = LiveRows.cardRow({ id: 'none', name: '未选择项目', rootPath: '', createdAt: '' });
  }
  return LiveRows.rowOf(AppState.currentProjectId) || window.__c02EmptyRow;
}

/** 保存离开原页面时的滚动位置与局部筛选快照，供详情页返回时无缝恢复。 */
function saveNavigationSnapshot() {
  const treeListEl = document.getElementById('tree-list-scroll-container');
  const drawerEl = document.querySelector('.nodetree-drawer-pane') || document.querySelector('.tree-detail-drawer');
  const plansReaderEl = document.querySelector('.plans-reader-pane');
  const planListEl = document.querySelector('.plans-list-pane');

  AppState.previousPage = AppState.currentPage;
  AppState.previousState = {
    nodeTreeFilter: JSON.parse(JSON.stringify(AppState.nodeTreeFilter)),
    rawRecordsTab: AppState.rawRecordsTab,
    rawRecordsSearch: AppState.rawRecordsSearch,
    artifactFilter: { ...AppState.artifactFilter },
    scrollPosition: document.getElementById('viewport-container')?.scrollTop || 0,
    treeListScrollPosition: treeListEl ? treeListEl.scrollTop : 0,
    drawerScrollPosition: drawerEl ? drawerEl.scrollTop : 0,
    plansReaderScrollPosition: plansReaderEl ? plansReaderEl.scrollTop : 0,
    planListScrollPosition: planListEl ? planListEl.scrollTop : 0
  };
}

/** 恢复单个容器元素的垂直滚动偏移位置。 */
function restoreElementScroll(target, scrollPos) {
  if (target && typeof scrollPos === 'number') target.scrollTop = scrollPos;
}

/** 恢复视口容器及树列表、抽屉和计划书的内层滚动偏移。 */
function applyContainerScroll(prev, viewport) {
  restoreElementScroll(viewport, prev.scrollPosition);
  restoreElementScroll(document.getElementById('tree-list-scroll-container'), prev.treeListScrollPosition);
  restoreElementScroll(document.querySelector('.nodetree-drawer-pane') || document.querySelector('.tree-detail-drawer'), prev.drawerScrollPosition);
  restoreElementScroll(document.querySelector('.plans-reader-pane'), prev.plansReaderScrollPosition);
  restoreElementScroll(document.querySelector('.plans-list-pane'), prev.planListScrollPosition);
}

/** 在多帧微任务中重试恢复各层容器的滚动位置，消除异步渲染造成的滚动回弹。 */
function restoreNavigationScroll(prev, viewport) {
  const apply = /** 执行单次滚动恢复 */ () => applyContainerScroll(prev, viewport);
  apply();
  setTimeout(apply, 20);
  setTimeout(apply, 60);
}

/** 将导航传参同步至全局状态并在必要时清空节点树单选状态。 */
function applyNavigationOptions(pageId, options) {
  if (options.nodeId) AppState.currentNodeId = options.nodeId;
  if (pageId === 'nodetree' && !options.restorePrevious) {
    AppState.nodeTreeSelectedId = options.nodeId || null;
  }
  if (options.planId) AppState.selectedPlanId = options.planId;
  if (options.artifactId) AppState.selectedArtifactId = options.artifactId;
}

/** 页面导航主函数：切换视图、更新菜单顶栏并处理现场保存与滚动恢复。 */
function navigateTo(pageId, options = {}) {
  if (pageId === 'node-detail' && AppState.currentPage !== 'node-detail') {
    saveNavigationSnapshot();
  }
  applyNavigationOptions(pageId, options);
  AppState.currentPage = pageId;
  updateSidebarSelection();
  updateTopBar();
  renderCurrentView();

  const viewport = document.getElementById('viewport-container');
  if (options.restorePrevious && AppState.previousState) {
    restoreNavigationScroll(AppState.previousState, viewport);
  } else if (viewport) {
    viewport.scrollTop = 0;
  }
}

/** 返回来源页并指示目标页面恢复原有的展开与滚动现场。 */
function returnToPreviousPage() {
  const targetPage = AppState.previousPage || 'nodetree';
  navigateTo(targetPage, { restorePrevious: true });
}

/** 切换工程时彻底重置项目局部状态与筛选字典，避免历史筛选残留。 */
function resetProjectLocalState(proj) {
  AppState.currentNodeId = proj.nodes.length > 0 ? proj.nodes[0].id : null;
  AppState.selectedPlanId = proj.plans.length > 0 ? proj.plans[0].id : null;
  AppState.selectedArtifactId = proj.artifacts.length > 0 ? proj.artifacts[0].id : null;
  AppState.nodeTreeFilter = {
    role: 'all',
    status: 'all',
    search: '',
    time: 'today',
    day: null,
    viewMode: 'linegraph',
    expandedProjects: {},
    expandedCycles: {},
    expandedStages: {}
  };
  AppState.rawRecordsTab = 'all';
  AppState.rawRecordsSearch = '';
  AppState.gitBranch = 'all';
  AppState.gitViewMode = 'graph';
  AppState.gitSelectedHash = null;
  AppState.gitLoadMoreCount = 0;
  AppState.nodeTreeSelectedId = null;
  AppState.artifactFilter = { stage: 'all', type: 'all', node: 'all' };
  AppState.calendarDate = formatDateToStandardString(new Date());
  AppState.calendarYear = Number(AppState.calendarDate.slice(0, 4));
  AppState.calendarMonth = Number(AppState.calendarDate.slice(5, 7));
  AppState.calendarOpen = false;
  AppState.userSelectedDate = false;
  AppState.previousState = {};
}

/** 切换当前全局活动项目；登记 setCurrent 后由适配层重建数据并重绘。 */
function switchProject(projectId) {
  if (!projectId || projectId === AppState.currentProjectId) return;
  AppState.scenario = 'loading';
  renderCurrentView();
  void c02SwitchProject(projectId);
}

/** 同步更新主侧边栏导航链接的激活高亮状态类名。 */
function updateSidebarSelection() {
  for (const el of document.querySelectorAll('.nav-item')) {
    const page = el.getAttribute('data-page');
    const isArchive = page === 'plans' && AppState.currentPage === 'archive';
    if (page === AppState.currentPage || isArchive) el.classList.add('active');
    else el.classList.remove('active');
  }
}

/** 生成顶部动态面包屑 HTML 字符串，含当前周期与来源页返回链。 */
function renderBreadcrumbHtml(proj) {
  const currentPageLabel = PAGE_TITLES[AppState.currentPage] || AppState.currentPage;
  let html = `<span class="breadcrumb-item" onclick="switchProjectPrompt()">${escapeHtml(proj.shortName)}</span>
    <span class="breadcrumb-separator">/</span>
    <span class="breadcrumb-item" onclick="navigateTo('workbench')">${escapeHtml(proj.currentCycle)}</span>
    <span class="breadcrumb-separator">/</span>`;
  if (AppState.currentPage === 'node-detail') {
    const prevLabel = PAGE_TITLES[AppState.previousPage] || '来源页';
    html += `<span class="breadcrumb-item" onclick="returnToPreviousPage()">${escapeHtml(prevLabel)}</span>
      <span class="breadcrumb-separator">/</span>
      <span class="breadcrumb-current">节点详情 (${escapeHtml(AppState.currentNodeId || '未指定')})</span>`;
  } else {
    html += `<span class="breadcrumb-current">${escapeHtml(currentPageLabel)}</span>`;
  }
  return html;
}

/** 根据当前异常场景或采集器连通状态更新顶栏状态药丸徽章。 */
function updateCollectorPill(collectorPillEl, proj) {
  if (AppState.scenario === 'offline') {
    collectorPillEl.className = 'badge badge-status-error';
    collectorPillEl.textContent = '● 采集服务: 未连接/离线';
    return;
  }
  const isConnected = Boolean(proj.collectorStatus?.connected);
  collectorPillEl.className = isConnected ? 'badge badge-status-success' : 'badge badge-status-error';
  collectorPillEl.textContent = isConnected ? '采集正常' : '采集未连接';
}

/** 解析当前待核对角标数值。 */
function resolvePendingBadgeCount(proj) {
  const sliceErr = window.__c02SliceErrors;
  const hasError = Boolean(proj.recordsError || (sliceErr && (sliceErr.records || sliceErr.summary)));
  return (hasError || typeof proj.pendingCount !== 'number') ? null : proj.pendingCount;
}

/** 刷新侧边栏待核对数量角标。 */
function updateSidebarPendingBadge(el, proj) {
  if (!el) return;
  const count = resolvePendingBadgeCount(proj);
  if (count !== null && count > 0) {
    el.textContent = count;
    el.style.display = 'inline-block';
  } else {
    el.style.display = 'none';
  }
}

/** 刷新顶部面包屑、侧边栏待核对数量角标以及采集服务连通状态药丸。 */
function updateTopBar() {
  const proj = getProject();
  const breadcrumbEl = document.getElementById('app-breadcrumb');
  if (breadcrumbEl) breadcrumbEl.innerHTML = renderBreadcrumbHtml(proj);

  updateSidebarPendingBadge(document.getElementById('sidebar-pending-count'), proj);

  const questionCountEl = document.getElementById('sidebar-question-count');
  if (questionCountEl) {
    const openCount = typeof proj.openQuestionCount === 'number' ? proj.openQuestionCount : 0;
    questionCountEl.textContent = openCount;
    questionCountEl.style.display = openCount > 0 ? 'inline-block' : 'none';
  }

  const collectorPillEl = document.getElementById('collector-status-pill');
  if (collectorPillEl) updateCollectorPill(collectorPillEl, proj);
}

/** 刷新侧边栏顶部卡片中当前活动项目的名称与当前执行周期文本。 */
function updateSidebarProjectCard() {
  const proj = getProject();
  const nameEl = document.getElementById('sidebar-project-name');
  const cycleEl = document.getElementById('sidebar-project-cycle');
  if (nameEl) nameEl.textContent = proj.name;
  if (cycleEl) cycleEl.textContent = proj.currentCycle;
}

/** 根据当前调试场景键返回对应的顶部警示通知条 HTML 片段。 */
function getScenarioNoticeHtml(scenario) {
  if (scenario === 'offline') {
    return `<div class="system-notice-bar notice-error">
      <div><strong>本地服务未连接</strong>：无法连接本地数据服务，页面仅显示空态；恢复服务后请点击重试。</div>
      <button class="btn-subtle" onclick="c02RetryLive()">重试连接</button>
    </div>`;
  }
  return '';
}

/** 重试连接本地服务并重建项目数据；入口挂在离线通知条上。 */
function c02RetryLive() {
  AppState.scenario = 'loading';
  renderCurrentView();
  void c02BootLive();
}

/** 捕获当前页面处于聚焦状态的表单输入框 ID 与光标选区起点终点。 */
function captureFocusState() {
  const el = document.activeElement;
  if (!el || (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') || !el.id) return null;
  let selStart = null;
  let selEnd = null;
  try {
    selStart = el.selectionStart;
    selEnd = el.selectionEnd;
  } catch (_) {}
  return { id: el.id, selStart, selEnd };
}

/** 恢复全容器渲染前所记录的输入框焦点与文字选区位置。 */
function restoreFocusState(focusState) {
  if (!focusState?.id) return;
  const el = document.getElementById(focusState.id);
  if (!el) return;
  el.focus();
  if (typeof focusState.selStart === 'number' && typeof focusState.selEnd === 'number') {
    try {
      el.setSelectionRange(focusState.selStart, focusState.selEnd);
    } catch (_) {}
  }
}

/** 默认空视图渲染器。 */
function defaultViewRenderer() {
  return '';
}

/** 获取当前页面对应的视图渲染函数。 */
function getViewRenderer(page) {
  const map = {
    'project-select': window.renderProjectSelectView,
    'workbench': window.renderWorkbenchView,
    'nodetree': window.renderNodeTreeView,
    'node-detail': window.renderNodeDetailView,
    'plans': window.renderPlansView,
    'archive': window.renderPlansView,
    'artifacts': window.renderArtifactsView,
    'git': window.renderGitView,
    'raw-records': window.renderRawRecordsView,
    'questions': window.renderQuestionsView,
    'team': window.renderTeamView,
    'settings': window.renderSettingsView
  };
  return map[page] || window.renderProjectSelectView || defaultViewRenderer;
}

/** 挑选折线图首屏优先定位的圆点：选中项优先，其次取最靠上的「进行中」主范围节点。 */
function pickLineGraphTargetDot(container) {
  const selected = container.querySelector('.line-node-dot.selected');
  if (selected) return selected;
  const selector = '.line-node-dot[data-status="进行中"]:not(.context), .line-node-dot[data-status="in_progress"]:not(.context)';
  let list = [...container.querySelectorAll(selector)];
  if (list.length === 0) {
    list = [...container.querySelectorAll('.line-node-dot[data-status="进行中"], .line-node-dot[data-status="in_progress"]')];
  }
  if (list.length === 0) return null;
  list.sort(/** 最靠上、最靠左优先。 */ (a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft);
  return list[0];
}

/** 若处于折线图模式，滚入正在进行的或选中的工序节点，确保 1280×720 首屏可见。 */
function scrollLineGraphIntoView() {
  const container = document.getElementById('linegraph-scroll-container');
  if (!container) return;
  const targetDot = pickLineGraphTargetDot(container);
  if (!targetDot) return;
  const zoom = Number(AppState.graphZoom) || 1;
  const maxScroll = container.scrollWidth - container.clientWidth;
  const width = container.clientWidth;
  const targetLeft = targetDot.offsetLeft * zoom;
  if (maxScroll <= 0 || targetLeft + 110 * zoom <= width - 16) {
    container.scrollLeft = 0;
  } else {
    const desired = Math.max(0, Math.round(targetLeft - width * 0.5));
    container.scrollLeft = Math.min(maxScroll, desired);
  }
  const viewport = document.getElementById('viewport-container');
  if (viewport && typeof targetDot.getBoundingClientRect === 'function') {
    const rect = targetDot.getBoundingClientRect();
    if (rect.bottom + 64 > window.innerHeight) {
      viewport.scrollTop += Math.max(0, Math.round(rect.bottom + 72 - window.innerHeight));
    }
  }
}

/** 若处于节点树视图且选中了特定工序节点，平滑滚入居中可视范围。 */
function scrollSelectedNodeIntoView() {
  if (AppState.currentPage !== 'nodetree') return;
  scrollLineGraphIntoView();
  setTimeout(/** 延迟滚动选中列表节点 */ () => {
    const activeEl = document.querySelector('.tree-node-item.selected');
    if (activeEl) activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 50);
}

/** 打开项目页时按当前页需要的切片取数；同一页读取中不重复发起，读完后按真实结果重绘。 */
function loadCurrentPageSlices() {
  const row = getProject();
  const page = AppState.currentPage;
  if (!row || row.id === 'none' || page === 'project-select') return;
  if (LiveRows.pageReady(page) || row.slicesLoading === page) return;
  row.slicesLoading = page;
  void LiveRows.refreshForPage(page).then(/** 本页切片读取完成后重绘。 */ function () {
    row.slicesLoading = null;
    if (AppState.scenario === 'normal' && AppState.currentPage !== 'project-select') renderCurrentView();
  });
}

/** 读取中骨架：场景加载与页面数据未到位共用，不用空态冒充读取中。 */
function c02LoadingPanelHtml() {
  return `<div style="text-align:center; padding:80px 20px;">
      <div style="width:22px; height:22px; margin:0 auto; border:3px solid var(--border-light); border-top-color:var(--text-muted); border-radius:50%; animation:spin 1s linear infinite;"></div>
      <h2 style="font-size:16px; margin-top:12px; color:var(--text-main);">正在读取本地项目数据...</h2>
      <p style="color:var(--text-muted); font-size:12px; margin-top:6px;">连接本地服务并加载项目登记与采集记录，请稍候</p>
    </div>`;
}

/** 正常态下当前页切片还没读到：此时画读取中，不让页面按零数据画成空态。 */
function c02PageDataPending() {
  if (AppState.scenario !== 'normal') return false;
  if (AppState.currentPage === 'project-select') return false;
  if (!LiveRows.rowOf(AppState.currentProjectId)) return false;
  return !LiveRows.pageReady(AppState.currentPage);
}

/** 渲染整页骨架 HTML 并分发至对应子模块视图渲染器。 */
function renderCurrentView() {
  const container = document.getElementById('viewport-container');
  if (!container) return;
  const focusState = captureFocusState();

  if (AppState.scenario === 'loading') {
    container.innerHTML = c02LoadingPanelHtml();
    return;
  }

  const noticeHtml = getScenarioNoticeHtml(AppState.scenario);
  if (c02PageDataPending()) {
    container.innerHTML = noticeHtml + c02LoadingPanelHtml();
    updateTopBar();
    loadCurrentPageSlices();
    return;
  }
  const renderer = getViewRenderer(AppState.currentPage);
  container.innerHTML = noticeHtml + renderer();
  bindViewEvents();
  restoreFocusState(focusState);
  updateTopBar();
  scrollSelectedNodeIntoView();
}
