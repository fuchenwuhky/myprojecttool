/**
 * C02 前端页面草案 - 主逻辑与交互控制器 (App Controller)
 * 纯原生 JS 实现，零外部依赖，支持本地双击 index.html 直接完整体验。
 * 遵循 STA-20261021-002 修正要求与 CHK-20261021-001 v0.2 标准。
 */

// 全局应用状态
const AppState = {
  currentProjectId: 'proj-alpha',
  currentPage: 'project-select', // A01: 启动默认首屏为项目选择 (P01)
  previousPage: 'project-select',// A04: 准确记录来源页
  previousState: {},            // A04: 保存来源页的筛选、滚动与展开现场
  currentNodeId: 'C02-UI-001',   // 当前焦点节点
  scenario: 'normal',           // normal | loading | empty | offline | invalid_dir | identity_mismatch | stale | no_permission
  // 页面局部交互状态
  nodeTreeFilter: {
    role: 'all',
    status: 'all',
    search: '',
    time: 'all',                 // A05: 补充时间筛选
    viewMode: 'linegraph',       // linegraph | list (A05: 支持折线图与 4 级树切换)
    expandedProjects: { 'proj-alpha': true, 'proj-beta': true, 'proj-chinese-space': true },
    expandedCycles: { 'cycle-c02': true, 'cycle-q4': true, 'cycle-c01': true },
    expandedStages: { 'stage-s01': true, 'stage-s02': true, 'stage-q4-s1': true, 'stage-c01-s1': true }
  },
  rawRecordsTab: 'all',          // all | pending
  rawRecordsSearch: '',
  selectedPlanId: 'PLN-20261021-001',
  selectedArtifactId: 'ART-001',
  artifactFilter: { stage: 'all', type: 'all', node: 'all' }, // A08: 补齐所属节点筛选
  gitBranch: 'c02-design-draft',
  gitLoadMoreCount: 0,
  hideFloating: false
};

// 页面中文名称映射 (用于动态生成面包屑与返回文案)
const PAGE_TITLES = {
  'project-select': '项目选择',
  'workbench': '工作台看板',
  'nodetree': '工序节点树',
  'node-detail': '节点详情',
  'plans': '工作计划书',
  'artifacts': '成品与证据',
  'git': 'Git 记录',
  'raw-records': '原始事实记录',
  'team': '成员与分工',
  'settings': '系统设置'
};

// 获取当前活动项目数据
function getProject() {
  return MOCK_PROJECTS[AppState.currentProjectId] || MOCK_PROJECTS['proj-alpha'];
}

