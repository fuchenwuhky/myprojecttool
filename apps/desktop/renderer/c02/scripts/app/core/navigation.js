/**
 * C02 导航与总渲染：页面切换、来源现场恢复、顶栏同步、整页写回和弹窗。
 */

/** 写回单个元素的滚动位置；值缺失或元素不存在时跳过。 */
function setScrollTopOfId(elementId, value) {
  const element = document.getElementById(elementId);
  if (element && value !== undefined) element.scrollTop = value;
}

/** 写回选择器命中元素的滚动位置；值缺失或元素不存在时跳过。 */
function setScrollTopOfSelector(selector, value) {
  const element = document.querySelector(selector);
  if (element && value !== undefined) element.scrollTop = value;
}

/** 把来源现场快照写回外层与各个内层滚动容器。 */
function applyScrollSnapshot(previous) {
  setScrollTopOfId('viewport-container', previous.scrollPosition);
  setScrollTopOfId('tree-list-scroll-container', previous.treeListScrollPosition);
  setScrollTopOfSelector('.nodetree-drawer-pane, .tree-detail-drawer', previous.drawerScrollPosition);
  setScrollTopOfSelector('.plans-reader-pane', previous.plansReaderScrollPosition);
  setScrollTopOfSelector('.plans-list-pane', previous.planListScrollPosition);
}

/** 恢复来源页现场：立即写一次，再等布局稳定后补两次。 */
function restoreSourceScroll(previous) {
  applyScrollSnapshot(previous);
  setTimeout(/** 布局后补写滚动位置。 */ () => applyScrollSnapshot(previous), 20);
  setTimeout(/** 字体与图片就绪后再次补写。 */ () => applyScrollSnapshot(previous), 60);
}

/** 外层视口回到顶部；非返回导航时使用。 */
function resetViewportScroll() {
  setScrollTopOfId('viewport-container', 0);
}

/** 应用导航选项：节点、计划、成品选择与树列表选中项。 */
function applyNavigationOptions(pageId, options) {
  if (options.nodeId) AppState.currentNodeId = options.nodeId;
  if (pageId === 'nodetree' && !options.restorePrevious) {
    AppState.nodeTreeSelectedId = options.nodeId || null;
  }
  if (options.planId) AppState.selectedPlanId = options.planId;
  if (options.artifactId) AppState.selectedArtifactId = options.artifactId;
}

/** 页面导航主函数：记录来源现场，更新状态与导航栏后整页重绘。 */
function navigateTo(pageId, options = {}) {
  if (pageId === 'node-detail') captureSourceState();
  applyNavigationOptions(pageId, options);
  AppState.currentPage = pageId;
  updateSidebarSelection();
  updateTopBar();
  renderCurrentView();
  if (options.restorePrevious && AppState.previousState) {
    restoreSourceScroll(AppState.previousState);
  } else {
    resetViewportScroll();
  }
}

/** 返回来源页并恢复其滚动与筛选现场。 */
function returnToPreviousPage() {
  const targetPage = AppState.previousPage || 'nodetree';
  navigateTo(targetPage, { restorePrevious: true });
}

/** 切换当前项目并清空项目级现场；只接受存储中已有的真实项目。 */
function switchProject(projectId) {
  const project = C02_PROJECTS[projectId];
  if (!project) return;
  AppState.currentProjectId = projectId;
  resetProjectState(project);
  updateSidebarProjectCard();
  updateTopBar();
  renderCurrentView();
}

/** 更新侧栏导航高亮，保证只有当前页处于 active。 */
function updateSidebarSelection() {
  document.querySelectorAll('.nav-item').forEach(/** 按页面标识切换高亮。 */ (element) => {
    const page = element.getAttribute('data-page');
    element.classList.toggle('active', page === AppState.currentPage);
  });
}

