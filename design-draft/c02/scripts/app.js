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
  gitBranch: 'all',
  gitViewMode: 'graph',
  gitSelectedHash: null,
  gitLoadMoreCount: 0,
  nodeTreeSelectedId: null,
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
  if (pageId === 'nodetree' && !options.restorePrevious) {
    AppState.nodeTreeSelectedId = options.nodeId || null;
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
  AppState.gitBranch = 'all';
  AppState.gitViewMode = 'graph';
  AppState.gitSelectedHash = null;
  AppState.gitLoadMoreCount = 0;
  AppState.nodeTreeSelectedId = null;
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
      collectorPillEl.className = proj.collectorStatus.connected ? 'badge badge-status-success' : 'badge badge-status-error';
      collectorPillEl.textContent = proj.collectorStatus.connected ? '采集正常' : '采集未连接';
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

  const roles = [...new Map(proj.nodes.map(n => [n.role, n.roleName])).entries()];
  const currentNode = proj.nodes.find(n => n.isCurrent) || proj.nodes[0];
  const pendingRecords = proj.rawRecords.filter(r => r.status === 'pending');

  return `
    <div style="display:flex; flex-direction:column; gap:28px;">
      <div class="workbench-header-strip">
        <div>
          <h1 class="page-title">工作台看板</h1>
          <p class="page-desc">${escapeHtml(proj.currentStage)}</p>
        </div>
        <span class="secondary-text">更新于 ${escapeHtml(shortDate(proj.collectorStatus.lastHeartbeat))}</span>
      </div>

      <!-- 角色泳道看板 -->
      <div class="kanban-board-wrapper">
        <div class="kanban-board-header">
          <div>
            <h2 class="block-title">任务进展</h2>
          </div>
          <div class="kanban-legend">
            <span>✓ 已完成</span><span>▶ 进行中</span><span>○ 未开始</span>
          </div>
        </div>

        <div class="kanban-lanes">
          ${roles.map(([role, name]) => `<div class="kanban-lane">
            <div class="lane-header"><h3 class="lane-title">${escapeHtml(name)}</h3></div>
            <div class="lane-node-list">${proj.nodes.filter(n => n.role === role).map(renderKanbanNodeCard).join('')}</div>
          </div>`).join('')}
        </div>
      </div>

      <div class="workbench-bottom-grid">
        <section class="summary-card-block">
          <h2 class="block-title">当前任务</h2>
          <strong class="summary-lead">${escapeHtml(currentNode.title)}</strong>
          <div class="summary-field-list">
            <div class="summary-field-row"><span class="field-name">负责人</span><span>${escapeHtml(currentNode.assignee)}</span></div>
            <div class="summary-field-row"><span class="field-name">计划完成</span><span>${escapeHtml(currentNode.timeline.planEnd)}</span></div>
          </div>
          <button class="btn-subtle section-action" onclick="navigateTo('node-detail', { nodeId: '${currentNode.id}' })">查看任务详情 →</button>
        </section>
        <section class="summary-card-block">
          <h2 class="block-title"><span>等你确认</span><span class="quiet-status pending">${pendingRecords.length} 项待处理</span></h2>
          ${pendingRecords.length ? pendingRecords.map(rec => `
            <div class="pending-action-item">
              <strong class="summary-lead">${escapeHtml(recordSummary(rec))}</strong>
              <span class="secondary-text">${escapeHtml(rec.type)} · ${escapeHtml(shortDate(rec.occurredAt))}</span>
              <button class="btn-subtle section-action" onclick="AppState.rawRecordsTab='pending'; navigateTo('raw-records')">查看并确认 →</button>
            </div>`).join('') : '<p class="secondary-text">暂无待核对记录。</p>'}
        </section>
      </div>
    </div>
  `;
}