// 页面导航主函数
function navigateTo(pageId, options = {}) {
  // 如果前往 node-detail，记录来源页现场 (N1: 纳入内层滚动容器 #tree-list-scroll-container 与相关面板)
  if (pageId === 'node-detail' && AppState.currentPage !== 'node-detail') {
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

  if (options.nodeId) {
    AppState.currentNodeId = options.nodeId;
  }
  if (options.planId) {
    AppState.selectedPlanId = options.planId;
  }
  if (options.artifactId) {
    AppState.selectedArtifactId = options.artifactId;
  }

  AppState.currentPage = pageId;
  updateSidebarSelection();
  updateTopBar();
  renderCurrentView();

  // 恢复现场滚动 (N1: 完整恢复外层视口与内层树列表、抽屉及计划书滚动位置)
  const viewport = document.getElementById('viewport-container');
  if (options.restorePrevious && AppState.previousState) {
    const prev = AppState.previousState;
    const applyScroll = () => {
      if (viewport && prev.scrollPosition !== undefined) {
        viewport.scrollTop = prev.scrollPosition;
      }
      const treeList = document.getElementById('tree-list-scroll-container');
      if (treeList && prev.treeListScrollPosition !== undefined) {
        treeList.scrollTop = prev.treeListScrollPosition;
      }
      const drawer = document.querySelector('.nodetree-drawer-pane') || document.querySelector('.tree-detail-drawer');
      if (drawer && prev.drawerScrollPosition !== undefined) {
        drawer.scrollTop = prev.drawerScrollPosition;
      }
      const plansReader = document.querySelector('.plans-reader-pane');
      if (plansReader && prev.plansReaderScrollPosition !== undefined) {
        plansReader.scrollTop = prev.plansReaderScrollPosition;
      }
      const planList = document.querySelector('.plans-list-pane');
      if (planList && prev.planListScrollPosition !== undefined) {
        planList.scrollTop = prev.planListScrollPosition;
      }
    };
    applyScroll();
    setTimeout(applyScroll, 20);
    setTimeout(applyScroll, 60);
  } else if (viewport) {
    viewport.scrollTop = 0;
  }
}

// A04: 返回来源页并保留现场
function returnToPreviousPage() {
  const targetPage = AppState.previousPage || 'nodetree';
  navigateTo(targetPage, { restorePrevious: true });
}

// A03: 切换当前项目 (彻底清空项目级局部状态，实现真正零残留)
function switchProject(projectId) {
  if (projectId === 'proj-broken') {
    showModal({
      title: '【演示】项目读取失败',
      content: `<div class="notice-error" style="padding:12px;border-radius:6px;">
        <strong>错误：找不到项目工作目录</strong>
        <p style="margin-top:6px;">路径 <code>E:/non-existent-drive/project</code> 不存在或当前无读取权限。</p>
        <p style="margin-top:4px;color:var(--text-muted);font-size:12px;">此错误不会影响已登记的其他项目，系统已保持当前项目不变。</p>
      </div>`,
      confirmText: '我知道了'
    });
    return;
  }

  AppState.currentProjectId = projectId;
  const proj = getProject();

  // A03: 彻底重置项目局部状态与筛选，绝不将旧项目筛选带入新项目
  AppState.currentNodeId = proj.nodes.length > 0 ? proj.nodes[0].id : null;
  AppState.selectedPlanId = proj.plans.length > 0 ? proj.plans[0].id : null;
  AppState.selectedArtifactId = proj.artifacts.length > 0 ? proj.artifacts[0].id : null;
  AppState.nodeTreeFilter = {
    role: 'all',
    status: 'all',
    search: '',
    time: 'all',
    viewMode: 'linegraph',
    expandedProjects: { 'proj-alpha': true, 'proj-beta': true, 'proj-chinese-space': true },
    expandedCycles: { 'cycle-c02': true, 'cycle-q4': true, 'cycle-c01': true },
    expandedStages: { 'stage-s01': true, 'stage-s02': true, 'stage-q4-s1': true, 'stage-c01-s1': true }
  };
  AppState.rawRecordsTab = 'all';
  AppState.rawRecordsSearch = '';
  AppState.gitBranch = proj.defaultBranch || 'main';
  AppState.gitLoadMoreCount = 0;
  AppState.artifactFilter = { stage: 'all', type: 'all', node: 'all' };
  AppState.previousState = {};

  updateSidebarProjectCard();
  updateTopBar();
  renderCurrentView();
}

// A01: 准确更新侧栏高亮 (彻底消除侧栏高亮错误)
function updateSidebarSelection() {
  document.querySelectorAll('.nav-item').forEach(el => {
    const page = el.getAttribute('data-page');
    if (page === AppState.currentPage) {
      el.classList.add('active');
    } else {
      el.classList.remove('active');
    }
  });
}

// 更新顶部面包屑与状态指示
function updateTopBar() {
  const proj = getProject();
  const breadcrumbEl = document.getElementById('app-breadcrumb');
  if (!breadcrumbEl) return;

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

  breadcrumbEl.innerHTML = html;

  // A10: 更新侧边栏待核对数量角标 (与页面待核对条数绝对同步)
  const pendingCountEl = document.getElementById('sidebar-pending-count');
  if (pendingCountEl) {
    const pendingCount = proj.rawRecords.filter(r => r.status === 'pending').length;
    pendingCountEl.textContent = pendingCount;
    pendingCountEl.style.display = pendingCount > 0 ? 'inline-block' : 'none';
  }

  // B01: 更新顶部采集服务与权限状态标签 (与场景通知绝对保持一致)
  const collectorPillEl = document.getElementById('collector-status-pill');
  if (collectorPillEl) {
    if (AppState.scenario === 'offline') {
      collectorPillEl.className = 'badge badge-status-error';
      collectorPillEl.textContent = '● 采集服务: 未连接/离线';
    } else if (AppState.scenario === 'no_permission') {
      collectorPillEl.className = 'badge badge-status-error';
      collectorPillEl.textContent = '访问权限: 只读受限';
    } else {
      collectorPillEl.className = 'badge badge-status-success';
      collectorPillEl.textContent = '● 采集服务: 运行中 (41062)';
    }
  }
}

// 更新侧边栏项目展示
function updateSidebarProjectCard() {
  const proj = getProject();
  const nameEl = document.getElementById('sidebar-project-name');
  const cycleEl = document.getElementById('sidebar-project-cycle');
  if (nameEl) nameEl.textContent = proj.name;
  if (cycleEl) cycleEl.textContent = proj.currentCycle;
}

// 统一写回 DOM 的总渲染入口
function renderCurrentView() {
  const container = document.getElementById('viewport-container');
  if (!container) return;

  // A02 焦点与光标保护机制：在任何全容器重绘前捕获当前聚焦输入框与光标位置
  const activeEl = document.activeElement;
  let restoreFocusId = null;
  let selStart = null;
  let selEnd = null;
  if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA') && activeEl.id) {
    restoreFocusId = activeEl.id;
    try {
      selStart = activeEl.selectionStart;
      selEnd = activeEl.selectionEnd;
    } catch (_) {}
  }

  // B01: 加载中状态
  if (AppState.scenario === 'loading') {
    container.innerHTML = `
      <div style="text-align:center; padding:80px 20px;">
        <div style="width:22px; height:22px; margin:0 auto; border:3px solid var(--border-light); border-top-color:var(--text-muted); border-radius:50%; animation:spin 1s linear infinite;"></div>
        <h2 style="font-size:16px; margin-top:12px; color:var(--text-main);">正在同步本地状态与采集数据...</h2>
        <p style="color:var(--text-muted); font-size:12px; margin-top:6px;">读取本地 .c01 规范与端口探针心跳中，请稍候</p>
        <button class="btn-secondary" style="margin-top:16px;" onclick="setScenario('normal')">完成加载 (切回正常)</button>
      </div>
    `;
    return;
  }

  // 场景通知条渲染 (B01: 补充无权限态与离线一致性)
  let noticeHtml = '';
  if (AppState.scenario === 'offline') {
    noticeHtml = `<div class="system-notice-bar notice-error">
      <div><strong>采集通路已断开</strong>：服务端 (端口 41062) 连接中断，当前为离线缓存状态，数据库未实时同步。</div>
      <button class="btn-subtle" onclick="setScenario('normal')">恢复正常</button>
    </div>`;
  } else if (AppState.scenario === 'invalid_dir') {
    noticeHtml = `<div class="system-notice-bar notice-warning">
      <div><strong>目录规范校验不合规</strong>：检测到 1 项孤立交付物脱离节点规范存在，已列入待核对，请前往设置或原始记录处理。</div>
      <button class="btn-warning" onclick="navigateTo('settings')">查看详情</button>
    </div>`;
  } else if (AppState.scenario === 'identity_mismatch') {
    noticeHtml = `<div class="system-notice-bar notice-warning">
      <div><strong>成员身份不一致警示</strong>：外部分析助手 (Demo) 未开工上报即产生观测记录，系统已拦截并等待人工归属核认。</div>
      <button class="btn-warning" onclick="navigateTo('team')">核验成员</button>
    </div>`;
  } else if (AppState.scenario === 'stale') {
    noticeHtml = `<div class="system-notice-bar notice-info">
      <div><strong>状态可能过时提示</strong>：距离上次采集同步已超过 30 分钟，当前可能存在尚未入库的外部操作。</div>
      <button class="btn-subtle" onclick="setScenario('normal')">刷新同步</button>
    </div>`;
  } else if (AppState.scenario === 'no_permission') {
    noticeHtml = `<div class="system-notice-bar notice-error">
      <div><strong>权限受限 / 只读保护状态</strong>：当前账户未获得该工程目录的写操作凭据或任职授权，已自动进入只读保护模式，无法新建任职或登记新工序。</div>
      <button class="btn-subtle" onclick="setScenario('normal')">解除受限模式</button>
    </div>`;
  }

  let contentHtml = '';
  switch (AppState.currentPage) {
    case 'project-select':
      contentHtml = renderProjectSelectView();
      break;
    case 'workbench':
      contentHtml = renderWorkbenchView();
      break;
    case 'nodetree':
      contentHtml = renderNodeTreeView();
      break;
    case 'node-detail':
      contentHtml = renderNodeDetailView();
      break;
    case 'plans':
      contentHtml = renderPlansView();
      break;
    case 'artifacts':
      contentHtml = renderArtifactsView();
      break;
    case 'git':
      contentHtml = renderGitView();
      break;
    case 'raw-records':
      contentHtml = renderRawRecordsView();
      break;
    case 'team':
      contentHtml = renderTeamView();
      break;
    case 'settings':
      contentHtml = renderSettingsView();
      break;
    default:
      contentHtml = renderProjectSelectView();
  }

  container.innerHTML = noticeHtml + contentHtml;
  bindViewEvents();

  // A02 焦点与光标保护：恢复由于整页写回可能丢失的焦点与输入光标位置
  if (restoreFocusId) {
    const elToRestore = document.getElementById(restoreFocusId);
    if (elToRestore) {
      elToRestore.focus();
      if (typeof selStart === 'number' && typeof selEnd === 'number') {
        try {
          elToRestore.setSelectionRange(selStart, selEnd);
        } catch (_) {}
      }
    }
  }

  // A10 同步更新顶部状态指示与侧栏角标
  updateTopBar();

  // 若在节点树且有当前节点，确保平滑滚入可视区
  if (AppState.currentPage === 'nodetree') {
    setTimeout(() => {
      const activeEl = document.querySelector('.tree-node-item.selected');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 50);
  }
}


/* ========================================================
   P01: 项目选择视图 (Project Selection)
   ======================================================== */
function renderProjectSelectView() {
  const currentProj = getProject();
  const projKeys = Object.keys(MOCK_PROJECTS);

  // B01: P01 补充空态处理
  if (AppState.scenario === 'empty') {
    return `
      <div class="view-project-select">
        <div class="page-title-row">
          <div>
            <h1 class="page-title">项目选择</h1>
            <p class="page-desc">单人、本机、隔离的工程进度空间。选择一个已登记的项目或打开新文件夹。</p>
          </div>
          <button class="btn-primary" onclick="showRegisterProjectModal()">+ 登记新项目</button>
        </div>
        <div class="empty-state-card">
          <h2>暂无登记项目</h2>
          <p>当前未配置任何已登记工程目录，请点击上方“登记新项目”或通过下方模拟器打开本地文件夹。</p>
          <div style="display:flex; justify-content:center; gap:10px;">
            <button class="btn-primary" onclick="simulateOpenFolder()">打开本地文件夹 (【演示】)</button>
            <button class="btn-subtle" onclick="setScenario('normal')">恢复演示示例</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <div class="view-project-select">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">项目选择</h1>
          <p class="page-desc">单人、本机、隔离的工程进度空间。选择一个已登记的项目或打开新文件夹。</p>
        </div>
        <button class="btn-primary" onclick="showRegisterProjectModal()">+ 登记新项目</button>
      </div>

      <div class="project-cards-grid">
        ${projKeys.map(k => {
          const p = MOCK_PROJECTS[k];
          const isCurrent = p.id === AppState.currentProjectId;
          return `
            <div class="project-select-card ${isCurrent ? 'active-project' : ''}" onclick="switchProject('${p.id}'); navigateTo('workbench');">
              <div class="project-card-top">
                <div>
                  <div class="badge ${p.status === 'active' ? 'badge-status-success' : 'badge-status-past'}">
                    ● ${p.status === 'active' ? '活跃项目' : '空闲中'}
                  </div>
                  <h2 class="project-card-title" style="margin-top:6px;">${escapeHtml(p.name)}</h2>
                  <div class="project-card-path">${escapeHtml(p.rootPath)}</div>
                </div>
              </div>
              <div class="project-card-footer">
                <span>${escapeHtml(p.currentCycle)}</span>
                <span>${escapeHtml(p.lastOpened)}</span>
              </div>
            </div>
          `;
        }).join('')}

        <!-- 不可读目录错误态示例 -->
        <div class="project-select-card project-card-error" onclick="switchProject('proj-broken')">
          <div class="project-card-top">
            <div>
              <div class="badge badge-status-error">✕ 目录不可读</div>
              <h2 class="project-card-title" style="margin-top:6px;">broken-path-project</h2>
              <div class="project-card-path">E:/non-existent-drive/project</div>
            </div>
          </div>
          <div class="project-card-footer">
            <span style="color:var(--status-error);">找不到磁盘或无权限</span>
            <span>点击查看提示</span>
          </div>
        </div>
      </div>

      <div class="project-quick-actions">
        <div class="action-box" onclick="simulateOpenFolder()">
          <div style="font-weight:600; color:var(--text-main);">打开本地文件夹 (【演示】选择器模拟)</div>
          <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">模拟调用目录选择器识别规范并载入</div>
        </div>
        <div class="action-box" onclick="showRegisterProjectModal()">
          <div style="font-weight:600; color:var(--text-main);">手动填写项目登记单</div>
          <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">填写名称、根目录、周期结构与仓库</div>
        </div>
      </div>
    </div>
  `;
}


/* ========================================================
   P02: 工作台 (Workbench) 渲染
   ======================================================== */
function renderWorkbenchView() {
  const proj = getProject();

  // 空态渲染
  if (AppState.scenario === 'empty' || proj.nodes.length === 0) {
    return `
      <div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
        <h2 style="font-size:18px; color:var(--text-main);">尚未登记工序节点</h2>
        <p style="color:var(--text-muted); max-width:440px; margin:8px auto 20px auto; font-size:13px;">
          当前项目还没有创建工序节点。您可以按照目录规范在 <code>.c01/nodes.json</code> 放置初始规划，或通过工作计划书自动生成。
        </p>
        <button class="btn-primary" onclick="setScenario('normal')">恢复示例节点</button>
      </div>
    `;
  }

  // 角色分类
  const plannerNodes = proj.nodes.filter(n => n.role === 'planner');
  const backendNodes = proj.nodes.filter(n => n.role === 'backend');
  const frontendNodes = proj.nodes.filter(n => n.role === 'frontend');

  const currentNode = proj.nodes.find(n => n.isCurrent) || proj.nodes[0];
  const pendingRecords = proj.rawRecords.filter(r => r.status === 'pending');

  // B01: 离线时顶栏状态必须与横幅一致
  const isOffline = AppState.scenario === 'offline';
  const collectorText = isOffline ?
    '未连接/离线' :
    (proj.collectorStatus.connected ? `已连接 · ${proj.collectorStatus.pluginVersion}` : '未连接/离线');
  const collectorDotClass = (isOffline || !proj.collectorStatus.connected) ? 'dot-orange' : 'dot-green';

  return `
    <div style="display:flex; flex-direction:column; gap:16px;">
      <!-- 顶部项目条 -->
      <div class="workbench-header-strip">
        <div class="strip-meta-list">
          <div class="strip-item">
            <span class="strip-label">当前项目:</span>
            <strong>${escapeHtml(proj.name)}</strong>
          </div>
          <div class="strip-item">
            <span class="strip-label">当前阶段:</span>
            <span>${escapeHtml(proj.currentStage)}</span>
          </div>
          <div class="strip-item">
            <span class="strip-label">采集通路:</span>
            <span class="collector-indicator">
              <span class="${collectorDotClass}"></span>
              ${escapeHtml(collectorText)}
            </span>
          </div>
          <div class="strip-item">
            <span class="strip-label">最后更新:</span>
            <span>${escapeHtml(String(proj.collectorStatus.lastHeartbeat).slice(0, 16))}</span>
          </div>
        </div>
        <button class="btn-secondary" onclick="switchProjectPrompt()">切换项目</button>
      </div>

      <!-- 角色泳道看板 -->
      <div class="kanban-board-wrapper">
        <div class="kanban-board-header">
          <div>
            <h2 style="font-size:14px; font-weight:600; color:var(--text-main);">角色看板</h2>
            <p style="font-size:12px; color:var(--text-muted);">
              颜色区分角色，明暗与符号区分时态。点击卡片直达节点树。
            </p>
          </div>
          <div class="kanban-legend">
            <span class="legend-item"><span class="legend-dot" style="background:var(--role-planner);"></span>计划方</span>
            <span class="legend-item"><span class="legend-dot" style="background:var(--role-backend);"></span>后端</span>
            <span class="legend-item"><span class="legend-dot" style="background:var(--role-frontend);"></span>前端</span>
            <span class="legend-sep"></span>
            <span class="legend-item">✓ 过去</span>
            <span class="legend-item">▶ 现在</span>
            <span class="legend-item">○ 未来</span>
          </div>
        </div>

        <div class="kanban-lanes">
          <!-- 泳道 1: 计划方 -->
          <div class="kanban-lane">
            <div class="lane-header">
              <div class="lane-title">
                <span class="badge badge-role-planner">计划方 (Codex)</span>
              </div>
              <span style="font-size:11px; color:var(--text-muted);">${plannerNodes.length} 个节点</span>
            </div>
            <div class="lane-node-list">
              ${plannerNodes.map(n => renderKanbanNodeCard(n)).join('')}
            </div>
          </div>

          <!-- 泳道 2: 后端施工 -->
          <div class="kanban-lane">
            <div class="lane-header">
              <div class="lane-title">
                <span class="badge badge-role-backend">后端施工 (dsh)</span>
              </div>
              <span style="font-size:11px; color:var(--text-muted);">${backendNodes.length} 个节点</span>
            </div>
            <div class="lane-node-list">
              ${backendNodes.map(n => renderKanbanNodeCard(n)).join('')}
            </div>
          </div>

          <!-- 泳道 3: 前端施工 -->
          <div class="kanban-lane">
            <div class="lane-header">
              <div class="lane-title">
                <span class="badge badge-role-frontend">前端施工 (反重力)</span>
              </div>
              <span style="font-size:11px; color:var(--text-muted);">${frontendNodes.length} 个节点</span>
            </div>
            <div class="lane-node-list">
              ${frontendNodes.map(n => renderKanbanNodeCard(n)).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- 下方三块布局: 当前节点摘要 / 等你确认 / 异常提醒 -->
      <div class="workbench-bottom-grid">
        <!-- 块 1: 当前节点摘要 -->
        <div class="summary-card-block">
          <div class="block-title">
            <span>当前节点快照</span>
            <span class="badge badge-status-present">▶ 进行中</span>
          </div>
          ${currentNode ? `
            <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">
              [${escapeHtml(currentNode.id)}] ${escapeHtml(currentNode.title)}
            </div>
            <div class="summary-field-list">
              <div class="summary-field-row">
                <span class="field-name">责任人:</span>
                <span class="field-value">${escapeHtml(currentNode.assignee)} (${escapeHtml(currentNode.model)})</span>
              </div>
              <div class="summary-field-row">
                <span class="field-name">任职登记:</span>
                <span class="field-value">${escapeHtml(currentNode.appointmentId)} (上报合规)</span>
              </div>
              <div class="summary-field-row">
                <span class="field-name">收到输入:</span>
                <span class="field-value">${escapeHtml(currentNode.summary.received)}</span>
              </div>
              <div class="summary-field-row">
                <span class="field-name">预期产出:</span>
                <span class="field-value">${escapeHtml(currentNode.summary.delivered)}</span>
              </div>
              <div class="summary-field-row">
                <span class="field-name">最近心跳:</span>
                <span class="field-value">1 分钟前上报</span>
              </div>
            </div>
            <div style="margin-top:auto; padding-top:10px; border-top:1px solid var(--border-light); display:flex; justify-content:flex-end;">
              <button class="btn-primary" onclick="navigateTo('node-detail', { nodeId: '${currentNode.id}' })">
                进入节点详情 →
              </button>
            </div>
          ` : '<p style="color:var(--text-muted);">暂无活动节点</p>'}
        </div>

        <!-- 块 2: 等你确认 (待核对) -->
        <div class="summary-card-block">
          <div class="block-title">
            <span>等你确认</span>
            <span class="badge badge-status-pending">${pendingRecords.length} 项待处理</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${pendingRecords.length > 0 ? pendingRecords.map(rec => `
              <div class="pending-action-item">
                <div class="pending-action-top">
                  <strong>${escapeHtml(rec.type)}</strong>
                  <span style="font-size:11px; color:var(--text-muted); white-space:nowrap;">${escapeHtml(String(rec.occurredAt).replace(' (北京时间)', ''))}</span>
                </div>
                <div style="color:var(--text-body); font-size:12px;">${escapeHtml(rec.content)}</div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px;">
                  <span style="font-size:11px; color:var(--status-pending);">建议归属: ${escapeHtml(rec.suggestedNode || '未识别')}</span>
                  <button class="btn-warning" style="padding:2px 8px; font-size:11px;" onclick="navigateTo('raw-records')">去核认</button>
                </div>
              </div>
            `).join('') : `
              <div style="text-align:center; padding:24px 10px; color:var(--text-muted); font-size:12px;">
                ✓ 暂无待核对项目，所有记录均已明确归属。
              </div>
            `}
          </div>
        </div>

        <!-- 块 3: 异常提醒与系统健康 -->
        <div class="summary-card-block">
          <div class="block-title">
            <span>异常与健康状态</span>
            <span class="badge ${isOffline ? 'badge-status-error' : 'badge-status-success'}">
              ${isOffline ? '⚠ 采集断开' : '● 系统平稳'}
            </span>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px; font-size:12px;">
            <div style="padding:8px 10px; background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:4px;">
              <strong>数据写入边界</strong>: 严格保持只读，Git、成品与原始记录无篡改入口。
            </div>
            <div style="padding:8px 10px; background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:4px;">
              <strong>任职红线遵循</strong>: 换人必须新建任职，严禁顶名或篡改历史。
            </div>
            <div style="padding:8px 10px; background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:4px;">
              <strong>无截图后端证据</strong>: 依照 DEC-20261021-002，后端记录纯文本化留证。
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// 辅助渲染看板卡片
function renderKanbanNodeCard(node) {
  const isPresent = node.timeBucket === 'present';
  const isPast = node.timeBucket === 'past';
  const isFuture = node.timeBucket === 'future';

  let bucketClass = 'bucket-future';
  let statusBadge = '<span class="badge badge-status-future">○ 未开始</span>';
  if (isPast) {
    bucketClass = 'bucket-past';
    statusBadge = '<span class="badge badge-status-past">✓ 已验收</span>';
  } else if (isPresent) {
    bucketClass = 'bucket-present';
    statusBadge = '<span class="badge badge-status-present">▶ 进行中</span>';
  }

  const focusClass = node.isCurrent ? 'current-focus' : '';

  return `
    <div class="node-card ${bucketClass} ${focusClass}" onclick="navigateTo('nodetree', { nodeId: '${node.id}' })">
      ${node.isCurrent ? '<span class="current-focus-badge">当前焦点</span>' : ''}
      <div class="node-card-header">
        <span class="node-card-id">${escapeHtml(node.id)}</span>
        ${statusBadge}
      </div>
      <div class="node-card-title">${escapeHtml(node.title)}</div>
      <div class="node-card-meta">
        <span>${escapeHtml(node.assignee)}</span>
        <span>${escapeHtml(node.timeline.actualEnd || node.timeline.planEnd)}</span>
      </div>
    </div>
  `;
}


/* ========================================================
   P03: 工序流程折线图 (Line Flow Graph) 与 4 级层级树 - A05 & 用户硬性要求
   ======================================================== */
function isNodeMatched(n) {
  if (AppState.nodeTreeFilter.role !== 'all' && n.role !== AppState.nodeTreeFilter.role) return false;
  if (AppState.nodeTreeFilter.status !== 'all' && n.status !== AppState.nodeTreeFilter.status) return false;
  if (AppState.nodeTreeFilter.time !== 'all') {
    const p = n.period || '';
    if (AppState.nodeTreeFilter.time === 'today') {
      if (!p.includes('10-21') && !p.includes('10-22')) return false;
    } else if (AppState.nodeTreeFilter.time === 'week') {
      if (!p.includes('2026-10')) return false;
    } else if (AppState.nodeTreeFilter.time === 'earlier') {
      if (p.includes('2026-10-21') || p.includes('2026-10-22')) return false;
    }
  }
  if (AppState.nodeTreeFilter.search) {
    const q = AppState.nodeTreeFilter.search.toLowerCase().trim();
    return n.title.toLowerCase().includes(q) || n.id.toLowerCase().includes(q) || (n.roleName && n.roleName.toLowerCase().includes(q)) || (n.assignee && n.assignee.toLowerCase().includes(q));
  }
  return true;
}

function renderNodeTreeView() {
  const proj = getProject();

  // 空态处理
  if (AppState.scenario === 'empty' || proj.nodes.length === 0) {
    return `
      <div class="empty-state-card">
        <h2>工序折线图暂无数据</h2>
        <p>未检测到工序节点配置</p>
        <button class="btn-primary" onclick="setScenario('normal')">恢复正常示例</button>
      </div>
    `;
  }

  const selectedNode = proj.nodes.find(n => n.id === AppState.currentNodeId) || proj.nodes[0];

  return `
    <div class="nodetree-layout">
      <!-- 左侧: 折线图 / 4 级树主区 -->
      <div class="nodetree-tree-pane" style="display:flex; flex-direction:column; gap:12px; overflow:hidden;">
        <!-- 工具栏 (独立存在，搜索与筛选绝不重建此栏，保障 A02 输入焦点与 IME 连续性) -->
        <div class="linegraph-toolbar" id="linegraph-toolbar-area">
          <div>
            <h1 class="page-title" style="margin:0; font-size:16px;">工序折线节点图</h1>
            <p class="page-desc" style="margin:2px 0 0 0;">角色分轨道、阶段按时序推进，折线展示工序流转与并行分支。</p>
          </div>
          <div class="tree-filter-bar">
            <input type="search" id="nodetree-search-input" placeholder="搜索节点编号/名称/角色..." value="${escapeHtml(AppState.nodeTreeFilter.search)}"
              oninput="handleNodeTreeSearch(this.value)" style="width:140px; font-size:12px; padding:4px 8px;">
            <select id="nodetree-role-filter" onchange="handleNodeTreeRoleFilter(this.value)" style="font-size:12px; padding:4px 8px;">
              <option value="all" ${AppState.nodeTreeFilter.role === 'all' ? 'selected' : ''}>全部角色</option>
              <option value="planner" ${AppState.nodeTreeFilter.role === 'planner' ? 'selected' : ''}>计划方</option>
              <option value="backend" ${AppState.nodeTreeFilter.role === 'backend' ? 'selected' : ''}>后端</option>
              <option value="frontend" ${AppState.nodeTreeFilter.role === 'frontend' ? 'selected' : ''}>前端</option>
            </select>
            <select id="nodetree-status-filter" onchange="handleNodeTreeStatusFilter(this.value)" style="font-size:12px; padding:4px 8px;">
              <option value="all" ${AppState.nodeTreeFilter.status === 'all' ? 'selected' : ''}>全部状态</option>
              <option value="completed" ${AppState.nodeTreeFilter.status === 'completed' ? 'selected' : ''}>已验收</option>
              <option value="in_progress" ${AppState.nodeTreeFilter.status === 'in_progress' ? 'selected' : ''}>进行中</option>
              <option value="pending" ${AppState.nodeTreeFilter.status === 'pending' ? 'selected' : ''}>未开始</option>
            </select>
            <!-- A05: 补充时间范围筛选 -->
            <select id="nodetree-time-filter" onchange="handleNodeTreeTimeFilter(this.value)" style="font-size:12px; padding:4px 8px;">
              <option value="all" ${AppState.nodeTreeFilter.time === 'all' ? 'selected' : ''}>全部时间</option>
              <option value="today" ${AppState.nodeTreeFilter.time === 'today' ? 'selected' : ''}>今天</option>
              <option value="week" ${AppState.nodeTreeFilter.time === 'week' ? 'selected' : ''}>本周</option>
              <option value="earlier" ${AppState.nodeTreeFilter.time === 'earlier' ? 'selected' : ''}>更早工序</option>
            </select>
            <div style="display:inline-flex; border:1px solid var(--border-subtle); border-radius:6px; overflow:hidden; margin-left:4px;">
              <button class="btn-subtle" style="padding:4px 12px; font-size:12px; border:none; ${AppState.nodeTreeFilter.viewMode !== 'list' ? 'background:var(--text-main); color:#FFFFFF;' : 'background:#FFFFFF;'}" onclick="setNodeTreeViewMode('linegraph')">
                折线图
              </button>
              <button class="btn-subtle" style="padding:4px 12px; font-size:12px; border:none; ${AppState.nodeTreeFilter.viewMode === 'list' ? 'background:var(--text-main); color:#FFFFFF;' : 'background:#FFFFFF;'}" onclick="setNodeTreeViewMode('list')">
                树列表
              </button>
            </div>
          </div>
        </div>

        <!-- 视图主体区域 (局部更新容器，避免工具栏与输入框失焦) -->
        <div id="nodetree-body-area" style="flex:1; display:flex; flex-direction:column; overflow:hidden;">
          ${renderNodeTreeBodyContent(proj, selectedNode)}
        </div>
      </div>

      <!-- 右侧: A02/A05: 节点摘要抽屉 (点击任何拐点或卡片即时刷新) -->
      <div class="nodetree-drawer-pane" id="nodetree-drawer-pane">
        ${renderNodeSummaryDrawer(selectedNode)}
      </div>
    </div>
  `;
}

// 渲染 P03 主体内容 (折线图或 4 级树)
function renderNodeTreeBodyContent(proj, selectedNode) {
  const stages = proj.stages || [
    { id: 'default-stage', name: '默认阶段', nodeIds: proj.nodes.map(n => n.id), period: '当前周期' }
  ];
  const cycles = proj.cycles || [
    { id: 'default-cycle', name: proj.currentCycle || '默认周期', period: '当前周期', statusLabel: '当前周期', stageIds: stages.map(s => s.id) }
  ];

  if (AppState.nodeTreeFilter.viewMode === 'list') {
    // A05: 完整四级层级树形列表：项目 -> 周期 -> 阶段 -> 节点
    const isProjExpanded = AppState.nodeTreeFilter.expandedProjects[proj.id] !== false;

    return `
      <div class="tree-list-container" id="tree-list-scroll-container">
        <!-- 第 1 级: 项目 (Project Root) -->
        <div class="tree-project-root">
          <div class="tree-project-header" onclick="toggleProjectExpand('${proj.id}')">
            <div style="display:flex; align-items:center; gap:8px;">
              <span style="font-size:11px;">${isProjExpanded ? '▼' : '▶'}</span>
              <span><strong>项目: ${escapeHtml(proj.name)}</strong></span>
              <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(proj.rootPath)})</span>
            </div>
            <span class="badge badge-status-success">活跃工程</span>
          </div>

          ${isProjExpanded ? `
            <!-- 第 2 级: 周期 (Cycle Branches) -->
            ${cycles.map(cycle => {
              const isCycleExpanded = AppState.nodeTreeFilter.expandedCycles[cycle.id] !== false;
              const cycleStages = stages.filter(st => cycle.stageIds ? cycle.stageIds.includes(st.id) : true);

              return `
                <div class="tree-cycle-group">
                  <div class="tree-cycle-header" onclick="toggleCycleExpand('${cycle.id}')">
                    <div style="display:flex; align-items:center; gap:8px;">
                      <span style="font-size:10px;">${isCycleExpanded ? '▼' : '▶'}</span>
                      <span><strong>周期: ${escapeHtml(cycle.name)}</strong></span>
                      <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(cycle.period)})</span>
                    </div>
                    <span class="badge badge-status-present">${escapeHtml(cycle.statusLabel || '当前周期')}</span>
                  </div>

                  ${isCycleExpanded ? `
                    <!-- 第 3 级: 阶段 (Stage Groups) -->
                    ${cycleStages.map(st => {
                      const isStageExpanded = AppState.nodeTreeFilter.expandedStages[st.id] !== false;
                      const stageNodes = proj.nodes.filter(n => st.nodeIds.includes(n.id)).filter(isNodeMatched);

                      return `
                        <div class="tree-stage-group">
                          <div class="tree-stage-header" onclick="toggleStageExpand('${st.id}')">
                            <div style="display:flex; align-items:center; gap:6px;">
                              <span style="font-size:10px;">${isStageExpanded ? '▼' : '▶'}</span>
                              <span><strong>阶段: ${escapeHtml(st.name)}</strong></span>
                              <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(st.period)})</span>
                            </div>
                            <span class="badge ${st.status === 'in_progress' ? 'badge-status-present' : 'badge-status-future'}">
                              ${escapeHtml(st.statusLabel || '进行中')} · 包含 ${stageNodes.length} 项
                            </span>
                          </div>

                          ${isStageExpanded ? `
                            <!-- 第 4 级: 节点 (Node Items) -->
                            <div class="tree-stage-nodes">
                              ${stageNodes.length > 0 ? stageNodes.map(node => `
                                <div class="tree-node-item ${node.id === selectedNode.id ? 'selected' : ''}"
                                     id="tree-node-${node.id}"
                                     onclick="selectNodeInTree('${node.id}')">
                                  <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="badge badge-role-${node.roleColor}">${escapeHtml(node.roleName)}</span>
                                    <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${escapeHtml(node.id)}</span>
                                    <span style="font-weight:600; font-size:13px; color:var(--text-main);">${escapeHtml(node.title)}</span>
                                  </div>
                                  <div style="display:flex; align-items:center; gap:8px;">
                                    ${node.status === 'completed' ? '<span class="badge badge-status-past">✓ 已验收</span>' :
                                      node.status === 'in_progress' ? '<span class="badge badge-status-present">▶ 进行中</span>' :
                                      '<span class="badge badge-status-future">○ 未开始</span>'}
                                    <span style="font-size:11px; color:var(--text-dim);">${escapeHtml(node.assignee)}</span>
                                  </div>
                                </div>
                              `).join('') : '<div style="padding:8px 12px; color:var(--text-muted); font-size:12px;">(当前筛选条件下无工序节点)</div>'}
                            </div>
                          ` : ''}
                        </div>
                      `;
                    }).join('')}
                  ` : ''}
                </div>
              `;
            }).join('')}
          ` : ''}
        </div>
      </div>
    `;
  }

  // 折线图模式：画板宽度计算 (适配 620px 画布无滚动条呈现)
  const canvasWidth = stages.length <= 2 ? 620 : Math.max(620, stages.length * 310);

  // 阶段横轴背景区块
  const stageZonesHtml = stages.map((st, idx) => {
    let left = 0;
    let width = 310;
    if (stages.length === 2 && st.id === 'stage-s01') {
      left = 0; width = 360;
    } else if (stages.length === 2 && st.id === 'stage-s02') {
      left = 360; width = 260;
    } else {
      width = Math.floor(canvasWidth / stages.length);
      left = idx * width;
    }
    return `
      <div class="stage-column-zone" style="left:${left}px; width:${width}px;">
        <div class="stage-column-header">
          <span>${escapeHtml(st.name)}</span>
          <span style="font-weight:normal; margin-left:6px; opacity:0.8;">(${escapeHtml(st.period)})</span>
        </div>
      </div>
    `;
  }).join('');

  // SVG 折线
  const linesHtml = (proj.graphLines || [
    { type: 'solid', points: proj.nodes.map(n => `${n.graphPos?.x || 180},${n.graphPos?.y || 185}`).join(' ') }
  ]).map(line => {
    const cls = line.type === 'future' ? 'graph-polyline future' :
                (line.type === 'branch' ? 'graph-polyline branch' : 'graph-polyline');
    return `<polyline points="${line.points}" class="${cls}" />`;
  }).join('');

  // 拐点圆点 HTML
  const dotsHtml = proj.nodes.map(n => {
    const pos = n.graphPos || { x: 180, y: 185 };
    const matched = isNodeMatched(n);
    const isSelected = n.id === selectedNode.id;
    const isCurrent = !!n.isCurrent;
    const opacityStyle = matched ? '' : 'opacity:0.25; filter:grayscale(0.8);';

    return `
      <div class="line-node-dot ${isSelected ? 'selected' : ''} ${isCurrent ? 'current-focus-dot' : ''}"
           id="line-dot-${n.id}"
           style="left:${pos.x}px; top:${pos.y}px; ${opacityStyle}"
           onclick="selectNodeInTree('${n.id}')"
           title="${escapeHtml(n.id)}: ${escapeHtml(n.title)}">
        ${n.status === 'completed' ? '<span style="font-size:11px; font-weight:bold; color:var(--status-success);">✓</span>' :
          n.status === 'in_progress' ? '<span style="font-size:10px; color:var(--text-main);">▶</span>' :
          '<span style="font-size:10px; color:var(--text-dim);">○</span>'}
      </div>
    `;
  }).join('');

  // 拐点挂接信息卡片 HTML
  const cardsHtml = proj.nodes.map(n => {
    const pos = n.graphPos || { x: 180, y: 185, cardX: 180, cardY: 207 };
    const cardX = pos.cardX !== undefined ? pos.cardX : (pos.x - 40);
    const cardY = pos.cardY !== undefined ? pos.cardY : (pos.y + 22);
    const matched = isNodeMatched(n);
    const isSelected = n.id === selectedNode.id;
    const isCurrent = !!n.isCurrent;
    const opacityStyle = matched ? '' : 'opacity:0.25; filter:grayscale(0.8);';

    return `
      <div class="line-node-card ${isSelected ? 'selected' : ''} ${isCurrent ? 'current' : ''}"
           id="line-card-${n.id}"
           style="left:${cardX}px; top:${cardY}px; ${opacityStyle}"
           onclick="selectNodeInTree('${n.id}')">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <span class="badge badge-role-${n.roleColor}" style="font-size:10px; padding:1px 6px;">${escapeHtml(n.roleName)}</span>
          <span style="font-family:var(--font-mono); font-size:10px; color:var(--text-muted);">${escapeHtml(n.id)}</span>
        </div>
        <div style="font-size:12px; font-weight:600; color:var(--text-main); line-height:1.3; margin-bottom:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(n.title)}">
          ${escapeHtml(n.title)}
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px;">
          ${n.status === 'completed' ? '<span class="badge badge-status-past" style="font-size:10px; padding:1px 5px;">✓ 已验收</span>' :
            n.status === 'in_progress' ? '<span class="badge badge-status-present" style="font-size:10px; padding:1px 5px;">▶ 进行中</span>' :
            '<span class="badge badge-status-future" style="font-size:10px; padding:1px 5px;">○ 未开始</span>'}
          <span style="color:var(--text-dim); font-size:11px;">${escapeHtml(n.assignee.split(' ')[0])}</span>
        </div>
      </div>
    `;
  }).join('');

  return `
    <!-- 图例与当前施工焦点提示 (R1: 类名供窄视口媒体查询折行钩子，宽视口样式不变) -->
    <div class="linegraph-legend-bar" style="display:flex; justify-content:space-between; align-items:center; gap:12px; background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:6px; padding:6px 12px; font-size:12px; margin-bottom:8px;">
      <div class="linegraph-legend-group" style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">
        <span style="color:var(--text-dim);">图例</span>
        <span style="display:inline-flex; align-items:center; gap:5px; white-space:nowrap;">
          <span style="display:inline-block; width:18px; height:3px; background:#5A5A5A; border-radius:2px; vertical-align:middle;"></span>
          <span>已走通主干</span>
        </span>
        <span style="display:inline-flex; align-items:center; gap:5px; white-space:nowrap;">
          <span style="display:inline-block; width:18px; height:3px; border-top:2px dashed #C9C9C9; vertical-align:middle;"></span>
          <span>未来规划流</span>
        </span>
        <span style="display:inline-flex; align-items:center; gap:5px; white-space:nowrap;">
          <span style="display:inline-block; width:18px; height:3px; border-top:2px dashed #5A5A5A; vertical-align:middle;"></span>
          <span>并行联动分支</span>
        </span>
      </div>
      <div style="display:flex; align-items:center; gap:6px; white-space:nowrap;">
        <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:var(--role-frontend); box-shadow:0 0 0 3px rgba(22,106,69,0.15);"></span>
        <span style="color:var(--role-frontend); font-weight:600;">当前焦点 ${escapeHtml(selectedNode.id)} · ${escapeHtml(selectedNode.roleName)}</span>
      </div>
    </div>

    <!-- 折线图主画布 (P03 专项：轨道标签绝对居中无偏移，左侧留白 160px 专属泳道区) -->
    <div class="linegraph-container" id="linegraph-scroll-container">
      <div class="linegraph-canvas" style="width:${canvasWidth}px; height:430px;">
        <!-- 阶段横轴背景区块 -->
        ${stageZonesHtml}

        <!-- 角色纵轴泳道导线 (y=60px, y=185px, y=310px，无内联重复 top，层级 z-index:10) -->
        <div class="role-track-guide" style="top:60px;">
          <span class="role-track-label" style="color:var(--role-planner);">Top Track · 计划方 (Codex)</span>
        </div>
        <div class="role-track-guide" style="top:185px;">
          <span class="role-track-label" style="color:var(--role-backend);">Mid Track · 后端施工 (dsh)</span>
        </div>
        <div class="role-track-guide" style="top:310px;">
          <span class="role-track-label" style="color:var(--role-frontend);">Btm Track · 前端施工 (反重力)</span>
        </div>

        <!-- SVG 折线层 -->
        <svg class="linegraph-svg" viewBox="0 0 ${canvasWidth} 430" preserveAspectRatio="none">
          ${linesHtml}
        </svg>

        <!-- 折线拐点圆点 -->
        ${dotsHtml}

        <!-- 折线挂接信息卡片 -->
        ${cardsHtml}
      </div>
    </div>
  `;
}

// 渲染 P03 右侧节点摘要抽屉
function renderNodeSummaryDrawer(selectedNode) {
  if (!selectedNode) return '<div style="padding:20px; color:var(--text-muted);">未选择工序节点</div>';

  return `
    <div style="border-bottom:1px solid var(--border-light); padding-bottom:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="badge badge-role-${selectedNode.roleColor}">${escapeHtml(selectedNode.roleName)}</span>
        <span style="font-family:var(--font-mono); font-size:12px; color:var(--text-muted);">${escapeHtml(selectedNode.id)}</span>
      </div>
      <h2 style="font-size:15px; font-weight:600; margin-top:8px; color:var(--text-main); line-height:1.4;">
        ${escapeHtml(selectedNode.title)}
      </h2>
      <div style="margin-top:6px;">
        ${selectedNode.status === 'completed' ? '<span class="badge badge-status-past">✓ 已验收 (过去)</span>' :
          selectedNode.status === 'in_progress' ? '<span class="badge badge-status-present">▶ 进行中 (现在)</span>' :
          '<span class="badge badge-status-future">○ 未开始 (未来)</span>'}
      </div>
    </div>

    <div class="summary-field-list">
      <div class="summary-field-row">
        <span class="field-name">所属阶段:</span>
        <span class="field-value">${escapeHtml(selectedNode.stageName || '默认阶段')}</span>
      </div>
      <div class="summary-field-row">
        <span class="field-name">执行角色:</span>
        <span class="field-value">${escapeHtml(selectedNode.roleName)} (${escapeHtml(selectedNode.assignee)})</span>
      </div>
      <div class="summary-field-row">
        <span class="field-name">使用模型:</span>
        <span class="field-value">${escapeHtml(selectedNode.model)}</span>
      </div>
      <div class="summary-field-row">
        <span class="field-name">任职登记:</span>
        <span class="field-value">${escapeHtml(selectedNode.appointmentId)} (上报合规)</span>
      </div>
      <div class="summary-field-row">
        <span class="field-name">计划时间:</span>
        <span class="field-value">${escapeHtml(selectedNode.timeline.planStart)} ~ ${escapeHtml(selectedNode.timeline.planEnd)}</span>
      </div>
      <div class="summary-field-row">
        <span class="field-name">收到输入:</span>
        <span class="field-value">${escapeHtml(selectedNode.summary.received)}</span>
      </div>
      <div class="summary-field-row">
        <span class="field-name">产出结果:</span>
        <span class="field-value">${escapeHtml(selectedNode.summary.delivered)}</span>
      </div>
    </div>

    <div style="margin-top:auto; padding-top:16px; border-top:1px solid var(--border-light); display:flex; flex-direction:column; gap:8px;">
      <button class="btn-primary" style="width:100%;" onclick="navigateTo('node-detail', { nodeId: '${selectedNode.id}' })">
        查看完整详情 →
      </button>
      <button class="btn-secondary" style="width:100%;" onclick="navigateTo('plans', { planId: '${selectedNode.relatedPlanId}' })">
        查看关联计划书
      </button>
    </div>
  `;
}

// A02 局部刷新 P03 内容，工具栏与搜索输入框永不重建，光标与输入法永不失焦
function updateNodeTreeBody() {
  const bodyArea = document.getElementById('nodetree-body-area');
  const drawerPane = document.getElementById('nodetree-drawer-pane');
  if (!bodyArea) return;
  const proj = getProject();
  const selectedNode = proj.nodes.find(n => n.id === AppState.currentNodeId) || proj.nodes[0];
  bodyArea.innerHTML = renderNodeTreeBodyContent(proj, selectedNode);
  if (drawerPane) {
    drawerPane.innerHTML = renderNodeSummaryDrawer(selectedNode);
  }
}

// 展开/折叠项目根条 (A05)
function toggleProjectExpand(projId) {
  const current = AppState.nodeTreeFilter.expandedProjects[projId] !== false;
  AppState.nodeTreeFilter.expandedProjects[projId] = !current;
  updateNodeTreeBody();
}

// 展开/折叠周期分支 (A05)
function toggleCycleExpand(cycleId) {
  const current = AppState.nodeTreeFilter.expandedCycles[cycleId] !== false;
  AppState.nodeTreeFilter.expandedCycles[cycleId] = !current;
  updateNodeTreeBody();
}

// 展开/折叠阶段文件夹 (A05)
function toggleStageExpand(stageId) {
  const current = AppState.nodeTreeFilter.expandedStages[stageId] !== false;
  AppState.nodeTreeFilter.expandedStages[stageId] = !current;
  updateNodeTreeBody();
}

// 切换折线图 / 4 级树列表视图
function setNodeTreeViewMode(mode) {
  AppState.nodeTreeFilter.viewMode = mode;
  renderCurrentView();
}

// A02 / A05 搜索输入处理：就地更新，绝不重绘工具栏，无失焦
function handleNodeTreeSearch(val) {
  AppState.nodeTreeFilter.search = val;
  updateNodeTreeBody();
}

// 角色筛选处理
function handleNodeTreeRoleFilter(role) {
  AppState.nodeTreeFilter.role = role;
  updateNodeTreeBody();
}

// 状态筛选处理
function handleNodeTreeStatusFilter(status) {
  AppState.nodeTreeFilter.status = status;
  updateNodeTreeBody();
}

// A05 时间筛选处理
function handleNodeTreeTimeFilter(timeVal) {
  AppState.nodeTreeFilter.time = timeVal;
  updateNodeTreeBody();
}

// A05 点击节点选中：DOM 样式切换、抽屉即时更新、平滑滚入可视区、绝不重置 scrollTop
function selectNodeInTree(nodeId) {
  AppState.currentNodeId = nodeId;
  const proj = getProject();
  const selectedNode = proj.nodes.find(n => n.id === nodeId);
  if (!selectedNode) return;

  // 1. 树列表节点选中高亮与滚入可视区 (不整页重绘，绝不重置 scrollTop)
  document.querySelectorAll('.tree-node-item').forEach(el => el.classList.remove('selected'));
  const targetNodeEl = document.getElementById(`tree-node-${nodeId}`);
  if (targetNodeEl) {
    targetNodeEl.classList.add('selected');
    targetNodeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // 2. 折线图节点圆点与挂接卡片高亮 (若存在)
  document.querySelectorAll('.line-node-dot').forEach(el => el.classList.remove('selected'));
  const targetDot = document.getElementById(`line-dot-${nodeId}`);
  if (targetDot) targetDot.classList.add('selected');

  document.querySelectorAll('.line-node-card').forEach(el => el.classList.remove('selected'));
  const targetCard = document.getElementById(`line-card-${nodeId}`);
  if (targetCard) targetCard.classList.add('selected');

  // 3. 局部刷新右侧摘要抽屉
  const drawerPane = document.getElementById('nodetree-drawer-pane');
  if (drawerPane) {
    drawerPane.innerHTML = renderNodeSummaryDrawer(selectedNode);
  }
}


/* ========================================================
   P04: 节点详情 (Node Detail) - A04/A06 补齐时间线、返回文案、输入跳转
   ======================================================== */
function renderNodeDetailView() {
  const proj = getProject();
  const node = proj.nodes.find(n => n.id === AppState.currentNodeId) || proj.nodes[0];

  // B01: P04 补充空态处理
  if (AppState.scenario === 'empty' || !node) {
    return `
      <div class="empty-state-card">
        <h2>暂无工序节点详情</h2>
        <p>当前项目无可用工序节点，无法查看工序详情。</p>
        <button class="btn-primary" onclick="navigateTo('nodetree')">返回工序树</button>
      </div>
    `;
  }

  // A04: 精确动态来源页文案与针对性现场保留提示
  const returnLabel = PAGE_TITLES[AppState.previousPage] || '上一页';
  let contextNotice = '来源现场：已保留来源页面浏览现场';
  if (AppState.previousPage === 'nodetree') {
    contextNotice = '来源现场：已保留工序节点树折叠层级、筛选与浏览位置';
  } else if (AppState.previousPage === 'workbench') {
    contextNotice = '来源现场：已保留工作台看板聚焦位置';
  } else if (AppState.previousPage === 'plans') {
    contextNotice = '来源现场：已保留工作计划阅读与选择现场';
  } else if (AppState.previousPage === 'artifacts') {
    contextNotice = '来源现场：已保留成品与证据筛选与浏览现场';
  } else if (AppState.previousPage === 'raw-records') {
    contextNotice = '来源现场：已保留原始事实记录页签、滚动与检索现场';
  }

  return `
    <div class="view-node-detail">
      <!-- 顶部返回导航栏 (A04: 准确反映来源页) -->
      <div style="display:flex; align-items:center; justify-content:space-between;">
        <button class="btn-secondary" onclick="returnToPreviousPage()">
          ← 返回 ${escapeHtml(returnLabel)} (保留浏览现场)
        </button>
        <div style="font-size:12px; color:var(--text-muted);">
          ${contextNotice}
        </div>
      </div>

      <!-- 节点头部概览与时间线 (A06) -->
      <div class="detail-header-card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="badge badge-role-${node.roleColor}">${escapeHtml(node.roleName)}</span>
              <span style="font-family:var(--font-mono); font-size:13px; color:var(--text-muted);">${escapeHtml(node.id)}</span>
              ${node.status === 'completed' ? '<span class="badge badge-status-past">✓ 已验收 (过去)</span>' :
                node.status === 'in_progress' ? '<span class="badge badge-status-present">▶ 进行中 (现在)</span>' :
                '<span class="badge badge-status-future">○ 未开始 (未来)</span>'}
            </div>
            <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">
              ${escapeHtml(node.title)}
            </h1>
          </div>
          <button class="btn-secondary" onclick="navigateTo('plans', { planId: '${node.relatedPlanId}' })">
            查看所属计划书
          </button>
        </div>

        <!-- 基础元数据网格 -->
        <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:12px; padding:12px; background:var(--bg-card-subtle); border-radius:6px; font-size:12px;">
          <div>
            <span style="color:var(--text-muted);">负责执行者:</span>
            <div style="font-weight:600; color:var(--text-main); margin-top:2px;">${escapeHtml(node.assignee)}</div>
          </div>
          <div>
            <span style="color:var(--text-muted);">智能体与模型:</span>
            <div style="font-weight:600; color:var(--text-main); margin-top:2px;">${escapeHtml(node.model)}</div>
          </div>
          <div>
            <span style="color:var(--text-muted);">任职编号:</span>
            <div style="font-weight:600; color:var(--text-main); margin-top:2px;">${escapeHtml(node.appointmentId)}</div>
          </div>
          <div>
            <span style="color:var(--text-muted);">开工上报状态:</span>
            <div style="font-weight:600; color:var(--status-success); margin-top:2px;">✓ 已合规上报</div>
          </div>
        </div>

        <!-- A06: 时间线组件 (计划 vs 实际) -->
        <div style="border-top:1px solid var(--border-light); padding-top:12px;">
          <div style="font-weight:600; font-size:12px; color:var(--text-main); margin-bottom:8px;">工序执行时间线 (Timeline)</div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px; font-size:12px;">
            <div style="background:var(--bg-card-subtle); border:1px solid var(--border-light); padding:10px; border-radius:6px;">
              <span style="color:var(--text-muted);">计划工期:</span>
              <div style="font-weight:600; margin-top:2px;">${escapeHtml(node.timeline.planStart)} 至 ${escapeHtml(node.timeline.planEnd)}</div>
            </div>
            <div style="background:var(--bg-card-subtle); border:1px solid var(--border-light); padding:10px; border-radius:6px;">
              <span style="color:var(--text-muted);">实际执行进度:</span>
              <div style="font-weight:600; margin-top:2px; display:flex; justify-content:space-between;">
                <span>开始: ${escapeHtml(node.timeline.actualStart || '未开始')} / 状态: ${escapeHtml(node.timeline.actualEnd || '进行中')}</span>
                <span class="badge ${node.status === 'completed' ? 'badge-status-past' : 'badge-status-present'}">${node.timeline.progressPercent || 0}%</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 输入依据清单 (A06: 支持预览与跳转) -->
      <div class="detail-section-card">
        <div class="detail-section-title">
          <span>输入依据清单 (收到什么)</span>
          <span style="font-size:12px; color:var(--text-muted);">${node.inputs.length} 项依据</span>
        </div>
        ${node.inputs.length > 0 ? `
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:120px;">类型</th>
                <th>文档 / 指令标题</th>
                <th>文件路径</th>
                <th style="width:100px;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${node.inputs.map((inp, idx) => `
                <tr>
                  <td><span class="badge badge-role-neutral">${escapeHtml(inp.type)}</span></td>
                  <td><strong>${escapeHtml(inp.title)}</strong></td>
                  <td><code style="font-size:11px;">${escapeHtml(inp.path)}</code></td>
                  <td>
                    <button class="btn-secondary" style="font-size:11px; padding:2px 8px;" onclick="previewInputDoc('${node.id}', ${idx})">
                      查看依据
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<p style="color:var(--text-muted); font-size:12px;">暂无前置输入文档</p>'}
      </div>

      <!-- 产出与证据清单 -->
      <div class="detail-section-card">
        <div class="detail-section-title">
          <span>产出结果与固化证据 (产出什么)</span>
          <span style="font-size:12px; color:var(--text-muted);">${node.outputs.length} 项交付</span>
        </div>
        ${node.outputs.length > 0 ? `
          <table class="data-table">
            <thead>
              <tr>
                <th style="width:100px;">类别</th>
                <th>产出名称</th>
                <th>大小</th>
                <th>SHA-256 完整性哈希</th>
                <th style="width:100px;">操作</th>
              </tr>
            </thead>
            <tbody>
              ${node.outputs.map(out => `
                <tr>
                  <td><span class="badge badge-role-neutral">${escapeHtml(out.type)}</span></td>
                  <td><strong>${escapeHtml(out.title)}</strong></td>
                  <td>${escapeHtml(out.size)}</td>
                  <td><code style="font-size:11px;">${escapeHtml(out.sha)}</code></td>
                  <td>
                    <button class="btn-subtle" style="font-size:11px;" onclick="navigateTo('artifacts')">去证据页</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<p style="color:var(--text-muted); font-size:12px;">尚未提交交付产物</p>'}
      </div>

      <!-- 关联原始记录 -->
      <div class="detail-section-card">
        <div class="detail-section-title">
          <span>支撑本节点的事实原始记录</span>
          <span style="font-size:12px; color:var(--text-muted);">${node.relatedRecords.length} 条事实支撑</span>
        </div>
        ${node.relatedRecords.length > 0 ? `
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${node.relatedRecords.map(recId => {
              const rec = proj.rawRecords.find(r => r.id === recId);
              if (!rec) return '';
              return `
                <div style="display:flex; align-items:center; justify-content:space-between; padding:8px 12px; background:var(--bg-card-subtle); border-radius:4px; font-size:12px;">
                  <div>
                    <span style="font-family:var(--font-mono); color:var(--text-muted); margin-right:8px;">${escapeHtml(rec.id)}</span>
                    <strong>${escapeHtml(rec.type)}</strong>: ${escapeHtml(rec.content)}
                  </div>
                  <span style="color:var(--text-muted); font-size:11px;">${escapeHtml(rec.occurredAt)}</span>
                </div>
              `;
            }).join('')}
          </div>
        ` : '<p style="color:var(--text-muted); font-size:12px;">暂无关联的原始采集记录</p>'}
      </div>
    </div>
  `;
}

// 预览输入文档弹窗
function previewInputDoc(nodeId, inputIdx) {
  const proj = getProject();
  const node = proj.nodes.find(n => n.id === nodeId);
  if (!node || !node.inputs[inputIdx]) return;
  const doc = node.inputs[inputIdx];

  showModal({
    title: `输入依据预览: ${doc.title}`,
    content: `
      <div>
        <div style="font-size:11px; color:var(--text-muted); margin-bottom:10px;">文件路径: <code>${escapeHtml(doc.path)}</code></div>
        <div class="markdown-rendered-view" style="max-height:300px; overflow-y:auto; padding:12px; background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:6px;">
          ${renderMarkdownToHtml(doc.previewContent || '暂无内容预览')}
        </div>
      </div>
    `,
    confirmText: '关闭'
  });
}


/* ========================================================
   P05: 工作计划 (Work Plans) - A07: 真正渲染 Markdown
   ======================================================== */
function renderPlansView() {
  const proj = getProject();

  // 空态渲染
  if (AppState.scenario === 'empty' || proj.plans.length === 0) {
    return `
      <div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
        <h2 style="font-size:18px; color:var(--text-main);">尚未产生计划书</h2>
        <p style="color:var(--text-muted); margin-top:8px; font-size:13px;">请在 plans/ 目录下按 PLN-编号-标题.md 规范编制计划书。</p>
        <button class="btn-primary" style="margin-top:16px;" onclick="setScenario('normal')">恢复示例计划</button>
      </div>
    `;
  }

  const selectedPlan = proj.plans.find(p => p.id === AppState.selectedPlanId) || proj.plans[0];

  return `
    <div class="plans-layout">
      <!-- 左栏: 计划列表 -->
      <div class="plans-sidebar">
        <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">
          计划书列表 (${proj.plans.length})
        </div>
        ${proj.plans.map(p => `
          <div class="plan-list-item ${p.id === selectedPlan.id ? 'selected' : ''}" onclick="selectPlan('${p.id}')">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${escapeHtml(p.number)}</span>
              <span class="badge badge-status-past">${escapeHtml(p.statusLabel)}</span>
            </div>
            <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-top:4px;">${escapeHtml(p.title)}</div>
            <div style="font-size:11px; color:var(--text-muted); margin-top:6px; display:flex; justify-content:space-between;">
              <span>版本: ${escapeHtml(p.version)}</span>
              <span>${escapeHtml(p.date)}</span>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- 右栏: A07: 真正渲染 Markdown 排版 -->
      <div class="plans-reader-pane">
        <div style="border-bottom:1px solid var(--border-light); padding-bottom:16px; margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start;">
            <div>
              <span class="badge badge-role-planner">${escapeHtml(selectedPlan.number)}</span>
              <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">${escapeHtml(selectedPlan.title)}</h1>
            </div>
            <button class="btn-secondary" onclick="navigateTo('workbench')">返回工作台看板</button>
          </div>
          <div style="display:flex; gap:16px; font-size:12px; color:var(--text-muted); margin-top:8px;">
            <span>制定人: ${escapeHtml(selectedPlan.author)}</span>
            <span>日期: ${escapeHtml(selectedPlan.date)}</span>
            <span>状态: ${escapeHtml(selectedPlan.statusLabel)}</span>
            <span>覆盖工序: ${escapeHtml(selectedPlan.nodeCount)} 个节点</span>
          </div>
        </div>

        <!-- 真实 Markdown 富文本容器 (A07) -->
        <div class="markdown-rendered-view">
          ${renderMarkdownToHtml(selectedPlan.contentMarkdown)}
        </div>

        <div style="margin-top:24px; padding-top:16px; border-top:1px solid var(--border-light);">
          <div style="font-weight:600; font-size:13px; margin-bottom:8px;">快捷跳转至本计划关联工序:</div>
          <div style="display:flex; gap:10px;">
            <button class="btn-secondary" onclick="navigateTo('node-detail', { nodeId: 'C02-UI-001' })">
              [C02-UI-001] 前端 9+1 页面草案制作 →
            </button>
            <button class="btn-secondary" onclick="navigateTo('node-detail', { nodeId: 'C02-PLN-001' })">
              [C02-PLN-001] C02 需求与逐页架构 →
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// A07: 原生 Markdown 轻量解析器 (支持标题、标准表格、列表、代码、链接跳转)
function renderMarkdownToHtml(md) {
  if (!md) return '';
  const lines = md.split('\n');
  let html = '';
  let inTable = false;
  let tableHeaderParsed = false;
  let inList = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    // 检查表格
    if (line.startsWith('|') && line.endsWith('|')) {
      if (!inTable) {
        if (inList) { html += '</ul>'; inList = false; }
        inTable = true;
        tableHeaderParsed = false;
        html += '<table class="data-table" style="margin:12px 0;">';
      }

      // 分隔线 |---|---|
      if (line.includes('---')) {
        tableHeaderParsed = true;
        continue;
      }

      const cells = line.split('|').slice(1, -1).map(c => c.trim());
      if (!tableHeaderParsed) {
        html += '<thead><tr>' + cells.map(c => `<th>${parseInlineMarkdown(c)}</th>`).join('') + '</tr></thead><tbody>';
      } else {
        html += '<tr>' + cells.map(c => `<td>${parseInlineMarkdown(c)}</td>`).join('') + '</tr>';
      }
      continue;
    } else if (inTable) {
      inTable = false;
      html += '</tbody></table>';
    }

    // 列表项
    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) {
        inList = true;
        html += '<ul style="margin:8px 0 12px 20px;">';
      }
      html += `<li>${parseInlineMarkdown(line.substring(2))}</li>`;
      continue;
    } else if (inList) {
      inList = false;
      html += '</ul>';
    }

    // 标题
    if (line.startsWith('### ')) {
      html += `<h3 style="font-size:14px; font-weight:600; margin:14px 0 6px 0;">${parseInlineMarkdown(line.substring(4))}</h3>`;
    } else if (line.startsWith('## ')) {
      html += `<h2 style="font-size:16px; font-weight:600; margin:16px 0 8px 0;">${parseInlineMarkdown(line.substring(3))}</h2>`;
    } else if (line.startsWith('# ')) {
      html += `<h1 style="font-size:18px; font-weight:600; margin:18px 0 10px 0;">${parseInlineMarkdown(line.substring(2))}</h1>`;
    } else if (line.length === 0) {
      html += '<div style="height:6px;"></div>';
    } else {
      html += `<p style="margin-bottom:8px; line-height:1.6;">${parseInlineMarkdown(line)}</p>`;
    }
  }

  if (inTable) html += '</tbody></table>';
  if (inList) html += '</ul>';
  return html;
}

// 解析行内样式与工序节点跳转链接
function parseInlineMarkdown(text) {
  let res = escapeHtml(text);
  // 加粗
  res = res.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  // 行内代码
  res = res.replace(/`(.*?)`/g, '<code style="background:var(--bg-card-subtle);padding:1px 4px;border-radius:3px;">$1</code>');
  // 识别工序编号如 [C02-UI-001]
  res = res.replace(/\[(C02-[A-Z]+-[0-9]+|C01-[A-Z]+-[0-9]+|ECOMM-[0-9]+)\]/g, `<a href="javascript:void(0)" onclick="navigateTo('node-detail', { nodeId: '$1' })" style="color:var(--border-focus);font-weight:600;">[$1]</a>`);
  return res;
}


/* ========================================================
   P06: 成品与证据 (Artifacts & Evidence) - A08: 筛选与切换预览
   ======================================================== */
function renderArtifactsView() {
  const proj = getProject();

  // 空态渲染
  if (AppState.scenario === 'empty' || proj.artifacts.length === 0) {
    return `
      <div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
        <h2 style="font-size:16px;">成品与证据暂无数据</h2>
        <p style="color:var(--text-muted); font-size:12px; margin-top:6px;">未检测到已登记的交付物或证据</p>
        <button class="btn-primary" style="margin-top:12px;" onclick="setScenario('normal')">恢复正常示例</button>
      </div>
    `;
  }

  // A08: 多维过滤 (阶段 × 类型 × 所属节点)
  let filteredArtifacts = proj.artifacts.filter(a => {
    if (AppState.artifactFilter.stage !== 'all' && a.stage !== AppState.artifactFilter.stage) return false;
    if (AppState.artifactFilter.type !== 'all' && a.type !== AppState.artifactFilter.type) return false;
    if (AppState.artifactFilter.node !== 'all' && a.nodeId !== AppState.artifactFilter.node) return false;
    return true;
  });

  const selectedArtifact = filteredArtifacts.find(a => a.id === AppState.selectedArtifactId) || filteredArtifacts[0] || proj.artifacts[0];

  return `
    <div class="evidence-container">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">成品与证据 (只读审查)</h1>
          <p class="page-desc">交付文档、指标、日志与哈希的只读审查，支持多格式预览。</p>
        </div>
        <div style="font-size:12px; color:var(--text-muted);">
          依 DEC-20261021-002: 后端证据纯文本化取证，无位图截图
        </div>
      </div>

      <!-- A08: 三维筛选条 (阶段 / 类型 / 所属节点) -->
      <div class="evidence-filter-bar" style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:6px; padding:10px 14px;">
        <div style="display:flex; align-items:center; gap:6px;">
          <label style="font-size:12px; color:var(--text-muted);">筛选阶段:</label>
          <select onchange="handleArtifactStageFilter(this.value)">
            <option value="all" ${AppState.artifactFilter.stage === 'all' ? 'selected' : ''}>所有阶段</option>
            <option value="C02" ${AppState.artifactFilter.stage === 'C02' ? 'selected' : ''}>第二周期 (C02)</option>
            <option value="C01" ${AppState.artifactFilter.stage === 'C01' ? 'selected' : ''}>第一周期 (C01)</option>
          </select>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <label style="font-size:12px; color:var(--text-muted);">所属节点:</label>
          <select onchange="handleArtifactNodeFilter(this.value)">
            <option value="all" ${AppState.artifactFilter.node === 'all' ? 'selected' : ''}>全部工序节点</option>
            ${proj.nodes.map(n => `<option value="${escapeHtml(n.id)}" ${AppState.artifactFilter.node === n.id ? 'selected' : ''}>${escapeHtml(n.id)}: ${escapeHtml(n.title.slice(0, 16))}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          <label style="font-size:12px; color:var(--text-muted);">文件类型:</label>
          <select onchange="handleArtifactTypeFilter(this.value)">
            <option value="all" ${AppState.artifactFilter.type === 'all' ? 'selected' : ''}>所有类型</option>
            <option value="markdown" ${AppState.artifactFilter.type === 'markdown' ? 'selected' : ''}>Markdown 设计/交接规范</option>
            <option value="text" ${AppState.artifactFilter.type === 'text' ? 'selected' : ''}>文本测试日志</option>
            <option value="binary" ${AppState.artifactFilter.type === 'binary' ? 'selected' : ''}>打包固件/二进制文件</option>
          </select>
        </div>
        <span style="margin-left:auto; font-size:12px; color:var(--text-muted);">共显示 ${filteredArtifacts.length} 项</span>
      </div>

      <!-- 证据表格 (B02: 包裹于 table-responsive 容器中，保障 200% 等效视口平稳横向滚动无裁切) -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:16px; box-shadow:var(--shadow-sm);">
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>证据文件名称</th>
                <th>类型</th>
                <th>所属工序</th>
                <th>产出任职</th>
                <th>时间</th>
                <th>大小</th>
                <th>SHA-256 哈希</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${filteredArtifacts.map(art => `
                <tr class="${art.id === selectedArtifact.id ? 'selected' : ''}" style="cursor:pointer;" onclick="previewArtifact('${art.id}')">
                  <td><strong style="display:block; max-width:200px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${escapeHtml(art.title)}">${escapeHtml(art.title)}</strong></td>
                  <td style="white-space:nowrap;"><span class="badge badge-role-neutral">${escapeHtml(art.typeName)}</span></td>
                  <td style="white-space:nowrap;">
                    <a href="javascript:void(0)" onclick="event.stopPropagation(); navigateTo('node-detail', { nodeId: '${art.nodeId}' })" style="color:var(--border-focus); text-decoration:none;">
                      ${escapeHtml(art.nodeId)}
                    </a>
                  </td>
                  <td style="white-space:nowrap;">${(() => {
                    const sep = art.author.indexOf(' (');
                    return sep > 0
                      ? `<div style="font-weight:600; font-size:12px;">${escapeHtml(art.author.slice(0, sep))}</div><div style="font-size:11px; color:var(--text-muted);">${escapeHtml(art.author.slice(sep + 2, -1))}</div>`
                      : escapeHtml(art.author);
                  })()}</td>
                  <td style="white-space:nowrap;">${escapeHtml(art.createdAt)}</td>
                  <td style="white-space:nowrap;">${escapeHtml(art.size)}</td>
                  <td style="white-space:nowrap;"><code style="font-size:11px;">${escapeHtml(art.sha256.substring(0, 12))}...</code></td>
                  <td style="white-space:nowrap;">
                    <button class="btn-secondary" style="font-size:11px; padding:2px 8px;" onclick="event.stopPropagation(); previewArtifact('${art.id}')">
                      ${art.id === selectedArtifact.id ? '当前查看' : '查看'}
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- A08: 选中证据即时内嵌预览区 (支持二进制文件不支持提示可见) -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:20px; box-shadow:var(--shadow-sm);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border-light); padding-bottom:12px;">
          <div>
            <h2 style="font-size:14px; font-weight:600;">内嵌预览: ${escapeHtml(selectedArtifact.title)}</h2>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
              完整 SHA-256: <code>${escapeHtml(selectedArtifact.sha256)}</code>
            </div>
          </div>
          <button class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${selectedArtifact.nodeId}' })">
            跳转至所属工序节点 →
          </button>
        </div>

        <div style="margin-top:14px;">
          ${selectedArtifact.previewable ? `
            <pre style="background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:4px; padding:14px; font-size:12px; font-family:var(--font-mono); white-space:pre-wrap; max-height:280px; overflow-y:auto;">${escapeHtml(selectedArtifact.previewContent)}</pre>
          ` : `
            <div style="padding:30px; text-align:center; background:var(--bg-card-subtle); border:1px dashed var(--border-subtle); border-radius:6px;">
              <div style="font-weight:600; color:var(--text-main);">二进制固件不支持在浏览器草案中内嵌渲染</div>
              <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">${escapeHtml(selectedArtifact.previewContent)}</div>
              <button class="btn-secondary" style="margin-top:12px;" onclick="showMockFolderModal('${selectedArtifact.title}')">
                在本地文件夹中定位 (【演示】)
              </button>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}

function handleArtifactStageFilter(stage) {
  AppState.artifactFilter.stage = stage;
  renderCurrentView();
}

function handleArtifactTypeFilter(type) {
  AppState.artifactFilter.type = type;
  renderCurrentView();
}

// A08: 补齐所属节点筛选处理
function handleArtifactNodeFilter(node) {
  AppState.artifactFilter.node = node;
  renderCurrentView();
}

function previewArtifact(artId) {
  AppState.selectedArtifactId = artId;
  renderCurrentView(); // A02: 保证立即写回 DOM
}

function showMockFolderModal(filename) {
  showModal({
    title: '【演示】本地文件资源管理器定位',
    content: `
      <div>
        <p>已模拟在操作系统资源管理器中高亮选中文件：</p>
        <code style="display:block; margin:8px 0; padding:8px; background:var(--bg-card-subtle); border:1px solid var(--border-light);">${escapeHtml(filename)}</code>
        <p style="font-size:12px; color:var(--text-muted);">说明：此为草案原型交互演示，未调用系统底层进程。</p>
      </div>
    `,
    confirmText: '好的'
  });
}


/* ========================================================
   P07: Git 记录 (Git History) - A09: 分支过滤与增量加载
   ======================================================== */
function renderGitView() {
  const proj = getProject();

  // B01: P07 补充空态处理
  if (AppState.scenario === 'empty' || proj.gitCommits.length === 0) {
    return `
      <div class="git-container">
        <div class="page-title-row">
          <div>
            <h1 class="page-title">Git 提交记录 (只读审查)</h1>
            <p class="page-desc">分支提交时间轴，只读查看、不做 diff、无写操作。时间均为北京时间。</p>
          </div>
        </div>
        <div class="empty-state-card">
          <h2>暂无 Git 提交记录</h2>
          <p>当前项目或分支尚未生成任何代码提交记录。</p>
          <button class="btn-primary" onclick="setScenario('normal')">恢复正常示例</button>
        </div>
      </div>
    `;
  }

  // A09: 按当前选择的分支严格过滤
  let commits = proj.gitCommits.filter(c => {
    if (AppState.gitBranch === 'all') return true;
    return c.branch === AppState.gitBranch;
  });

  // 如果加载更多已触发，追加增量样例提交
  if (AppState.gitLoadMoreCount > 0) {
    commits = commits.concat([
      {
        hash: 'f98fca1',
        fullHash: 'f98fca1928374819283748192837481928374819',
        author: '反重力',
        date: '2026-10-18 10:20:00 (北京时间)',
        message: 'docs(ui): 增量历史提交 01 - 基础样式规范定稿',
        branch: AppState.gitBranch
      },
      {
        hash: 'cfc4cd9',
        fullHash: 'cfc4cd9102938471029384710293847102938471',
        author: 'Codex 计划智能体',
        date: '2026-10-17 14:15:00 (北京时间)',
        message: 'docs(plan): 增量历史提交 02 - H02-C 方案评审批准',
        branch: AppState.gitBranch
      }
    ]);
  }

  return `
    <div class="git-container">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">Git 提交记录 (只读审查)</h1>
          <p class="page-desc">分支提交时间轴，只读查看、不做 diff、无写操作。时间均为北京时间。</p>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <label style="font-size:12px; color:var(--text-muted);">查看分支:</label>
          <select onchange="handleGitBranchChange(this.value)">
            <option value="c02-design-draft" ${AppState.gitBranch === 'c02-design-draft' ? 'selected' : ''}>c02-design-draft (当前草案分支)</option>
            <option value="main" ${AppState.gitBranch === 'main' ? 'selected' : ''}>main (主分支)</option>
            <option value="frontend/C01" ${AppState.gitBranch === 'frontend/C01' ? 'selected' : ''}>frontend/C01</option>
            <option value="backend/C01" ${AppState.gitBranch === 'backend/C01' ? 'selected' : ''}>backend/C01</option>
          </select>
        </div>
      </div>

      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:6px; padding:10px 14px; font-size:12px; color:var(--text-muted); display:flex; justify-content:space-between;">
        <span>仓库地址: <code>${escapeHtml(proj.repository)}</code></span>
        <span>当前过滤分支: <strong>${escapeHtml(AppState.gitBranch)}</strong></span>
        <span>展示提交数: <strong>${commits.length} 条</strong></span>
      </div>

      <div class="git-commit-list">
        ${commits.length > 0 ? commits.map(c => `
          <div class="git-commit-card">
            <div style="display:flex; align-items:flex-start; gap:12px;">
              <code style="background:var(--bg-card-subtle); padding:2px 6px; border-radius:4px; font-size:12px; font-weight:600; color:var(--text-main);">
                ${escapeHtml(c.hash)}
              </code>
              <div>
                <div class="commit-msg">${escapeHtml(c.message)}</div>
                <div class="commit-meta">
                  <span>作者: <strong>${escapeHtml(c.author)}</strong></span>
                  <span>时间: ${escapeHtml(c.date)}</span>
                  <span>分支: <code>${escapeHtml(c.branch)}</code></span>
                </div>
              </div>
            </div>
            <button class="btn-subtle" style="font-size:11px;" onclick="copyToClipboard('${c.fullHash}')">复制完整SHA</button>
          </div>
        `).join('') : `
          <div style="text-align:center; padding:30px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:6px; color:var(--text-muted);">
            当前分支暂无匹配的提交历史
          </div>
        `}
      </div>

      <div style="text-align:center; padding:16px;">
        <button class="btn-secondary" onclick="loadMoreGitCommits()">
          ${AppState.gitLoadMoreCount > 0 ? '✓ 已载入增量历史提交 (共 ' + commits.length + ' 条)' : '加载更多完整历史提交 (增量载入)...'}
        </button>
      </div>
    </div>
  `;
}

function handleGitBranchChange(branch) {
  AppState.gitBranch = branch;
  renderCurrentView(); // A02: 保证立即写回 DOM
}

function loadMoreGitCommits() {
  AppState.gitLoadMoreCount += 1;
  renderCurrentView();
}


/* ========================================================
   P08: 原始记录 (Raw Records) - A02/A10: 搜索永不失焦、页签与角标实时联动
   ======================================================== */
function renderRawRecordsView() {
  const proj = getProject();
  const pendingCount = proj.rawRecords.filter(r => r.status === 'pending').length;

  // B01: P08 补充空态处理
  if (AppState.scenario === 'empty' || proj.rawRecords.length === 0) {
    return `
      <div style="display:flex; flex-direction:column; gap:16px;">
        <div class="page-title-row">
          <div>
            <h1 class="page-title">原始事实记录 (独立一级页)</h1>
            <p class="page-desc">工序事件的原始事实，只读不可改写；仅供确认归属与关联，时间为北京时间。</p>
          </div>
        </div>
        <div class="empty-state-card">
          <h2>暂无原始事实记录</h2>
          <p>当前项目尚未检测到任何待确认或已归属的采集原始事实条目。</p>
          <button class="btn-primary" onclick="setScenario('normal')">恢复正常示例</button>
        </div>
      </div>
    `;
  }

  return `
    <div style="display:flex; flex-direction:column; gap:16px;">
      <!-- 头部与搜索栏 (A02: 独立存在，搜索只更新表格，搜索框永不重绘，光标与输入法永不失焦) -->
      <div class="page-title-row raw-records-toolbar">
        <div>
          <h1 class="page-title">原始事实记录 (独立一级页)</h1>
            <p class="page-desc">
            工序事件的原始事实，只读不可改写；仅供确认归属与关联，时间为北京时间。
          </p>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <input type="search" id="raw-records-search-input" placeholder="搜索记录编号/内容/工具..." value="${escapeHtml(AppState.rawRecordsSearch)}"
            oninput="handleRawRecordsSearch(this.value)" style="width:200px;">
        </div>
      </div>

      <!-- A10: 双页签切换 -->
      <div class="raw-records-tabs">
        <div class="raw-tab-btn ${AppState.rawRecordsTab === 'all' ? 'active' : ''}" id="tab-btn-all" onclick="setRawRecordsTab('all')">
          全部记录 (${proj.rawRecords.length})
        </div>
        <div class="raw-tab-btn ${AppState.rawRecordsTab === 'pending' ? 'active' : ''}" id="tab-btn-pending" onclick="setRawRecordsTab('pending')">
          待核对归属 (${pendingCount})
          ${pendingCount > 0 ? `<span class="badge badge-status-pending" style="margin-left:4px;">${pendingCount}</span>` : ''}
        </div>
      </div>

      <!-- 记录列表表格区域 (局部更新容器) -->
      <div id="raw-records-table-area">
        ${renderRawRecordsTableContent(proj)}
      </div>
    </div>
  `;
}

// 渲染原始记录表格内容 (B02: 包含 table-responsive 容器与多端适配)
function renderRawRecordsTableContent(proj) {
  let recordsToShow = proj.rawRecords;
  if (AppState.rawRecordsTab === 'pending') {
    recordsToShow = proj.rawRecords.filter(r => r.status === 'pending');
  }

  if (AppState.rawRecordsSearch) {
    const q = AppState.rawRecordsSearch.toLowerCase().trim();
    recordsToShow = recordsToShow.filter(r => r.content.toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || r.tool.toLowerCase().includes(q));
  }

  return `
    <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:16px; box-shadow:var(--shadow-sm);">
      <div class="table-responsive">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:130px;">记录编号</th>
              <th>来源工具与会话</th>
              <th>发生时间 (北京时间)</th>
              <th>接收时间</th>
              <th>事件性质与内容</th>
              <th>归属节点</th>
              <th>状态</th>
              <th style="width:150px;">操作</th>
            </tr>
          </thead>
          <tbody>
            ${recordsToShow.length > 0 ? recordsToShow.map(rec => `
              <tr>
                <td><code style="font-size:11px;">${escapeHtml(rec.id)}</code></td>
                <td>
                  <div style="font-weight:600; font-size:12px;">${escapeHtml(rec.tool)}</div>
                  <div style="font-size:11px; color:var(--text-muted);">${escapeHtml(rec.session)}</div>
                </td>
                <td style="font-size:12px;">${escapeHtml(rec.occurredAt)}</td>
                <td style="font-size:11px; color:var(--text-muted);">${escapeHtml(rec.receivedAt)}</td>
                <td style="font-size:12px;">
                  <span class="badge badge-role-neutral" style="margin-right:4px;">${escapeHtml(rec.type)}</span>
                  ${escapeHtml(rec.content)}
                </td>
                <td style="white-space:nowrap;">
                  ${rec.associatedNode === '待核对' ?
                    '<span class="badge badge-status-pending">待核对</span>' :
                    `<a href="javascript:void(0)" onclick="navigateTo('node-detail', { nodeId: '${rec.associatedNode}' })" style="color:var(--border-focus); text-decoration:none; font-weight:600;">${escapeHtml(rec.associatedNode)}</a>`}
                </td>
                <td style="white-space:nowrap;">
                  ${rec.status === 'confirmed' ?
                    '<span class="badge badge-status-success">✓ 已确认</span>' :
                    '<span class="badge badge-status-pending">⚠ 等你确认</span>'}
                </td>
                <td>
                  <div style="display:flex; gap:6px; align-items:center; white-space:nowrap;">
                    ${rec.status === 'pending' ? `
                      <button class="btn-primary" style="font-size:11px; padding:2px 8px;" onclick="confirmRecordAssignment('${rec.id}')">
                        确认归属
                      </button>
                    ` : `
                      <button class="btn-subtle" style="font-size:11px; padding:2px 8px; white-space:nowrap;" onclick="reassignRecord('${rec.id}')">
                        修改归属
                      </button>
                      <button class="btn-warning" style="font-size:11px; padding:2px 6px; white-space:nowrap;" onclick="markRecordAsPending('${rec.id}')" title="A10: 标记为待核对">
                        设待核对
                      </button>
                    `}
                  </div>
                </td>
              </tr>
            `).join('') : `
              <tr>
                <td colspan="8" style="text-align:center; padding:30px; color:var(--text-muted);">
                  暂无匹配的原始记录
                </td>
              </tr>
            `}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// A02 / A10 局部刷新 P08 表格与计数，绝不重绘搜索框与外部导航
function updateRawRecordsTable() {
  const tableArea = document.getElementById('raw-records-table-area');
  const proj = getProject();
  if (tableArea) {
    tableArea.innerHTML = renderRawRecordsTableContent(proj);
  }
  const pendingCount = proj.rawRecords.filter(r => r.status === 'pending').length;
  const allCount = proj.rawRecords.length;
  const tabAll = document.getElementById('tab-btn-all');
  const tabPending = document.getElementById('tab-btn-pending');
  if (tabAll) tabAll.textContent = `全部记录 (${allCount})`;
  if (tabPending) {
    tabPending.innerHTML = `待核对归属 (${pendingCount}) ${pendingCount > 0 ? `<span class="badge badge-status-pending" style="margin-left:4px;">${pendingCount}</span>` : ''}`;
  }
  updateTopBar();
}

function setRawRecordsTab(tab) {
  AppState.rawRecordsTab = tab;
  const tabAll = document.getElementById('tab-btn-all');
  const tabPending = document.getElementById('tab-btn-pending');
  if (tabAll) tabAll.classList.toggle('active', tab === 'all');
  if (tabPending) tabPending.classList.toggle('active', tab === 'pending');
  updateRawRecordsTable();
}

function handleRawRecordsSearch(val) {
  AppState.rawRecordsSearch = val;
  updateRawRecordsTable();
}

// A10: 确认归属 (同步刷新列表、页面页签计数与侧栏角标)
function confirmRecordAssignment(recId) {
  const proj = getProject();
  const rec = proj.rawRecords.find(r => r.id === recId);
  if (rec) {
    rec.status = 'confirmed';
    rec.associatedNode = rec.suggestedNode || 'C02-UI-001';
    rec.statusText = '已确认归属';
    updateRawRecordsTable();
  }
}

// A10: 补齐标记待核对 (同步刷新列表、页面页签计数与侧栏角标)
function markRecordAsPending(recId) {
  const proj = getProject();
  const rec = proj.rawRecords.find(r => r.id === recId);
  if (rec) {
    rec.status = 'pending';
    rec.statusText = '等你确认归属';
    rec.associatedNode = '待核对';
    updateRawRecordsTable();
  }
}

function reassignRecord(recId) {
  const proj = getProject();
  const nodeOptions = proj.nodes.map(n => `<option value="${n.id}">${n.id} ${escapeHtml(n.title)}</option>`).join('');

  showModal({
    title: '修正记录归属工序 (【演示】)',
    content: `
      <div>
        <p style="margin-bottom:8px;">为记录 <code>${recId}</code> 重新指定归属节点：</p>
        <select id="reassign-select" style="width:100%;">
          ${nodeOptions}
        </select>
      </div>
    `,
    confirmText: '保存修正留痕',
    onConfirm: () => {
      const select = document.getElementById('reassign-select');
      const rec = proj.rawRecords.find(r => r.id === recId);
      if (rec && select) {
        rec.associatedNode = select.value;
        rec.status = 'confirmed';
        rec.statusText = '已修正归属';
        closeModal();
        updateRawRecordsTable();
      }
    }
  });
}


/* ========================================================
   P09: 成员与分工 (Team & Roles) - A11: 补齐 endAppointmentPrompt 与新增任职写入
   ======================================================== */
function renderTeamView() {
  const proj = getProject();
  const isNoPerm = AppState.scenario === 'no_permission';

  // N3/B01: P09 空态覆盖
  if (AppState.scenario === 'empty') {
    return `
      <div class="team-container">
        <div class="page-title-row">
          <div>
            <h1 class="page-title">成员与分工 (独立一级页)</h1>
            <p class="page-desc">在岗执行者、模型规格与任职档案；换人须新建任职，不顶名、不改历史。</p>
          </div>
          <button class="btn-primary" onclick="showNewAppointmentModal()">+ 登记新任职</button>
        </div>
        <div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; box-shadow:var(--shadow-sm);">
          <h2 style="font-size:18px; color:var(--text-main);">暂无在岗成员与任职</h2>
          <p style="color:var(--text-muted); max-width:440px; margin:8px auto 20px auto; font-size:13px;">当前项目处于空态演示，尚未登记任何执行智能体或人员档案，请点击上方按钮登记开工任职。</p>
          <button class="btn-primary" onclick="setScenario('normal')">恢复示例成员</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="team-container">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">成员与分工 (独立一级页)</h1>
          <p class="page-desc">
            在岗执行者、模型规格与任职档案；换人须新建任职，不顶名、不改历史。
          </p>
        </div>
        ${isNoPerm ?
          `<button class="btn-primary" disabled style="opacity:0.5; cursor:not-allowed;" title="只读保护状态，无法登记新任职">+ 登记新任职 (只读锁定)</button>` :
          `<button class="btn-primary" onclick="showNewAppointmentModal()">+ 登记新任职</button>`
        }
      </div>

      ${isNoPerm ? `
        <div style="background:var(--status-error-bg); border:1px solid var(--status-error-border); border-radius:6px; padding:12px 16px; font-size:12px; color:var(--status-error); margin-bottom:12px; display:flex; align-items:center; gap:8px;">
          <span><strong>只读保护提示</strong>：当前项目处于只读权限或保护状态，不能新增、变更或注销智能体任职。</span>
        </div>
      ` : ''}

      <!-- 红线规范告知卡 -->
      <div style="background:var(--bg-card-subtle); border:1px solid var(--border-subtle); border-radius:6px; padding:12px 16px; font-size:12px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <strong>智能体任职上报规则</strong>：
          开工前必须上报角色、智能体名称、模型版本与目标节点；换人必须新建独立任职工单，旧任职归档封存，不可合并与改名。
        </div>
      </div>

      <!-- 当前在岗成员卡片 -->
      <div>
        <h2 style="font-size:14px; font-weight:600; margin-bottom:10px; color:var(--text-main);">当前在岗人员 / 智能体</h2>
        ${proj.members.activeRoles.length === 0 ? `
          <div style="text-align:center; padding:40px; background:#FFFFFF; border:1px dashed var(--border-light); border-radius:8px; color:var(--text-muted); font-size:13px;">
            暂无在岗人员/智能体。可点击上方按钮登记首个在岗任职。
          </div>
        ` : `
          <div class="active-roles-grid">
            ${proj.members.activeRoles.map(m => `
              <div class="role-card" style="border-left: 4px solid var(--role-${m.roleType || 'neutral'});">
                <div class="role-card-header">
                  <div>
                    <div style="display:flex; align-items:center; gap:6px;">
                      <span class="badge badge-role-${m.roleType || 'neutral'}">${escapeHtml(m.roleName)}</span>
                      <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${escapeHtml(m.id)}</span>
                    </div>
                    <div class="role-assignee" style="margin-top:6px;">${escapeHtml(m.assignee)}</div>
                    <div class="role-model">模型: ${escapeHtml(m.model)}</div>
                  </div>
                  ${m.status === 'online' ? '<span class="badge badge-status-success">● 在岗</span>' :
                    m.status === 'warning' ? '<span class="badge badge-status-pending">⚠ 身份异常</span>' :
                    '<span class="badge badge-status-past">已结束/离线</span>'}
                </div>

                <div style="font-size:12px; color:var(--text-body); background:var(--bg-card-subtle); padding:8px; border-radius:4px;">
                  <div><strong>负责职责</strong>: ${escapeHtml(m.scope)}</div>
                  <div style="margin-top:4px;"><strong>当前工序</strong>: <code>${escapeHtml(m.currentNode)}</code> ${escapeHtml(m.currentNodeTitle || '')}</div>
                  <div style="margin-top:4px; font-size:11px; color:var(--text-muted); display:flex; flex-direction:column; gap:2px;">
                    <span>上任时间: ${escapeHtml(m.startDate || '2026-10-21')}</span>
                    <span>心跳: ${escapeHtml(m.lastHeartbeat)}</span>
                  </div>
                </div>

                <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--border-light); padding-top:8px; font-size:11px;">
                  <span style="color:${m.reportStatus === 'reported' ? 'var(--status-success)' : 'var(--status-pending)'};">
                    ${escapeHtml(m.reportStatusText)}
                  </span>
                  ${m.status !== 'offline' ? (
                    isNoPerm ? `<span style="color:var(--text-muted);">只读保护</span>` :
                    `<button class="btn-subtle" style="font-size:11px; color:var(--status-error);" onclick="endAppointmentPrompt('${m.id}')">
                      结束此任职
                    </button>`
                  ) : '<span style="color:var(--text-muted);">已归档</span>'}
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>

      <!-- 任职历史 (不可改写) -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:18px; box-shadow:var(--shadow-sm);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border-light); padding-bottom:10px;">
          <div>
            <h2 style="font-size:14px; font-weight:600;">任职历史档案 (只读封存，不可篡改)</h2>
            <p style="font-size:12px; color:var(--text-muted);">记载过往阶段所有执行者的真实履历，换人留痕可审计。</p>
          </div>
          <span class="badge badge-status-past">只读历史</span>
        </div>

        ${proj.members.history.length === 0 ? `
          <div style="text-align:center; padding:24px; color:var(--text-muted); font-size:12px;">
            暂无封存的任职历史档案。
          </div>
        ` : `
          <div style="display:flex; flex-direction:column; gap:12px; margin-top:14px;">
            ${proj.members.history.map(h => `
              <div style="padding:12px; background:var(--bg-card-subtle); border:1px solid var(--border-light); border-radius:6px; font-size:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                  <div>
                    <span class="badge badge-role-neutral">${escapeHtml(h.id)}</span>
                    <strong style="margin-left:6px;">${escapeHtml(h.roleName)}</strong>: ${escapeHtml(h.assignee)} (${escapeHtml(h.model)})
                  </div>
                  <span style="color:var(--text-muted);">${escapeHtml(h.period)}</span>
                </div>
                <div style="margin-top:6px; color:var(--text-body);">换任原因: ${escapeHtml(h.reason)}</div>
                <div style="margin-top:4px; font-size:11px; color:var(--text-muted);">
                  期间完成工序: <code>${h.completedNodes.join(', ')}</code>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    </div>
  `;
}

// A11: 补齐 endAppointmentPrompt (结束任职确认流程并写入样例数据)
function endAppointmentPrompt(roleId) {
  if (AppState.scenario === 'no_permission') {
    alert('当前为只读保护状态，无法变更或结束任职。');
    return;
  }
  const proj = getProject();
  const role = proj.members.activeRoles.find(r => r.id === roleId);
  if (!role) return;

  showModal({
    title: `结束任职确认: ${role.roleName} (${role.assignee})`,
    content: `
      <div>
        <p style="margin-bottom:8px; font-size:13px;">
          确定要结束任职 <strong>${escapeHtml(role.id)}</strong> (${escapeHtml(role.assignee)}) 吗？
        </p>
        <div style="padding:10px; background:var(--status-error-bg); border:1px solid var(--status-error-border); border-radius:6px; font-size:12px; color:var(--status-error);">
          红线约束：结束后该任职档案将立即封存归档，不可再改名或顶替。后续开工必须新建独立任职工单。
        </div>
      </div>
    `,
    confirmText: '确认结束并归档',
    onConfirm: () => {
      // 真实修改内存对象
      role.status = 'offline';
      role.statusText = '已结束任职';
      role.reportStatusText = '任职已结束并归档';
      // 追加到历史档案
      proj.members.history.unshift({
        id: role.id,
        roleName: role.roleName,
        assignee: role.assignee,
        model: role.model,
        period: `${role.startDate || '2026-10-21'} ~ 刚刚`,
        reason: '正常交接结束，任职封存',
        completedNodes: [role.currentNode],
        immutableNotice: '历史档案已封存，不可改写。'
      });
      renderCurrentView(); // 立即重绘
    }
  });
}

// A11: 登记新任职真实写入数据
function showNewAppointmentModal() {
  if (AppState.scenario === 'no_permission') {
    alert('当前为只读保护状态，无法登记新任职。');
    return;
  }
  showModal({
    title: '登记新任职 (红线：不可顶名，不改写历史)',
    content: `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">角色分配</label>
          <select id="new-role-type" style="width:100%;">
            <option value="frontend">前端施工 (反重力)</option>
            <option value="backend">后端施工 (dsh)</option>
            <option value="planner">计划方 (Codex)</option>
          </select>
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">智能体名称</label>
          <input type="text" id="new-role-assignee" placeholder="如 反重力 / dsh" style="width:100%;" value="反重力">
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">使用模型版本</label>
          <input type="text" id="new-role-model" placeholder="如 Gemini 3.8 Flash" style="width:100%;" value="Gemini 3.8 Flash">
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">首个执行工序节点</label>
          <input type="text" id="new-role-node" placeholder="如 C02-UI-002" style="width:100%;" value="C02-UI-002">
        </div>
      </div>
    `,
    confirmText: '提交开工上报 (【演示】)',
    onConfirm: () => {
      const proj = getProject();
      const type = document.getElementById('new-role-type')?.value || 'frontend';
      const assignee = document.getElementById('new-role-assignee')?.value || '新成员';
      const model = document.getElementById('new-role-model')?.value || '通用模型';
      const node = document.getElementById('new-role-node')?.value || 'C02-UI-002';

      const newId = `ROL-${type.toUpperCase().substring(0, 3)}-${String(Date.now()).slice(-3)}`;
      // 真正写入数据
      proj.members.activeRoles.push({
        id: newId,
        roleName: type === 'frontend' ? '前端施工' : (type === 'backend' ? '后端施工' : '计划方'),
        roleType: type,
        assignee: assignee,
        model: model,
        scope: '负责接续工序的视觉实现与自检',
        lastHeartbeat: '刚刚',
        currentNode: node,
        currentNodeTitle: '新分配工序',
        status: 'online',
        statusText: '在岗执行中',
        reportStatus: 'reported',
        reportStatusText: '开工上报合规',
        startDate: '刚刚 (2026-10-21)'
      });

      renderCurrentView(); // A02: 立即重绘
    }
  });
}


/* ========================================================
   P10: 设置 (Settings) - 项目登记、插件连接与目录校验
   ======================================================== */
function renderSettingsView() {
  const proj = getProject();
  const isNoPerm = AppState.scenario === 'no_permission';

  // N3/B01: P10 空态覆盖
  if (AppState.scenario === 'empty') {
    return `
      <div class="settings-container">
        <div class="page-title-row">
          <div>
            <h1 class="page-title">系统与项目设置</h1>
            <p class="page-desc">项目基础登记、采集与工具关联状态、以及目录规范自动识别校验。</p>
          </div>
        </div>
        <div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; box-shadow:var(--shadow-sm);">
          <h2 style="font-size:18px; color:var(--text-main);">未检测到项目配置</h2>
          <p style="color:var(--text-muted); max-width:440px; margin:8px auto 20px auto; font-size:13px;">当前项目处于空态演示，尚未检测到 <code>.c01/project.json</code> 与采集配置文件。</p>
          <button class="btn-primary" onclick="setScenario('normal')">恢复示例配置</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="settings-container">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">系统与项目设置</h1>
          <p class="page-desc">项目基础登记、采集与工具关联状态、以及目录规范自动识别校验。</p>
        </div>
      </div>

      ${isNoPerm ? `
        <div style="background:var(--status-error-bg); border:1px solid var(--status-error-border); border-radius:6px; padding:12px 16px; font-size:12px; color:var(--status-error); margin-bottom:12px; display:flex; align-items:center; gap:8px;">
          <span><strong>只读保护提示</strong>：当前项目设置处于只读受限保护状态，目录校验与采集配置不可变更。</span>
        </div>
      ` : ''}

      <!-- 项目基础登记 -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:18px; box-shadow:var(--shadow-sm);">
        <h2 style="font-size:14px; font-weight:600; margin-bottom:12px;">项目基本登记</h2>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; font-size:12px;">
          <div>
            <label style="color:var(--text-muted); display:block; margin-bottom:4px;">项目名称</label>
            <input type="text" value="${escapeHtml(proj.settings.project.name)}" style="width:100%;" readonly>
          </div>
          <div>
            <label style="color:var(--text-muted); display:block; margin-bottom:4px;">本地工作目录</label>
            <input type="text" value="${escapeHtml(proj.settings.project.directory)}" style="width:100%;" readonly>
          </div>
          <div>
            <label style="color:var(--text-muted); display:block; margin-bottom:4px;">Git 远程仓库</label>
            <input type="text" value="${escapeHtml(proj.settings.project.gitRepo)}" style="width:100%;" readonly>
          </div>
          <div>
            <label style="color:var(--text-muted); display:block; margin-bottom:4px;">当前执行周期与结构</label>
            <input type="text" value="${escapeHtml(proj.settings.project.cycleStructure || proj.settings.project.currentCycle)}" style="width:100%;" readonly>
          </div>
        </div>
      </div>

      <!-- 采集插件与工具联动 -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:18px; box-shadow:var(--shadow-sm);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h2 style="font-size:14px; font-weight:600;">监控插件与采集服务连接</h2>
          <span class="badge ${AppState.scenario === 'offline' ? 'badge-status-error' : 'badge-status-success'}">
            ${AppState.scenario === 'offline' ? '✕ 探针离线' : '● 探针 1ms'}
          </span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:12px; font-size:12px;">
          <div style="background:var(--bg-card-subtle); padding:10px; border-radius:4px;">
            <span style="color:var(--text-muted);">dsh 宿主插件</span>
            <div style="font-weight:600; margin-top:2px;">${escapeHtml(proj.settings.collector.dshPlugin)}</div>
          </div>
          <div style="background:var(--bg-card-subtle); padding:10px; border-radius:4px;">
            <span style="color:var(--text-muted);">接收端服务端口</span>
            <div style="font-weight:600; margin-top:2px;">127.0.0.1:${proj.settings.collector.port}</div>
          </div>
          <div style="background:var(--bg-card-subtle); padding:10px; border-radius:4px;">
            <span style="color:var(--text-muted);">韧性策略</span>
            <div style="font-weight:600; margin-top:2px;">${escapeHtml(proj.settings.collector.autoRetry)}</div>
          </div>
        </div>
      </div>

      <!-- 目录规范自动识别与校验规则 -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:18px; box-shadow:var(--shadow-sm);">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:12px;">
          <div>
            <h2 style="font-size:14px; font-weight:600;">目录规范自动识别与校验结果</h2>
            <p style="font-size:12px; color:var(--text-muted);">AI 自动扫描登记为主，用户确认为辅。不合规项绝不静默猜测，自动进入待核对。</p>
          </div>
          ${isNoPerm ?
            `<button class="btn-secondary" disabled style="opacity:0.5; cursor:not-allowed;" title="只读保护状态，无法重新扫描目录">重新扫描目录 (只读锁定)</button>` :
            `<button class="btn-secondary" onclick="simulateRescanDirectory()">重新扫描目录 (【演示】)</button>`
          }
        </div>

        <div style="margin-bottom:12px; font-size:12px; color:var(--text-muted); background:var(--bg-card-subtle); padding:8px 12px; border-radius:4px;">
          ℹ ${escapeHtml(proj.settings.directoryTemplate.configurableNote)}
        </div>

        <table class="data-table">
          <thead>
            <tr>
              <th>标准路径模板</th>
              <th>规范职责描述</th>
              <th>当前识别状态</th>
              <th>建议动作</th>
            </tr>
          </thead>
          <tbody>
            ${proj.settings.directoryTemplate.standardTree.map(row => `
              <tr>
                <td><code style="font-weight:600;">${escapeHtml(row.path)}</code></td>
                <td>${escapeHtml(row.desc)}</td>
                <td>
                  ${row.status === 'valid' ?
                    '<span class="badge badge-status-success">✓ 规范合规</span>' :
                    '<span class="badge badge-status-pending">⚠ 待核对</span>'}
                </td>
                <td style="font-size:12px;">
                  ${row.notice ?
                    `<span style="color:var(--status-pending);">${escapeHtml(row.notice)}</span> <button class="btn-warning" style="font-size:11px; padding:2px 6px; margin-left:6px;" onclick="navigateTo('raw-records')">去核对</button>` :
                    '<span style="color:var(--text-muted);">自动同步登记</span>'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function simulateRescanDirectory() {
  if (AppState.scenario === 'no_permission') {
    alert('当前为只读保护状态，无法重新扫描目录。');
    return;
  }
  showModal({
    title: '【演示】目录规范实时扫描完成',
    content: `
      <div>
        <p style="font-size:13px;">已完成对本地目录规范的静态扫描模拟：</p>
        <ul style="margin:8px 0 8px 20px; font-size:12px; line-height:1.6;">
          <li><code>.c01/</code> 配置文件结构完整 (3/3)</li>
          <li><code>plans/</code> 计划书编号命名合规</li>
          <li><code>evidence/</code> 发现 1 个脱离节点的未关联证据，已同步列入待核对</li>
        </ul>
        <div style="font-size:11px; color:var(--text-muted);">说明：此为草案原型交互演示，未读取真实库。</div>
      </div>
    `,
    confirmText: '完成'
  });
}


/* ========================================================
   A12: 新建项目落入项目列表、补齐周期结构、打开文件夹模拟与回填
   ======================================================== */
function showRegisterProjectModal(initialData = {}) {
  const defaultName = initialData.name || 'sample-third-project';
  const defaultPath = initialData.path || 'D:/projects/sample-third-project';
  const defaultCycle = initialData.cycle || '2026年度 / 第一周期 (C01)';
  const defaultRepo = initialData.repo || (initialData.name ? `https://github.com/example/${initialData.name}.git` : 'https://github.com/example/sample-third-project.git');

  showModal({
    title: '新建项目空间登记',
    content: `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">项目名称</label>
          <input type="text" id="new-proj-name" placeholder="如 my-cool-project" style="width:100%;" value="${escapeHtml(defaultName)}">
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">项目根目录绝对路径</label>
          <div style="display:flex; gap:6px;">
            <input type="text" id="new-proj-path" placeholder="如 D:/projects/sample-third-project" style="flex:1;" value="${escapeHtml(defaultPath)}">
            <button class="btn-secondary" style="white-space:nowrap; padding:6px 12px; font-size:12px;" onclick="simulateOpenFolder()">浏览文件夹...</button>
          </div>
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">周期结构 (A12: 补齐字段)</label>
          <input type="text" id="new-proj-cycle" placeholder="如 2026年度 / 第一周期 (C01)" style="width:100%;" value="${escapeHtml(defaultCycle)}">
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">远程 Git 仓库 URL (选填)</label>
          <input type="text" id="new-proj-repo" placeholder="https://github.com/..." style="width:100%;" value="${escapeHtml(defaultRepo)}">
        </div>
      </div>
    `,
    confirmText: '完成登记并进入 (【演示】)',
    onConfirm: () => {
      const name = document.getElementById('new-proj-name')?.value || 'new-project';
      const rootPath = document.getElementById('new-proj-path')?.value || 'D:/projects/new-project';
      const cycle = document.getElementById('new-proj-cycle')?.value || '2026年度 / 第一周期 (C01)';
      const repo = document.getElementById('new-proj-repo')?.value || '';

      const newId = `proj-${Date.now()}`;
      // A12: 真正写入 MOCK_PROJECTS，并在最近项目列表中呈现
      MOCK_PROJECTS[newId] = {
        id: newId,
        name: name,
        shortName: name.split('/').pop() || name,
        rootPath: rootPath,
        repository: repo,
        defaultBranch: 'main',
        currentCycle: cycle,
        cycleStructure: cycle,
        currentStage: '阶段 01: 初始搭建',
        lastOpened: '刚刚 (新建)',
        status: 'active',
        collectorStatus: { connected: false, pluginVersion: '未安装', port: 0, latencyMs: 0, lastHeartbeat: '新建' },
        directoryCompliance: { status: 'valid', scannedPaths: 5, validPaths: 5, pendingPaths: 0, noticeMessage: '新项目目录合规。' },
        cycles: [
          {
            id: 'cycle-1',
            name: cycle,
            period: '2026-10-21 ~',
            status: 'in_progress',
            statusLabel: '进行中'
          }
        ],
        stages: [{ id: 'new-st1', name: '阶段 01: 初始搭建', cycle: cycle, cycleId: 'cycle-1', period: '2026-10-21 ~', status: 'in_progress', statusLabel: '进行中', nodeIds: ['NEW-001'] }],
        nodes: [{
          id: 'NEW-001',
          title: '新建工程初始化',
          stageId: 'new-st1',
          stageName: '阶段 01: 初始搭建',
          role: 'frontend',
          roleName: '前端开发',
          roleColor: 'frontend',
          assignee: '当前用户',
          model: 'Gemini 3.8 Flash',
          appointmentId: 'ROL-NEW-01',
          timeline: { planStart: '2026-10-21', planEnd: '2026-10-22', actualStart: '刚刚', actualEnd: '进行中', progressPercent: 10 },
          status: 'in_progress',
          timeBucket: 'present',
          isCurrent: true,
          summary: { received: '新建工程指令', delivered: '初始目录骨架', evidenceHash: '待生成' },
          inputs: [], outputs: [], relatedRecords: [], relatedPlanId: 'PLN-NEW-01'
        }],
        plans: [{ id: 'PLN-NEW-01', number: 'PLN-NEW-01', title: '新项目初始规划', version: 'v0.1', date: '2026-10-21', status: 'draft', statusLabel: '编制中', coveredStages: '初始搭建', nodeCount: 1, author: '当前用户', contentMarkdown: '## 新项目初始化计划\n项目已成功登记。' }],
        artifacts: [],
        gitCommits: [{ hash: 'init001', fullHash: 'init001000000000000000000000000000000000', author: '当前用户', date: '刚刚', message: 'chore: 初始化工程目录', branch: 'main' }],
        rawRecords: [],
        members: {
          activeRoles: [{ id: 'ROL-NEW-01', roleName: '前端开发', roleType: 'frontend', assignee: '当前用户', model: 'Gemini 3.8 Flash', scope: '全局管理', lastHeartbeat: '刚刚', currentNode: 'NEW-001', currentNodeTitle: '新建工程初始化', status: 'online', statusText: '在岗', reportStatus: 'reported', reportStatusText: '已上报', startDate: '刚刚' }],
          history: []
        },
        settings: {
          project: { name: name, directory: rootPath, gitRepo: repo, currentCycle: cycle, cycleStructure: cycle, storageType: '本地文件目录' },
          collector: { dshPlugin: '未安装', port: 0, serverPid: 0, mode: '未配置', autoRetry: '无' },
          directoryTemplate: { standardTree: [{ path: '.c01/project.json', desc: '项目定义', status: 'valid' }], configurableNote: '新项目目录映射' }
        }
      };

      // 切换至新项目
      switchProject(newId);
      navigateTo('workbench');
    }
  });
}

// A12: 打开本地文件夹模拟器
function simulateOpenFolder() {
  showModal({
    title: '【演示】选择本地工程文件夹',
    content: `
      <div>
        <p style="font-size:13px; margin-bottom:8px;">请选择欲载入的本地工程目录 (演示模拟):</p>
        <div style="display:flex; flex-direction:column; gap:8px;">
          <div style="padding:10px; border:1px solid var(--border-light); border-radius:6px; cursor:pointer; background:var(--bg-card-subtle);"
            onclick="selectDemoFolder('D:/projects/sample-demo-tool', 'sample-demo-tool')">
            <strong>D:/projects/sample-demo-tool</strong>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">包含合规的 .c01 目录规范</div>
          </div>
          <div style="padding:10px; border:1px solid var(--border-light); border-radius:6px; cursor:pointer; background:var(--bg-card-subtle);"
            onclick="selectDemoFolder('D:/projects/open-source-app', 'open-source-app')">
            <strong>D:/projects/open-source-app</strong>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">开源前端应用，需初次映射</div>
          </div>
        </div>
        <div style="font-size:11px; color:var(--text-muted); margin-top:10px;">
          说明：此为草案原型交互演示，点击条目模拟操作系统选定目录。
        </div>
      </div>
    `,
    cancelText: '取消',
    confirmText: '返回上一级'
  });
}

// A12: 选择文件夹后将选中路径与名称回填至登记表单
function selectDemoFolder(folderPath, folderName) {
  closeModal();
  showRegisterProjectModal({
    name: folderName,
    path: folderPath,
    cycle: '2026年度 / 第一周期 (C01)',
    repo: 'https://github.com/example/' + folderName + '.git'
  });
}


/* ========================================================
   全局交互绑定与弹窗系统
   ======================================================== */
function bindViewEvents() {
  document.querySelectorAll('.nav-item').forEach(el => {
    el.onclick = function() {
      const page = this.getAttribute('data-page');
      if (page) navigateTo(page);
    };
  });
}

function selectPlan(planId) {
  AppState.selectedPlanId = planId;
  renderCurrentView(); // A02: 保证立即写回 DOM
}

function setScenario(scenarioKey) {
  AppState.scenario = scenarioKey;
  renderCurrentView();
  const select = document.querySelector('.scenario-select');
  if (select) select.value = scenarioKey;
}

function toggleFloatingBar() {
  const bar = document.querySelector('.scenario-floating-bar');
  if (!bar) return;
  bar.classList.toggle('collapsed');
}

function showModal({ title, content, confirmText = '确定', cancelText = '取消', onConfirm }) {
  const modalContainer = document.getElementById('modal-container');
  if (!modalContainer) return;

  modalContainer.innerHTML = `
    <div class="modal-backdrop" onclick="closeModal(event)">
      <div class="modal-dialog" onclick="event.stopPropagation()">
        <div class="modal-header">
          <span>${escapeHtml(title)}</span>
          <button class="btn-subtle" onclick="closeModal()">✕</button>
        </div>
        <div class="modal-body">
          ${content}
        </div>
        <div class="modal-footer">
          <button class="btn-secondary" onclick="closeModal()">${escapeHtml(cancelText)}</button>
          <button class="btn-primary" id="modal-confirm-btn">${escapeHtml(confirmText)}</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('modal-confirm-btn').onclick = function() {
    if (onConfirm) onConfirm();
    closeModal();
  };
}

function closeModal(event) {
  const modalContainer = document.getElementById('modal-container');
  if (modalContainer) modalContainer.innerHTML = '';
}

function switchProjectPrompt() {
  navigateTo('project-select');
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    alert('已复制 SHA-256 到剪贴板：\n' + text);
  }).catch(() => {
    alert('SHA-256：\n' + text);
  });
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// A01: 页面加载初始化 (严格遵循 A01: 默认首屏为 project-select，且保证直开时侧栏高亮正确)
window.addEventListener('DOMContentLoaded', () => {
  const hash = window.location.hash.replace('#', '');
  const urlParams = new URLSearchParams(window.location.search);

  if (urlParams.has('scenario')) {
    AppState.scenario = urlParams.get('scenario');
  }
  if (urlParams.has('project')) {
    AppState.currentProjectId = urlParams.get('project');
  }
  if (urlParams.has('nodeId')) {
    AppState.currentNodeId = urlParams.get('nodeId');
  }
  if (urlParams.has('hide_floating')) {
    AppState.hideFloating = urlParams.get('hide_floating') === 'true';
  }

  // A01: 如果无 hash，默认首屏为项目选择 (project-select)
  if (hash) {
    AppState.currentPage = hash;
  } else {
    AppState.currentPage = 'project-select';
  }

  // B04: 是否隐藏浮动切换条 (供截图使用)
  if (AppState.hideFloating) {
    const floatingBar = document.querySelector('.scenario-floating-bar');
    if (floatingBar) floatingBar.style.display = 'none';
  }

  // A01: 必须先同步侧栏高亮与顶栏，再进行渲染
  updateSidebarProjectCard();
  updateSidebarSelection();
  updateTopBar();
  renderCurrentView();

  const scenarioSelect = document.querySelector('.scenario-select');
  if (scenarioSelect) scenarioSelect.value = AppState.scenario;
});