/** 生成面包屑首段：项目名与当前周期。 */
function breadcrumbHead(project) {
  return `<span class="breadcrumb-item" onclick="switchProjectPrompt()">${escapeHtml(project.shortName)}</span>
    <span class="breadcrumb-separator">/</span>
    <span class="breadcrumb-item" onclick="navigateTo('workbench')">${escapeHtml(project.currentCycle)}</span>
    <span class="breadcrumb-separator">/</span>`;
}

/** 生成面包屑尾段：节点详情显示来源页，其余显示当前页名称。 */
function breadcrumbTail() {
  if (AppState.currentPage !== 'node-detail') {
    const label = PAGE_TITLES[AppState.currentPage] || AppState.currentPage;
    return `<span class="breadcrumb-current">${escapeHtml(label)}</span>`;
  }
  const previousLabel = PAGE_TITLES[AppState.previousPage] || '来源页';
  return `<span class="breadcrumb-item" onclick="returnToPreviousPage()">${escapeHtml(previousLabel)}</span>
    <span class="breadcrumb-separator">/</span>
    <span class="breadcrumb-current">节点详情 (${escapeHtml(AppState.currentNodeId || '未指定')})</span>`;
}

/** 写回顶部面包屑。 */
function updateBreadcrumb() {
  const element = document.getElementById('app-breadcrumb');
  if (!element) return;
  element.innerHTML = breadcrumbHead(getProject()) + breadcrumbTail();
}

/** 写回侧栏待核对角标，与页面记录状态保持同一数据来源。 */
function updatePendingBadge() {
  const element = document.getElementById('sidebar-pending-count');
  if (!element) return;
  const pending = getProject().rawRecords.filter(/** 只统计待核对记录。 */ (record) => record.status === 'pending');
  element.textContent = pending.length;
  element.style.display = pending.length > 0 ? 'inline-block' : 'none';
}

/** 写回顶部采集连接状态；离线时如实显示未连接。 */
/** 顶栏状态：只陈述本地服务是否可达；服务不提供采集器心跳，不推断采集健康。 */
function updateCollectorPill() {
  const element = document.getElementById('collector-status-pill');
  if (!element) return;
  const data = window.__c02Data || {};
  const connected = AppState.scenario !== 'offline' && data.live === true;
  element.className = connected ? 'badge badge-status-success' : 'badge badge-status-error';
  element.textContent = connected ? '● 本地服务已连接' : '● 未连接本地服务';
}

/** 同步顶部面包屑、待核对角标与连接状态。 */
function updateTopBar() {
  updateBreadcrumb();
  updatePendingBadge();
  updateCollectorPill();
}

/** 写回侧栏项目名称与周期；没有项目时如实显示未选择。 */
function updateSidebarProjectCard() {
  const project = getProject();
  const nameElement = document.getElementById('sidebar-project-name');
  const cycleElement = document.getElementById('sidebar-project-cycle');
  if (nameElement) nameElement.textContent = project.name || '未选择项目';
  if (cycleElement) cycleElement.textContent = project.currentCycle || '未登记周期';
}

/** 捕获当前聚焦输入框与光标位置，供整页写回后恢复。 */
function captureFocusState() {
  const active = document.activeElement;
  if (!active || !active.id || !['INPUT', 'TEXTAREA'].includes(active.tagName)) return null;
  try {
    return { id: active.id, start: active.selectionStart, end: active.selectionEnd };
  } catch {
    return { id: active.id, start: null, end: null };
  }
}

/** 恢复整页写回前的焦点与光标；元素缺失时跳过。 */
function restoreFocusState(state) {
  if (!state) return;
  const element = document.getElementById(state.id);
  if (!element) return;
  element.focus();
  if (typeof state.start === 'number' && typeof state.end === 'number') {
    try {
      element.setSelectionRange(state.start, state.end);
    } catch { /* 不支持选区恢复的输入类型直接跳过 */ }
  }
}

