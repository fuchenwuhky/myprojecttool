/**
 * C02 前端页面草案 - 主逻辑与交互控制器 (App Controller)
 * 纯原生 JS 实现，零外部依赖，支持本地双击 index.html 直接完整体验。
 * 遵循 STA-20261021-002 修正要求与 CHK-20261021-001 v0.2 标准。
 */

// 全局应用状态
const AppState = {
  currentProjectId: 'proj-alpha',
  currentPage: 'project-select',
  previousPage: 'project-select',
  previousState: {},
  currentNodeId: 'C02-UI-001',
  scenario: 'normal',
  nodeTreeFilter: {
    role: 'all',
    status: 'all',
    search: '',
    time: 'week',
    viewMode: 'linegraph',
    expandedProjects: { 'proj-alpha': true, 'proj-beta': true, 'proj-chinese-space': true, 'proj-vision': true },
    expandedCycles: { 'cycle-c02': true, 'cycle-q4': true, 'cycle-c01': true },
    expandedStages: { 'stage-s01': true, 'stage-s02': true, 'stage-q4-s1': true, 'stage-c01-s1': true }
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
  'artifacts': '成品与证据',
  'git': 'Git 记录',
  'raw-records': '原始事实记录',
  'team': '成员与分工',
  'settings': '系统设置'
};

/** 获取当前活动项目数据模型对象；若未指定则退回默认 alpha 项目。 */
function getProject() {
  return MOCK_PROJECTS[AppState.currentProjectId] || MOCK_PROJECTS['proj-alpha'];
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
    time: 'week',
    viewMode: 'linegraph',
    expandedProjects: { 'proj-alpha': true, 'proj-beta': true, 'proj-chinese-space': true, 'proj-vision': true },
    expandedCycles: { 'cycle-c02': true, 'cycle-q4': true, 'cycle-c01': true },
    expandedStages: { 'stage-s01': true, 'stage-s02': true, 'stage-q4-s1': true, 'stage-c01-s1': true }
  };
  AppState.rawRecordsTab = 'all';
  AppState.rawRecordsSearch = '';
  AppState.gitBranch = 'all';
  AppState.gitViewMode = 'graph';
  AppState.gitSelectedHash = null;
  AppState.gitLoadMoreCount = 0;
  AppState.nodeTreeSelectedId = null;
  AppState.artifactFilter = { stage: 'all', type: 'all', node: 'all' };
  AppState.calendarDate = '2026-10-25';
  AppState.calendarYear = 2026;
  AppState.calendarMonth = 10;
  AppState.calendarOpen = false;
  AppState.userSelectedDate = false;
  AppState.previousState = {};
}

/** 切换当前全局活动项目；不可读异常路径弹出阻断提示并不污染状态。 */
function switchProject(projectId) {
  if (projectId === 'proj-broken') {
    showModal({
      title: '项目读取失败',
      content: `<div class="notice-error" style="padding:12px;border-radius:6px;">
        <strong>错误：找不到项目工作目录</strong>
        <p style="margin-top:6px;">路径 <code>E:/non-existent-drive/project</code> 不存在或当前无读取权限。</p>
        <p style="margin-top:4px;color:var(--text-muted);font-size:12px;">此错误不会影响已登记的其他项目，系统已保持当前项目不变，亦不会改动真实磁盘或文件。</p>
      </div>`,
      confirmText: '我知道了'
    });
    return;
  }
  AppState.currentProjectId = projectId;
  const proj = getProject();
  resetProjectLocalState(proj);
  updateSidebarProjectCard();
  updateTopBar();
  renderCurrentView();
}