// 辅助渲染看板卡片
function renderKanbanNodeCard(node) {
  return `
    <button class="node-card bucket-${escapeHtml(node.timeBucket)} ${node.isCurrent ? 'current-focus' : ''}"
      onclick="navigateTo('nodetree', { nodeId: '${node.id}' })" title="${escapeHtml(node.title)}">
      <span class="node-card-header">
        <span class="quiet-status">${nodeStatus(node)}</span>
        <span class="focus-label">${node.isCurrent ? '当前任务' : ''}</span>
      </span>
      <span class="node-card-title">${escapeHtml(node.title)}</span>
      <span class="node-card-meta"><span>${escapeHtml(node.assignee)}</span><span>查看 →</span></span>
    </button>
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

  const selectedNode = proj.nodes.find(n => n.id === AppState.nodeTreeSelectedId);

  return `
    <div class="nodetree-layout">
      <!-- 左侧: 折线图 / 4 级树主区 -->
      <div class="nodetree-tree-pane" style="display:flex; flex-direction:column; gap:12px; overflow:hidden;">
        <!-- 工具栏 (独立存在，搜索与筛选绝不重建此栏，保障 A02 输入焦点与 IME 连续性) -->
        <div class="linegraph-toolbar" id="linegraph-toolbar-area">
          <div class="tree-filter-bar">
            <input type="search" id="nodetree-search-input" aria-label="搜索任务" placeholder="搜索任务或负责人" value="${escapeHtml(AppState.nodeTreeFilter.search)}"
              oninput="handleNodeTreeSearch(this.value)">
            <select id="nodetree-role-filter" onchange="handleNodeTreeRoleFilter(this.value)">
              <option value="all" ${AppState.nodeTreeFilter.role === 'all' ? 'selected' : ''}>全部角色</option>
              <option value="planner" ${AppState.nodeTreeFilter.role === 'planner' ? 'selected' : ''}>计划方</option>
              <option value="backend" ${AppState.nodeTreeFilter.role === 'backend' ? 'selected' : ''}>后端</option>
              <option value="frontend" ${AppState.nodeTreeFilter.role === 'frontend' ? 'selected' : ''}>前端</option>
            </select>
            <select id="nodetree-status-filter" onchange="handleNodeTreeStatusFilter(this.value)">
              <option value="all" ${AppState.nodeTreeFilter.status === 'all' ? 'selected' : ''}>全部状态</option>
              <option value="completed" ${AppState.nodeTreeFilter.status === 'completed' ? 'selected' : ''}>已验收</option>
              <option value="in_progress" ${AppState.nodeTreeFilter.status === 'in_progress' ? 'selected' : ''}>进行中</option>
              <option value="pending" ${AppState.nodeTreeFilter.status === 'pending' ? 'selected' : ''}>未开始</option>
            </select>
            <!-- A05: 补充时间范围筛选 -->
            <select id="nodetree-time-filter" onchange="handleNodeTreeTimeFilter(this.value)">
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
      <aside class="nodetree-drawer-pane" id="nodetree-drawer-pane" aria-label="所选任务详情" ${selectedNode ? '' : 'hidden'}>
        ${renderNodeSummaryDrawer(selectedNode)}
      </aside>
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
                                <div class="tree-node-item ${node.id === selectedNode?.id ? 'selected' : ''}"
                                     id="tree-node-${node.id}"
                                     onclick="selectNodeInTree('${node.id}')">
                                  <div style="display:flex; align-items:center; gap:8px;">
                                    <span style="font-weight:600; font-size:15px; color:var(--text-main);">${escapeHtml(node.title)}</span>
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

  return renderProcessGraph(proj, selectedNode, stages);
}

// 渲染 P03 右侧节点摘要抽屉
function renderNodeSummaryDrawer(selectedNode) {
  if (!selectedNode) return '';
  return `
    <div class="drawer-heading"><span class="quiet-status">${nodeStatus(selectedNode)}</span><button class="btn-subtle" onclick="closeNodeDrawer()">收起详情</button></div>
    <h2 class="drawer-title">${escapeHtml(selectedNode.title)}</h2>
    <dl class="drawer-fields">
      <dt>负责人</dt><dd>${escapeHtml(selectedNode.assignee)} · ${escapeHtml(selectedNode.roleName)}</dd>
      <dt>计划时间</dt><dd>${escapeHtml(selectedNode.timeline.planStart)}<br>至 ${escapeHtml(selectedNode.timeline.planEnd)}</dd>
      <dt>收到什么</dt><dd>${escapeHtml(selectedNode.summary.received)}</dd>
      <dt>交付什么</dt><dd>${escapeHtml(selectedNode.summary.delivered)}</dd>
    </dl>
    <div class="drawer-actions">
      <button class="btn-primary" onclick="navigateTo('node-detail', { nodeId: '${selectedNode.id}' })">查看完整详情 →</button>
      <button class="btn-secondary" onclick="navigateTo('plans', { planId: '${selectedNode.relatedPlanId}' })">查看关联计划书</button>
    </div>
  `;
}