/** 按当前页名选择渲染函数；未知页名回落到项目选择。 */
function renderPageContent() {
  const renderers = {
    'project-select': renderProjectSelectView,
    workbench: renderWorkbenchView,
    nodetree: renderNodeTreeView,
    'node-detail': renderNodeDetailView,
    plans: renderPlansView,
    artifacts: renderArtifactsView,
    git: renderGitView,
    'raw-records': renderRawRecordsView,
    team: renderTeamView,
    settings: renderSettingsView
  };
  const render = renderers[AppState.currentPage] || renderProjectSelectView;
  return render();
}

/** 离线提示条：说明未连接本地服务，并提供重新连接入口。 */
/** 服务不可达时在页面顶部给出重连入口；连上后由重新读取清掉。 */
function renderConnectionNotice() {
  if (AppState.scenario !== 'offline') return '';
  return `<div class="system-notice-bar notice-error">
    <div><strong>未连接本地服务</strong>：当前无法读取项目、记录与证据，页面只显示空数据，不代表数据不存在。</div>
    <button class="btn-subtle" onclick="c02ReloadProjectData()">重新连接</button>
  </div>`;
}

/** 节点树页在重绘后把当前选中项滚入可视区。 */
function scrollSelectedNodeIntoView() {
  if (AppState.currentPage !== 'nodetree') return;
  setTimeout(/** 等节点列表写回后再滚动。 */ () => {
    const selected = document.querySelector('.tree-node-item.selected');
    if (selected) selected.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 50);
}

/** 统一写回 DOM 的总渲染入口：保留焦点，写回提示条与页面内容。 */
function renderCurrentView() {
  const container = document.getElementById('viewport-container');
  if (!container) return;
  const focus = captureFocusState();
  container.innerHTML = renderConnectionNotice() + renderPageContent();
  bindViewEvents();
  restoreFocusState(focus);
  updateTopBar();
  scrollSelectedNodeIntoView();
}

/** 绑定侧栏导航点击；每项只按自身 data-page 导航。 */
function bindViewEvents() {
  document.querySelectorAll('.nav-item').forEach(/** 绑定当前导航项。 */ (element) => {
    element.onclick = /** 导航到该项页面。 */ function navigateFromSidebar() {
      const page = this.getAttribute('data-page');
      if (page) navigateTo(page);
    };
  });
}

/** 打开统一弹窗；确认回调返回 false 时保持打开。 */
function showModal({ title, content, confirmText = '确定', cancelText = '取消', onConfirm }) {
  const container = document.getElementById('modal-container');
  if (!container) return;
  container.innerHTML = `
    <div class="modal-backdrop" onclick="closeModal(event)">
      <div class="modal-dialog" onclick="event.stopPropagation()">
        <div class="modal-header">
          <span>${escapeHtml(title)}</span>
          <button class="btn-subtle" onclick="closeModal()">✕</button>
        </div>
        <div class="modal-body">${content}</div>
        <div class="modal-footer">
          <button class="btn-secondary" onclick="closeModal()">${escapeHtml(cancelText)}</button>
          <button class="btn-primary" id="modal-confirm-btn">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    </div>`;
  document.getElementById('modal-confirm-btn').onclick = /** 执行确认回调后关闭。 */ function confirm() {
    if (onConfirm && onConfirm() === false) return;
    closeModal();
  };
}

/** 关闭弹窗并清空挂载点。 */
function closeModal() {
  const container = document.getElementById('modal-container');
  if (container) container.innerHTML = '';
}

/** 侧栏项目卡入口：进入项目选择页。 */
function switchProjectPrompt() {
  navigateTo('project-select');
}

/** 复制文本到剪贴板；不可用时退化为提示原文。 */
function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(/** 复制成功后提示。 */ () => {
    alert('已复制 SHA-256 到剪贴板：\n' + text);
  }).catch(/** 复制失败时直接展示原文。 */ () => {
    alert('SHA-256：\n' + text);
  });
}

/** 转义写入 HTML 的文本，避免标签与属性注入。 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