/** 同步更新主侧边栏导航链接的激活高亮状态类名。 */
function updateSidebarSelection() {
  for (const el of document.querySelectorAll('.nav-item')) {
    const page = el.getAttribute('data-page');
    if (page === AppState.currentPage) el.classList.add('active');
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
  if (AppState.scenario === 'no_permission') {
    collectorPillEl.className = 'badge badge-status-error';
    collectorPillEl.textContent = '访问权限: 只读受限';
    return;
  }
  const isConnected = Boolean(proj.collectorStatus?.connected);
  collectorPillEl.className = isConnected ? 'badge badge-status-success' : 'badge badge-status-error';
  collectorPillEl.textContent = isConnected ? '采集正常' : '采集未连接';
}

/** 刷新顶部面包屑、侧边栏待核对数量角标以及采集服务连通状态药丸。 */
function updateTopBar() {
  const proj = getProject();
  const breadcrumbEl = document.getElementById('app-breadcrumb');
  if (breadcrumbEl) breadcrumbEl.innerHTML = renderBreadcrumbHtml(proj);

  const pendingCountEl = document.getElementById('sidebar-pending-count');
  if (pendingCountEl) {
    let pendingCount = 0;
    for (const r of proj.rawRecords) if (r.status === 'pending') pendingCount += 1;
    pendingCountEl.textContent = pendingCount;
    pendingCountEl.style.display = pendingCount > 0 ? 'inline-block' : 'none';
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
  const NOTICES = {
    offline: `<div class="system-notice-bar notice-error">
      <div><strong>采集通路已断开</strong>：服务端 (端口 41062) 连接中断，当前为离线缓存状态，数据库未实时同步。</div>
      <button class="btn-subtle" onclick="setScenario('normal')">恢复正常</button>
    </div>`,
    invalid_dir: `<div class="system-notice-bar notice-warning">
      <div><strong>目录规范校验不合规</strong>：检测到 1 项孤立交付物脱离节点规范存在，已列入待核对，请前往设置或原始记录处理。</div>
      <button class="btn-warning" onclick="navigateTo('settings')">查看详情</button>
    </div>`,
    identity_mismatch: `<div class="system-notice-bar notice-warning">
      <div><strong>成员身份不一致警示</strong>：外部分析助手 (Demo) 未开工上报即产生观测记录，系统已拦截并等待人工归属核认。</div>
      <button class="btn-warning" onclick="navigateTo('team')">核验成员</button>
    </div>`,
    stale: `<div class="system-notice-bar notice-info">
      <div><strong>状态可能过时提示</strong>：距离上次采集同步已超过 30 分钟，当前可能存在尚未入库的外部操作。</div>
      <button class="btn-subtle" onclick="setScenario('normal')">刷新同步</button>
    </div>`,
    no_permission: `<div class="system-notice-bar notice-error">
      <div><strong>权限受限 / 只读保护状态</strong>：当前账户未获得该工程目录的写操作凭据或任职授权，已自动进入只读保护模式，无法新建任职或登记新工序。</div>
      <button class="btn-subtle" onclick="setScenario('normal')">解除受限模式</button>
    </div>`
  };
  return NOTICES[scenario] || '';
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
    'artifacts': window.renderArtifactsView,
    'git': window.renderGitView,
    'raw-records': window.renderRawRecordsView,
    'team': window.renderTeamView,
    'settings': window.renderSettingsView
  };
  return map[page] || window.renderProjectSelectView || defaultViewRenderer;
}

/** 若处于折线图模式，横向平滑滚入正在进行的或选中的工序节点。 */
function scrollLineGraphIntoView() {
  const container = document.getElementById('linegraph-scroll-container');
  if (!container) return;
  const targetDot = container.querySelector('.line-node-dot.selected')
    || container.querySelector('.line-node-dot[data-status="in_progress"]');
  if (!targetDot) return;
  const maxScroll = container.scrollWidth - container.clientWidth;
  if (maxScroll <= 0) { container.scrollLeft = 0; return; }
  const width = container.clientWidth;
  const targetLeft = targetDot.offsetLeft;
  if (targetLeft + 95 <= width - 20) { container.scrollLeft = 0; return; }
  const desired = Math.max(0, targetLeft - Math.round(width * 0.72));
  container.scrollLeft = Math.min(maxScroll, desired);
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

/** 渲染整页骨架 HTML 并分发至对应子模块视图渲染器。 */
function renderCurrentView() {
  const container = document.getElementById('viewport-container');
  if (!container) return;
  const focusState = captureFocusState();

  if (AppState.scenario === 'loading') {
    container.innerHTML = `<div style="text-align:center; padding:80px 20px;">
      <div style="width:22px; height:22px; margin:0 auto; border:3px solid var(--border-light); border-top-color:var(--text-muted); border-radius:50%; animation:spin 1s linear infinite;"></div>
      <h2 style="font-size:16px; margin-top:12px; color:var(--text-main);">正在同步本地状态与采集数据...</h2>
      <p style="color:var(--text-muted); font-size:12px; margin-top:6px;">读取本地 .c01 规范与端口探针心跳中，请稍候</p>
      <button class="btn-secondary" style="margin-top:16px;" onclick="setScenario('normal')">完成加载 (切回正常)</button>
    </div>`;
    return;
  }

  const noticeHtml = getScenarioNoticeHtml(AppState.scenario);
  const renderer = getViewRenderer(AppState.currentPage);
  container.innerHTML = noticeHtml + renderer();
  bindViewEvents();
  restoreFocusState(focusState);
  updateTopBar();
  scrollSelectedNodeIntoView();
}