// A02 局部刷新 P03 内容，工具栏与搜索输入框永不重建，光标与输入法永不失焦
function updateNodeTreeBody() {
  const bodyArea = document.getElementById('nodetree-body-area');
  const drawerPane = document.getElementById('nodetree-drawer-pane');
  if (!bodyArea) return;
  const proj = getProject();
  const selectedNode = proj.nodes.find(n => n.id === AppState.nodeTreeSelectedId);
  bodyArea.innerHTML = renderNodeTreeBodyContent(proj, selectedNode);
  if (drawerPane) {
    drawerPane.hidden = !selectedNode;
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
  const proj = getProject();
  const selectedNode = proj.nodes.find(n => n.id === nodeId);
  if (!selectedNode) return;
  AppState.currentNodeId = nodeId;
  AppState.nodeTreeSelectedId = nodeId;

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
    drawerPane.hidden = !selectedNode;
    drawerPane.innerHTML = renderNodeSummaryDrawer(selectedNode);
  }
  if (targetCard) {
    const graph = targetCard.closest('.linegraph-container');
    const cardRect = targetCard.getBoundingClientRect();
    const graphRect = graph.getBoundingClientRect();
    if (cardRect.right > graphRect.right) graph.scrollLeft += cardRect.right - graphRect.right + 12;
    if (cardRect.left < graphRect.left) graph.scrollLeft -= graphRect.left - cardRect.left + 12;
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
          <h1 class="page-title">成品与证据</h1>
        </div>
      </div>

      <div class="evidence-filter-bar">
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
            ${proj.nodes.map(n => `<option value="${escapeHtml(n.id)}" ${AppState.artifactFilter.node === n.id ? 'selected' : ''}>${escapeHtml(n.title)}</option>`).join('')}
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

      <div class="table-responsive evidence-table-wrap">
        <table class="data-table evidence-table">
          <colgroup><col style="width:47%"><col style="width:21%"><col style="width:21%"><col style="width:11%"></colgroup>
          <thead><tr><th>文件</th><th>提交人</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>${filteredArtifacts.length ? filteredArtifacts.map(art => `
            <tr class="${art.id === selectedArtifact.id ? 'selected' : ''}">
              <td><button class="text-link file-name" onclick="previewArtifact('${art.id}')">${escapeHtml(art.title.replace(/^[A-Z]+-\d+-\d+\s+/, ''))}</button><span class="secondary-text file-type">${escapeHtml(art.typeName)}</span></td>
              <td>${escapeHtml(art.author.split(' (')[0])}</td>
              <td>${escapeHtml(shortDate(art.createdAt))}</td>
              <td><button class="btn-subtle" onclick="previewArtifact('${art.id}')">${art.id === selectedArtifact.id ? '正在看' : '查看'}</button></td>
            </tr>`).join('') : '<tr><td colspan="4" class="table-empty">没有符合筛选条件的文件</td></tr>'}</tbody>
        </table>
      </div>
      ${filteredArtifacts.length ? `
        <section class="artifact-reader">
          <div class="artifact-reader-heading"><h2>文件预览</h2><button class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${selectedArtifact.nodeId}' })">查看所属任务 →</button></div>
          <details class="artifact-metadata"><summary>文件信息与完整校验值</summary><dl>
            <dt>文件名</dt><dd>${escapeHtml(selectedArtifact.title)}</dd>
            <dt>大小</dt><dd>${escapeHtml(selectedArtifact.size)}</dd>
            <dt>提交任职</dt><dd>${escapeHtml(selectedArtifact.author)}</dd>
            <dt>SHA-256</dt><dd><code>${escapeHtml(selectedArtifact.sha256)}</code></dd>
          </dl></details>
          ${selectedArtifact.previewable ? selectedArtifact.type === 'markdown'
            ? `<article class="markdown-rendered-view">${renderMarkdownToHtml(selectedArtifact.previewContent)}</article>`
            : `<pre class="artifact-text">${escapeHtml(selectedArtifact.previewContent)}</pre>`
            : `<div class="artifact-unavailable"><strong>此文件不能直接预览</strong><p>${escapeHtml(selectedArtifact.previewContent)}</p><button class="btn-secondary" onclick="showMockFolderModal('${selectedArtifact.title}')">在文件夹中定位（演示）</button></div>`}
        </section>` : ''}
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
            <h1 class="page-title">原始事实记录</h1>
            <p class="page-desc">查看发生了什么，确认记录属于哪项任务。原文不改写。</p>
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
          <h1 class="page-title">原始事实记录</h1>
            <p class="page-desc">
            查看发生了什么，确认记录属于哪项任务。原文不改写。
          </p>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <input type="search" id="raw-records-search-input" aria-label="搜索记录" placeholder="搜索内容或来源" value="${escapeHtml(AppState.rawRecordsSearch)}"
            oninput="handleRawRecordsSearch(this.value)" style="width:200px;">
        </div>
      </div>

      <!-- A10: 双页签切换 -->
      <div class="raw-records-tabs">
        <button class="raw-tab-btn ${AppState.rawRecordsTab === 'all' ? 'active' : ''}" id="tab-btn-all" onclick="setRawRecordsTab('all')">全部记录 (${proj.rawRecords.length})</button>
        <button class="raw-tab-btn ${AppState.rawRecordsTab === 'pending' ? 'active' : ''}" id="tab-btn-pending" onclick="setRawRecordsTab('pending')">待核对归属 (${pendingCount})</button>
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
    recordsToShow = recordsToShow.filter(r => r.content.toLowerCase().includes(q) || recordSummary(r).toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || r.tool.toLowerCase().includes(q));
  }

  return `
    <div class="table-responsive records-table-wrap">
      <table class="data-table records-table">
        <colgroup><col style="width:14%"><col style="width:34%"><col style="width:16%"><col style="width:25%"><col style="width:11%"></colgroup>
        <thead><tr><th>发生时间</th><th>发生了什么</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead>
        <tbody>${recordsToShow.length ? recordsToShow.map(rec => renderRecordRow(rec, proj)).join('') : '<tr><td colspan="5" class="table-empty">暂无匹配的原始记录</td></tr>'}</tbody>
      </table>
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
    tabPending.textContent = `待核对归属 (${pendingCount})`;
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
  if (AppState.scenario === 'no_permission') return;
  reassignRecord(recId);
}

// A10: 补齐标记待核对 (同步刷新列表、页面页签计数与侧栏角标)
function markRecordAsPending(recId) {
  if (AppState.scenario === 'no_permission') return;
  const proj = getProject();
  const rec = proj.rawRecords.find(r => r.id === recId);
  if (rec) {
    rec.suggestedNode = rec.associatedNode;
    rec.status = 'pending';
    rec.statusText = '等你确认归属';
    rec.associatedNode = '待核对';
    updateRawRecordsTable();
  }
}

function reassignRecord(recId) {
  if (AppState.scenario === 'no_permission') return;
  const proj = getProject();
  const rec = proj.rawRecords.find(r => r.id === recId);
  if (!rec) return;
  const preferred = rec.status === 'pending' ? rec.suggestedNode : rec.associatedNode;
  const nodeOptions = proj.nodes.map(n => `<option value="${escapeHtml(n.id)}" ${n.id === preferred ? 'selected' : ''}>${escapeHtml(n.title)}</option>`).join('');
  showModal({
    title: '确认所属任务（演示）',
    content: `<p>${escapeHtml(recordSummary(rec))}</p>
      <label for="reassign-select">这条记录属于哪项任务？</label>
      <select id="reassign-select" required style="width:100%;"><option value="" ${proj.nodes.some(n => n.id === preferred) ? '' : 'selected'}>请选择任务</option>${nodeOptions}</select>
      <p class="secondary-text">仅修改本页示例数据，原始内容保持不变。</p>`,
    confirmText: '确认归属',
    onConfirm: () => {
      const select = document.getElementById('reassign-select');
      if (AppState.scenario === 'no_permission') return false;
      if (!select.reportValidity() || !proj.nodes.some(n => n.id === select.value)) return false;
      rec.associatedNode = select.value;
      rec.status = 'confirmed';
      rec.statusText = '已确认归属';
      updateRawRecordsTable();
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
            <h1 class="page-title">成员与分工</h1>
            <p class="page-desc">谁在做、负责什么。更换成员时登记新任职，保留历史。</p>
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
          <h1 class="page-title">成员与分工</h1>
          <p class="page-desc">
            谁在做、负责什么。更换成员时登记新任职，保留历史。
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

      <!-- 当前在岗成员卡片 -->
      <div>
        <h2 style="font-size:14px; font-weight:600; margin-bottom:10px; color:var(--text-main);">当前在岗人员 / 智能体</h2>
        ${proj.members.activeRoles.length === 0 ? `
          <div style="text-align:center; padding:40px; background:#FFFFFF; border:1px dashed var(--border-light); border-radius:8px; color:var(--text-muted); font-size:13px;">
            暂无在岗人员/智能体。可点击上方按钮登记首个在岗任职。
          </div>
        ` : `
          <div class="active-roles-grid">
            ${proj.members.activeRoles.map(m => renderMemberCard(m, isNoPerm)).join('')}
          </div>
        `}
      </div>

      <details class="member-history">
        <summary>过往任职 · ${proj.members.history.length} 条</summary>
        ${proj.members.history.length ? proj.members.history.map(h => `<article class="history-entry">
          <h3>${escapeHtml(h.assignee)} · ${escapeHtml(h.roleName)}</h3>
          <p class="secondary-text">${escapeHtml(h.period)}</p>
          <p>换任原因：${escapeHtml(h.reason)}</p>
          <details class="member-details"><summary>查看任职档案</summary><dl>
            <dt>任职编号</dt><dd>${escapeHtml(h.id)}</dd><dt>模型</dt><dd>${escapeHtml(h.model)}</dd>
            <dt>完成工序</dt><dd>${escapeHtml(h.completedNodes.join('、'))}</dd>
          </dl></details>
        </article>`).join('') : '<p class="secondary-text">暂无封存的任职历史档案。</p>'}
      </details>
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
    if (onConfirm && onConfirm() === false) return;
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
    if (hash === 'nodetree') AppState.nodeTreeSelectedId = AppState.currentNodeId;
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
