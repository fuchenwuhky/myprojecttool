/**
 * C02 前端页面草案 - 主逻辑与交互控制器 (App Controller)
 * 纯原生 JS 实现，零外部依赖，支持本地双击 index.html 直接完整体验。
 */

// 全局应用状态
const AppState = {
  currentProjectId: 'proj-alpha',
  currentPage: 'workbench', // 初始默认工作台，也可通过菜单切至项目选择
  previousPage: null,       // 用于节点详情二级页的“返回保留现场”
  previousState: {},        // 保存来源页的筛选、滚动与展开现场
  currentNodeId: 'C02-UI-001', // 当前选中的节点
  scenario: 'normal',       // normal | empty | offline | invalid_dir | identity_mismatch | stale
  // 页面局部临时状态
  nodeTreeFilter: { role: 'all', status: 'all', search: '' },
  rawRecordsTab: 'all', // all | pending
  rawRecordsSearch: '',
  selectedPlanId: 'PLN-20261021-001',
  selectedArtifactId: 'ART-001',
  gitBranch: 'c02-design-draft'
};

// 工具函数：获取当前项目数据
function getProject() {
  return MOCK_PROJECTS[AppState.currentProjectId] || MOCK_PROJECTS['proj-alpha'];
}

// 格式化时间与相对时间
function formatTime(isoOrText) {
  return isoOrText || '未提供';
}

// 页面导航入口
function navigateTo(pageId, options = {}) {
  // 如果当前是离开某个页面前往 node-detail，记录该页面的现场
  if (pageId === 'node-detail' && AppState.currentPage !== 'node-detail') {
    AppState.previousPage = AppState.currentPage;
    AppState.previousState = {
      nodeTreeFilter: { ...AppState.nodeTreeFilter },
      rawRecordsTab: AppState.rawRecordsTab,
      rawRecordsSearch: AppState.rawRecordsSearch,
      scrollPosition: document.getElementById('viewport-container')?.scrollTop || 0
    };
  }

  // 如果传入了具体关联的节点
  if (options.nodeId) {
    AppState.currentNodeId = options.nodeId;
  }

  AppState.currentPage = pageId;
  updateSidebarSelection();
  updateTopBar();
  renderCurrentView();

  // 若是从详情返回，恢复滚动与现场
  if (options.restorePrevious && AppState.previousState) {
    setTimeout(() => {
      const viewport = document.getElementById('viewport-container');
      if (viewport && AppState.previousState.scrollPosition) {
        viewport.scrollTop = AppState.previousState.scrollPosition;
      }
    }, 50);
  } else {
    const viewport = document.getElementById('viewport-container');
    if (viewport) viewport.scrollTop = 0;
  }
}

// 返回来源页（保留现场）
function returnToPreviousPage() {
  const targetPage = AppState.previousPage || 'nodetree';
  navigateTo(targetPage, { restorePrevious: true });
}

// 切换当前项目
function switchProject(projectId) {
  if (projectId === 'proj-broken') {
    // 演示目录不可读/错误态
    showModal({
      title: '项目读取失败',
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
  // 重置局部选中
  const proj = getProject();
  if (proj.nodes.length > 0) {
    AppState.currentNodeId = proj.nodes[0].id;
  }
  if (proj.plans.length > 0) {
    AppState.selectedPlanId = proj.plans[0].id;
  }
  // 刷新界面
  updateSidebarProjectCard();
  updateTopBar();
  renderCurrentView();
}

// 更新顶部栏
function updateTopBar() {
  const proj = getProject();
  const breadcrumbEl = document.getElementById('app-breadcrumb');
  if (!breadcrumbEl) return;

  const pageNames = {
    'project-select': '项目选择',
    'workbench': '工作台',
    'nodetree': '节点树',
    'node-detail': `节点详情 (${AppState.currentNodeId})`,
    'plans': '工作计划',
    'artifacts': '成品与证据',
    'git': 'Git 记录',
    'raw-records': '原始记录',
    'team': '成员与分工',
    'settings': '设置'
  };

  const currentPageLabel = pageNames[AppState.currentPage] || AppState.currentPage;

  let html = `<span class="breadcrumb-item" onclick="switchProjectPrompt()">${escapeHtml(proj.shortName)}</span>
    <span class="breadcrumb-separator">/</span>
    <span class="breadcrumb-item" onclick="navigateTo('workbench')">${escapeHtml(proj.currentCycle)}</span>
    <span class="breadcrumb-separator">/</span>`;

  if (AppState.currentPage === 'node-detail') {
    const prevLabel = pageNames[AppState.previousPage] || '来源页';
    html += `<span class="breadcrumb-item" onclick="returnToPreviousPage()">${escapeHtml(prevLabel)}</span>
      <span class="breadcrumb-separator">/</span>
      <span class="breadcrumb-current">${escapeHtml(currentPageLabel)}</span>`;
  } else {
    html += `<span class="breadcrumb-current">${escapeHtml(currentPageLabel)}</span>`;
  }

  breadcrumbEl.innerHTML = html;

  // 待核对数字角标更新
  const pendingCountEl = document.getElementById('sidebar-pending-count');
  if (pendingCountEl) {
    const pendingCount = proj.rawRecords.filter(r => r.status === 'pending').length;
    pendingCountEl.textContent = pendingCount;
    pendingCountEl.style.display = pendingCount > 0 ? 'inline-block' : 'none';
  }
}

// 更新侧边栏高亮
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

// 更新侧边栏项目展示
function updateSidebarProjectCard() {
  const proj = getProject();
  const nameEl = document.getElementById('sidebar-project-name');
  const cycleEl = document.getElementById('sidebar-project-cycle');
  if (nameEl) nameEl.textContent = proj.name;
  if (cycleEl) cycleEl.textContent = proj.currentCycle;
}

// 视图渲染主入口
function renderCurrentView() {
  const container = document.getElementById('viewport-container');
  if (!container) return;

  // 场景通知条渲染
  let noticeHtml = '';
  if (AppState.scenario === 'offline') {
    noticeHtml = `<div class="system-notice-bar notice-error">
      <div><strong>⚠ 采集通路已断开</strong>：接收端服务 (端口 41062) 联络中断，当前呈现为最后离线缓存状态，数据可能未及时更新。</div>
      <button class="btn-subtle" onclick="setScenario('normal')">恢复正常</button>
    </div>`;
  } else if (AppState.scenario === 'invalid_dir') {
    noticeHtml = `<div class="system-notice-bar notice-warning">
      <div><strong>⚠ 目录规范校验不合规</strong>：检测到 1 项孤立交付物脱离节点规范存在，已列入待核对，请前往设置或原始记录处理。</div>
      <button class="btn-warning" onclick="navigateTo('settings')">查看详情</button>
    </div>`;
  } else if (AppState.scenario === 'identity_mismatch') {
    noticeHtml = `<div class="system-notice-bar notice-warning">
      <div><strong>⚠ 成员身份不一致警示</strong>：外部分析助手 (Demo) 未开工上报即产生观测记录，系统已拦截并等待人工归属核认。</div>
      <button class="btn-warning" onclick="navigateTo('team')">核验成员</button>
    </div>`;
  } else if (AppState.scenario === 'stale') {
    noticeHtml = `<div class="system-notice-bar notice-info">
      <div><strong>ℹ 状态可能过时提示</strong>：距离上次采集同步已超过 30 分钟，当前可能存在尚未入库的外部操作。</div>
      <button class="btn-subtle" onclick="setScenario('normal')">刷新同步</button>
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
      contentHtml = `<div class="page-title">页面未定义: ${AppState.currentPage}</div>`;
  }

  container.innerHTML = noticeHtml + contentHtml;
  bindViewEvents();
}


/* ========================================================
   P01: 项目选择视图渲染
   ======================================================== */
function renderProjectSelectView() {
  const currentProj = getProject();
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
        <!-- 项目 A: 当前活动项目 -->
        <div class="project-select-card ${AppState.currentProjectId === 'proj-alpha' ? 'active-project' : ''}" onclick="switchProject('proj-alpha'); navigateTo('workbench');">
          <div class="project-card-top">
            <div>
              <div class="badge badge-status-success">● 活跃项目</div>
              <h2 class="project-card-title" style="margin-top:6px;">myprojecttool (开发过程面板)</h2>
              <div class="project-card-path">D:/myprojecttool</div>
            </div>
            <span style="font-size:18px;">📁</span>
          </div>
          <div class="project-card-footer">
            <span>第二周期 (C02)</span>
            <span>刚刚打开</span>
          </div>
        </div>

        <!-- 项目 B: 演示项目 -->
        <div class="project-select-card ${AppState.currentProjectId === 'proj-beta' ? 'active-project' : ''}" onclick="switchProject('proj-beta'); navigateTo('workbench');">
          <div class="project-card-top">
            <div>
              <div class="badge badge-status-past">● 空闲中</div>
              <h2 class="project-card-title" style="margin-top:6px;">sample-ecommerce-web</h2>
              <div class="project-card-path">D:/projects/sample-ecommerce-web</div>
            </div>
            <span style="font-size:18px;">🛒</span>
          </div>
          <div class="project-card-footer">
            <span>Q4 Sprint 1</span>
            <span>3天前打开</span>
          </div>
        </div>

        <!-- 目录不可读/异常示例 -->
        <div class="project-select-card project-card-error" onclick="switchProject('proj-broken')">
          <div class="project-card-top">
            <div>
              <div class="badge badge-status-error">✕ 目录不可读</div>
              <h2 class="project-card-title" style="margin-top:6px;">broken-path-project</h2>
              <div class="project-card-path">E:/non-existent-drive/project</div>
            </div>
            <span style="font-size:18px;">⚠</span>
          </div>
          <div class="project-card-footer">
            <span style="color:var(--status-error);">找不到磁盘或无权限</span>
            <span>点击查看提示</span>
          </div>
        </div>
      </div>

      <div class="project-quick-actions">
        <div class="action-box" onclick="simulateOpenFolder()">
          <div style="font-size:24px; margin-bottom:8px;">📂</div>
          <div style="font-weight:600; color:var(--text-main);">打开本地文件夹 (VS Code 式)</div>
          <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">自动识别目录下的 .c01 规范或建立初次映射</div>
        </div>
        <div class="action-box" onclick="showRegisterProjectModal()">
          <div style="font-size:24px; margin-bottom:8px;">📝</div>
          <div style="font-weight:600; color:var(--text-main);">手动填写项目登记单</div>
          <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">指定仓库、工作分支与初始周期结构</div>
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
  if (AppState.scenario === 'empty') {
    return `
      <div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
        <div style="font-size:36px; margin-bottom:12px;">📋</div>
        <h2 style="font-size:18px; color:var(--text-main);">尚未登记工序节点</h2>
        <p style="color:var(--text-muted); max-width:440px; margin:8px auto 20px auto; font-size:13px;">
          当前项目还没有创建工序节点。您可以按照目录规范在 <code>.c01/nodes.json</code> 放置初始规划，或通过工作计划书自动生成。
        </p>
        <button class="btn-primary" onclick="setScenario('normal')">恢复示例节点</button>
      </div>
    `;
  }

  // 角色泳道看板分类
  const plannerNodes = proj.nodes.filter(n => n.role === 'planner');
  const backendNodes = proj.nodes.filter(n => n.role === 'backend');
  const frontendNodes = proj.nodes.filter(n => n.role === 'frontend');

  // 当前进行中的节点摘要数据
  const currentNode = proj.nodes.find(n => n.isCurrent) || proj.nodes[0];
  const pendingRecords = proj.rawRecords.filter(r => r.status === 'pending');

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
            <span class="strip-label">周期/阶段:</span>
            <span>${escapeHtml(proj.currentCycle)} · ${escapeHtml(proj.currentStage)}</span>
          </div>
          <div class="strip-item">
            <span class="strip-label">采集通路:</span>
            <span class="collector-indicator">
              <span class="${proj.collectorStatus.connected ? 'dot-green' : 'dot-orange'}"></span>
              ${proj.collectorStatus.connected ? `已连接 (${proj.collectorStatus.pluginVersion}, 端口 ${proj.collectorStatus.port})` : '未连接/离线'}
            </span>
          </div>
          <div class="strip-item">
            <span class="strip-label">最后更新:</span>
            <span>${escapeHtml(proj.collectorStatus.lastHeartbeat)}</span>
          </div>
        </div>
        <button class="btn-secondary" onclick="switchProjectPrompt()">切换项目</button>
      </div>

      <!-- 角色泳道看板 -->
      <div class="kanban-board-wrapper">
        <div class="kanban-board-header">
          <div>
            <h2 style="font-size:14px; font-weight:600; color:var(--text-main);">角色看板 (按角色色相与时态呈现)</h2>
            <p style="font-size:12px; color:var(--text-muted);">
              色相区分职责分工，明暗与文字/形状区分时态（过去=灰/完成✓、现在=高亮放大/执行中▶、未来=淡虚线/未开始⏳）。点击卡片直达节点树。
            </p>
          </div>
          <div class="kanban-legend">
            <div class="legend-item"><span class="badge badge-role-planner">● 计划方</span></div>
            <div class="legend-item"><span class="badge badge-role-backend">● 后端</span></div>
            <div class="legend-item"><span class="badge badge-role-frontend">● 前端</span></div>
            <div class="legend-item" style="margin-left:8px;"><span class="badge badge-status-past">✓ 过去</span></div>
            <div class="legend-item"><span class="badge badge-status-present">▶ 现在</span></div>
            <div class="legend-item"><span class="badge badge-status-future">⏳ 未来</span></div>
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
                  <span style="font-size:11px; color:var(--text-muted);">${escapeHtml(rec.occurredAt)}</span>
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
            <span class="badge badge-status-success">● 系统平稳</span>
          </div>
          <div style="display:flex; flex-direction:column; gap:8px; font-size:12px;">
            <div style="padding:8px 10px; background:#F8FAFC; border:1px solid var(--border-light); border-radius:4px;">
              <strong>数据写入边界</strong>: 严格保持只读，Git、成品与原始记录无篡改入口。
            </div>
            <div style="padding:8px 10px; background:#F8FAFC; border:1px solid var(--border-light); border-radius:4px;">
              <strong>任职红线遵循</strong>: 换人必须新建任职，严禁顶名或篡改历史。
            </div>
            <div style="padding:8px 10px; background:#F8FAFC; border:1px solid var(--border-light); border-radius:4px;">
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
  let statusBadge = '<span class="badge badge-status-future">⏳ 未开始</span>';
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
   P03: 节点树 (Node Tree) 渲染
   ======================================================== */
function renderNodeTreeView() {
  const proj = getProject();
  const selectedNode = proj.nodes.find(n => n.id === AppState.currentNodeId) || proj.nodes[0];

  // 过滤
  let filteredNodes = proj.nodes.filter(n => {
    if (AppState.nodeTreeFilter.role !== 'all' && n.role !== AppState.nodeTreeFilter.role) return false;
    if (AppState.nodeTreeFilter.status !== 'all' && n.status !== AppState.nodeTreeFilter.status) return false;
    if (AppState.nodeTreeFilter.search) {
      const q = AppState.nodeTreeFilter.search.toLowerCase();
      return n.title.toLowerCase().includes(q) || n.id.toLowerCase().includes(q);
    }
    return true;
  });

  return `
    <div class="nodetree-layout">
      <!-- 左侧: 树与过滤器 -->
      <div class="nodetree-tree-pane">
        <div class="page-title-row">
          <div>
            <h1 class="page-title">工序节点树</h1>
            <p class="page-desc">层级展开项目、周期、阶段与工序节点。与工作台看板同源共享。</p>
          </div>
          <div class="tree-filter-bar">
            <input type="search" placeholder="搜索节点编号或名称..." value="${escapeHtml(AppState.nodeTreeFilter.search)}"
              oninput="handleNodeTreeSearch(this.value)" style="width:180px;">
            <select onchange="handleNodeTreeRoleFilter(this.value)">
              <option value="all" ${AppState.nodeTreeFilter.role === 'all' ? 'selected' : ''}>所有角色</option>
              <option value="planner" ${AppState.nodeTreeFilter.role === 'planner' ? 'selected' : ''}>计划方</option>
              <option value="backend" ${AppState.nodeTreeFilter.role === 'backend' ? 'selected' : ''}>后端</option>
              <option value="frontend" ${AppState.nodeTreeFilter.role === 'frontend' ? 'selected' : ''}>前端</option>
            </select>
            <select onchange="handleNodeTreeStatusFilter(this.value)">
              <option value="all" ${AppState.nodeTreeFilter.status === 'all' ? 'selected' : ''}>所有状态</option>
              <option value="completed" ${AppState.nodeTreeFilter.status === 'completed' ? 'selected' : ''}>已验收 (过去)</option>
              <option value="in_progress" ${AppState.nodeTreeFilter.status === 'in_progress' ? 'selected' : ''}>进行中 (现在)</option>
              <option value="pending" ${AppState.nodeTreeFilter.status === 'pending' ? 'selected' : ''}>未开始 (未来)</option>
            </select>
          </div>
        </div>

        <div class="tree-list">
          <div style="font-size:12px; font-weight:600; color:var(--text-muted); margin-bottom:4px;">
            📁 ${escapeHtml(proj.name)} > ${escapeHtml(proj.currentCycle)}
          </div>
          ${filteredNodes.map(node => `
            <div class="tree-node-item ${node.id === selectedNode.id ? 'selected' : ''}" onclick="selectNodeInTree('${node.id}')">
              <div style="display:flex; align-items:center; gap:10px;">
                <span class="badge badge-role-${node.roleColor}">${escapeHtml(node.roleName)}</span>
                <span style="font-family:var(--font-mono); font-size:12px; color:var(--text-muted);">${escapeHtml(node.id)}</span>
                <span style="font-weight:600; font-size:13px; color:var(--text-main);">${escapeHtml(node.title)}</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                ${node.status === 'completed' ? '<span class="badge badge-status-past">✓ 已验收</span>' :
                  node.status === 'in_progress' ? '<span class="badge badge-status-present">▶ 进行中</span>' :
                  '<span class="badge badge-status-future">⏳ 未开始</span>'}
                <span style="font-size:11px; color:var(--text-dim);">${escapeHtml(node.assignee)}</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>

      <!-- 右侧: 节点摘要抽屉 -->
      <div class="nodetree-drawer-pane">
        <div style="border-bottom:1px solid var(--border-light); padding-bottom:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="badge badge-role-${selectedNode.roleColor}">${escapeHtml(selectedNode.roleName)}</span>
            <span style="font-family:var(--font-mono); font-size:12px; color:var(--text-muted);">${escapeHtml(selectedNode.id)}</span>
          </div>
          <h2 style="font-size:15px; font-weight:600; margin-top:8px; color:var(--text-main); line-height:1.4;">
            ${escapeHtml(selectedNode.title)}
          </h2>
        </div>

        <div class="summary-field-list">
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
            <span class="field-name">工期时序:</span>
            <span class="field-value">${escapeHtml(selectedNode.timeline.planStart)} ~ ${escapeHtml(selectedNode.timeline.actualEnd || selectedNode.timeline.planEnd)}</span>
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
      </div>
    </div>
  `;
}


/* ========================================================
   P04: 节点详情 (Node Detail - 二级页面，支持返回保留现场)
   ======================================================== */
function renderNodeDetailView() {
  const proj = getProject();
  const node = proj.nodes.find(n => n.id === AppState.currentNodeId) || proj.nodes[0];

  return `
    <div class="view-node-detail">
      <!-- 顶部返回导航栏 -->
      <div style="display:flex; align-items:center; justify-content:space-between;">
        <button class="btn-secondary" onclick="returnToPreviousPage()">
          ← 返回 ${escapeHtml(AppState.previousPage === 'workbench' ? '工作台' : '节点树')} (保留浏览现场)
        </button>
        <div style="font-size:12px; color:var(--text-muted);">
          来源现场：已保留树状折叠、筛选条件及滚动进度
        </div>
      </div>

      <!-- 节点头部概览 -->
      <div class="detail-header-card">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="badge badge-role-${node.roleColor}">${escapeHtml(node.roleName)}</span>
              <span style="font-family:var(--font-mono); font-size:13px; color:var(--text-muted);">${escapeHtml(node.id)}</span>
              ${node.status === 'completed' ? '<span class="badge badge-status-past">✓ 已验收 (过去)</span>' :
                node.status === 'in_progress' ? '<span class="badge badge-status-present">▶ 进行中 (现在)</span>' :
                '<span class="badge badge-status-future">⏳ 未开始 (未来)</span>'}
            </div>
            <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">
              ${escapeHtml(node.title)}
            </h1>
          </div>
          <button class="btn-secondary" onclick="navigateTo('plans', { planId: '${node.relatedPlanId}' })">
            📖 查看所属计划书
          </button>
        </div>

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
            <span style="color:var(--text-muted);">工期时间:</span>
            <div style="font-weight:600; color:var(--text-main); margin-top:2px;">${escapeHtml(node.timeline.planStart)} 起</div>
          </div>
        </div>
      </div>

      <!-- 输入清单 (Input Specifications) -->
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
              </tr>
            </thead>
            <tbody>
              ${node.inputs.map(inp => `
                <tr>
                  <td><span class="badge badge-role-neutral">${escapeHtml(inp.type)}</span></td>
                  <td><strong>${escapeHtml(inp.title)}</strong></td>
                  <td><code style="font-size:11px;">${escapeHtml(inp.path)}</code></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<p style="color:var(--text-muted); font-size:12px;">暂无前置输入文档</p>'}
      </div>

      <!-- 产出与证据清单 (Outputs & Evidence) -->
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
                    <button class="btn-subtle" style="font-size:11px;" onclick="navigateTo('artifacts')">查看证据</button>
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


/* ========================================================
   P05: 工作计划 (Work Plans) 渲染
   ======================================================== */
function renderPlansView() {
  const proj = getProject();
  if (AppState.scenario === 'empty') {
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

      <!-- 右栏: Markdown 格式化阅读视图 -->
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

        <div class="markdown-rendered-view">
          <pre style="white-space:pre-wrap; font-family:inherit;">${escapeHtml(selectedPlan.contentMarkdown)}</pre>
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
   P06: 成品与证据 (Artifacts & Evidence) 渲染
   ======================================================== */
function renderArtifactsView() {
  const proj = getProject();
  const selectedArtifact = proj.artifacts.find(a => a.id === AppState.selectedArtifactId) || proj.artifacts[0];

  return `
    <div class="evidence-container">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">成品与证据 (只读审查)</h1>
          <p class="page-desc">工序交付文档、技术指标、日志转录与安装包哈希。只读不可更改，支持多格式预览。</p>
        </div>
        <div style="font-size:12px; color:var(--text-muted);">
          依 DEC-20261021-002: 后端证据纯文本化取证，无位图截图
        </div>
      </div>

      <!-- 证据表格 -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:16px; box-shadow:var(--shadow-sm);">
        <table class="data-table">
          <thead>
            <tr>
              <th>证据文件名称</th>
              <th>类型</th>
              <th>所属节点</th>
              <th>产出任职</th>
              <th>时间</th>
              <th>大小</th>
              <th>SHA-256 哈希</th>
              <th>预览</th>
            </tr>
          </thead>
          <tbody>
            ${proj.artifacts.map(art => `
              <tr class="${art.id === selectedArtifact.id ? 'selected' : ''}">
                <td><strong>${escapeHtml(art.title)}</strong></td>
                <td><span class="badge badge-role-neutral">${escapeHtml(art.typeName)}</span></td>
                <td>
                  <a href="javascript:void(0)" onclick="navigateTo('node-detail', { nodeId: '${art.nodeId}' })" style="color:#1B64B1; text-decoration:none;">
                    ${escapeHtml(art.nodeId)}
                  </a>
                </td>
                <td>${escapeHtml(art.author)}</td>
                <td>${escapeHtml(art.createdAt)}</td>
                <td>${escapeHtml(art.size)}</td>
                <td><code style="font-size:11px;">${escapeHtml(art.sha256.substring(0, 16))}...</code></td>
                <td>
                  <button class="btn-secondary" style="font-size:11px; padding:2px 8px;" onclick="previewArtifact('${art.id}')">
                    查看
                  </button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <!-- 选中证据预览区 -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:20px; box-shadow:var(--shadow-sm);">
        <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border-light); padding-bottom:12px;">
          <div>
            <h2 style="font-size:14px; font-weight:600;">内嵌预览: ${escapeHtml(selectedArtifact.title)}</h2>
            <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">
              SHA-256: <code>${escapeHtml(selectedArtifact.sha256)}</code>
            </div>
          </div>
          <button class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${selectedArtifact.nodeId}' })">
            跳转至所属工序节点 →
          </button>
        </div>

        <div style="margin-top:14px;">
          ${selectedArtifact.previewable ? `
            <pre style="background:#F8FAFC; border:1px solid var(--border-light); border-radius:4px; padding:14px; font-size:12px; font-family:var(--font-mono); white-space:pre-wrap; max-height:280px; overflow-y:auto;">${escapeHtml(selectedArtifact.previewContent)}</pre>
          ` : `
            <div style="padding:30px; text-align:center; background:#FFFBFB; border:1px dashed var(--border-subtle); border-radius:6px;">
              <div style="font-size:24px; margin-bottom:8px;">📦</div>
              <div style="font-weight:600; color:var(--text-main);">二进制格式不支持浏览器直接预览</div>
              <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">${escapeHtml(selectedArtifact.previewContent)}</div>
              <button class="btn-secondary" style="margin-top:12px;" onclick="alert('已模拟触发在操作系统资源管理器中定位文件')">在本地文件夹中查看</button>
            </div>
          `}
        </div>
      </div>
    </div>
  `;
}


/* ========================================================
   P07: Git 记录 (Git History - 只读) 渲染
   ======================================================== */
function renderGitView() {
  const proj = getProject();

  return `
    <div class="git-container">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">Git 提交记录 (只读审查)</h1>
          <p class="page-desc">查看分支提交时间轴。遵从用户 2026-10-21 指示：只读、不做 diff、无写操作入口。</p>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <label style="font-size:12px; color:var(--text-muted);">查看分支:</label>
          <select onchange="handleGitBranchChange(this.value)">
            <option value="c02-design-draft" ${AppState.gitBranch === 'c02-design-draft' ? 'selected' : ''}>c02-design-draft (当前草案)</option>
            <option value="main" ${AppState.gitBranch === 'main' ? 'selected' : ''}>main (主分支)</option>
            <option value="frontend/C01" ${AppState.gitBranch === 'frontend/C01' ? 'selected' : ''}>frontend/C01</option>
            <option value="backend/C01" ${AppState.gitBranch === 'backend/C01' ? 'selected' : ''}>backend/C01</option>
          </select>
        </div>
      </div>

      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:6px; padding:10px 14px; font-size:12px; color:var(--text-muted); display:flex; justify-content:space-between;">
        <span>仓库地址: <code>${escapeHtml(proj.repository)}</code></span>
        <span>本地工作树状态: <strong>纯净 (clean)</strong></span>
        <span>远端同步: <strong>已核对一致</strong></span>
      </div>

      <div class="git-commit-list">
        ${proj.gitCommits.map(c => `
          <div class="git-commit-card">
            <div style="display:flex; align-items:flex-start; gap:12px;">
              <code style="background:#F1F5F9; padding:2px 6px; border-radius:4px; font-size:12px; font-weight:600; color:#0F172A;">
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
        `).join('')}
      </div>

      <div style="text-align:center; padding:16px;">
        <button class="btn-secondary" onclick="alert('已模拟增量获取更早的历史提交记录')">加载更多完整历史提交...</button>
      </div>
    </div>
  `;
}


/* ========================================================
   P08: 原始记录 (Raw Records - 独立一级页) 渲染
   ======================================================== */
function renderRawRecordsView() {
  const proj = getProject();
  const pendingCount = proj.rawRecords.filter(r => r.status === 'pending').length;

  let recordsToShow = proj.rawRecords;
  if (AppState.rawRecordsTab === 'pending') {
    recordsToShow = proj.rawRecords.filter(r => r.status === 'pending');
  }

  if (AppState.rawRecordsSearch) {
    const q = AppState.rawRecordsSearch.toLowerCase();
    recordsToShow = recordsToShow.filter(r => r.content.toLowerCase().includes(q) || r.id.toLowerCase().includes(q));
  }

  return `
    <div style="display:flex; flex-direction:column; gap:16px;">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">原始事实记录 (独立一级页)</h1>
          <p class="page-desc">
            支撑工序节点输入与产出的事实记录。原始时间与内容只读不可改写，仅供确认归属与关联。
          </p>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <input type="search" placeholder="搜索记录内容..." value="${escapeHtml(AppState.rawRecordsSearch)}"
            oninput="handleRawRecordsSearch(this.value)" style="width:200px;">
        </div>
      </div>

      <!-- 页签切换: 全部 / 待核对 -->
      <div class="raw-records-tabs">
        <div class="raw-tab-btn ${AppState.rawRecordsTab === 'all' ? 'active' : ''}" onclick="setRawRecordsTab('all')">
          全部记录 (${proj.rawRecords.length})
        </div>
        <div class="raw-tab-btn ${AppState.rawRecordsTab === 'pending' ? 'active' : ''}" onclick="setRawRecordsTab('pending')">
          待核对归属 (${pendingCount})
          ${pendingCount > 0 ? `<span class="badge badge-status-pending" style="margin-left:4px;">${pendingCount}</span>` : ''}
        </div>
      </div>

      <!-- 记录列表表格 -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:16px; box-shadow:var(--shadow-sm);">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:130px;">记录编号</th>
              <th>来源工具与会话</th>
              <th>发生时间 (Asia/Shanghai)</th>
              <th>接收时间</th>
              <th>事件性质与内容</th>
              <th>归属节点</th>
              <th>状态</th>
              <th style="width:120px;">操作</th>
            </tr>
          </thead>
          <tbody>
            ${recordsToShow.map(rec => `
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
                <td>
                  ${rec.associatedNode === '待核对' ?
                    '<span class="badge badge-status-pending">待核对</span>' :
                    `<a href="javascript:void(0)" onclick="navigateTo('node-detail', { nodeId: '${rec.associatedNode}' })" style="color:#1B64B1; text-decoration:none; font-weight:600;">${escapeHtml(rec.associatedNode)}</a>`}
                </td>
                <td>
                  ${rec.status === 'confirmed' ?
                    '<span class="badge badge-status-success">✓ 已确认</span>' :
                    '<span class="badge badge-status-pending">⚠ 等你确认</span>'}
                </td>
                <td>
                  ${rec.status === 'pending' ? `
                    <button class="btn-primary" style="font-size:11px; padding:2px 8px;" onclick="confirmRecordAssignment('${rec.id}')">
                      确认归属
                    </button>
                  ` : `
                    <button class="btn-subtle" style="font-size:11px; padding:2px 8px;" onclick="reassignRecord('${rec.id}')">
                      修改归属
                    </button>
                  `}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}


/* ========================================================
   P09: 成员与分工 (Team & Roles - 独立一级页) 渲染
   ======================================================== */
function renderTeamView() {
  const proj = getProject();

  return `
    <div class="team-container">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">成员与分工 (独立一级页)</h1>
          <p class="page-desc">
            在岗执行者、模型规格与任职档案。红线：换人必须新建任职，不顶名、不改写历史。
          </p>
        </div>
        <button class="btn-primary" onclick="showNewAppointmentModal()">+ 登记新任职</button>
      </div>

      <!-- 红线规范告知卡 -->
      <div style="background:#F8FAFC; border:1px solid #CBD5E1; border-radius:6px; padding:12px 16px; font-size:12px; display:flex; justify-content:space-between; align-items:center;">
        <div>
          <strong>📋 智能体任职上报规则</strong>：
          开工前必须上报角色、智能体名称、模型版本与目标节点；换人必须新建独立任职工单，旧任职归档封存，不可合并与改名。
        </div>
      </div>

      <!-- 当前在岗成员卡片 -->
      <div>
        <h2 style="font-size:14px; font-weight:600; margin-bottom:10px; color:var(--text-main);">当前在岗人员 / 智能体</h2>
        <div class="active-roles-grid">
          ${proj.members.activeRoles.map(m => `
            <div class="role-card" style="border-left: 4px solid var(--role-${m.roleType || 'neutral'});">
              <div class="role-card-header">
                <div>
                  <span class="badge badge-role-${m.roleType || 'neutral'}">${escapeHtml(m.roleName)}</span>
                  <div class="role-assignee" style="margin-top:6px;">${escapeHtml(m.assignee)}</div>
                  <div class="role-model">模型: ${escapeHtml(m.model)}</div>
                </div>
                ${m.status === 'online' ? '<span class="badge badge-status-success">● 在岗</span>' :
                  m.status === 'warning' ? '<span class="badge badge-status-pending">⚠ 身份异常</span>' :
                  '<span class="badge badge-status-past">离线</span>'}
              </div>

              <div style="font-size:12px; color:var(--text-body); background:var(--bg-card-subtle); padding:8px; border-radius:4px;">
                <div><strong>负责职责</strong>: ${escapeHtml(m.scope)}</div>
                <div style="margin-top:4px;"><strong>当前执行</strong>: <code>${escapeHtml(m.currentNode)}</code></div>
                <div style="margin-top:4px; font-size:11px; color:var(--text-muted);">最近心跳: ${escapeHtml(m.lastHeartbeat)}</div>
              </div>

              <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px solid var(--border-light); padding-top:8px; font-size:11px;">
                <span style="color:${m.reportStatus === 'reported' ? 'var(--status-success)' : 'var(--status-pending)'};">
                  ${escapeHtml(m.reportStatusText)}
                </span>
                <button class="btn-subtle" style="font-size:11px;" onclick="endAppointmentPrompt('${m.id}')">结束此任职</button>
              </div>
            </div>
          `).join('')}
        </div>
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

        <div style="display:flex; flex-direction:column; gap:12px; margin-top:14px;">
          ${proj.members.history.map(h => `
            <div style="padding:12px; background:#F8FAFC; border:1px solid var(--border-light); border-radius:6px; font-size:12px;">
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
      </div>
    </div>
  `;
}


/* ========================================================
   P10: 设置 (Settings) 渲染
   ======================================================== */
function renderSettingsView() {
  const proj = getProject();

  return `
    <div class="settings-container">
      <div class="page-title-row">
        <div>
          <h1 class="page-title">系统与项目设置</h1>
          <p class="page-desc">项目基础登记、采集与工具关联状态、以及目录规范自动识别校验。</p>
        </div>
      </div>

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
            <label style="color:var(--text-muted); display:block; margin-bottom:4px;">当前执行周期</label>
            <input type="text" value="${escapeHtml(proj.settings.project.currentCycle)}" style="width:100%;" readonly>
          </div>
        </div>
      </div>

      <!-- 采集插件与工具联动 -->
      <div style="background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; padding:18px; box-shadow:var(--shadow-sm);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <h2 style="font-size:14px; font-weight:600;">监控插件与采集服务连接</h2>
          <span class="badge badge-status-success">● 探针 1ms</span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:12px; font-size:12px;">
          <div style="background:#F8FAFC; padding:10px; border-radius:4px;">
            <span style="color:var(--text-muted);">dsh 宿主插件</span>
            <div style="font-weight:600; margin-top:2px;">${escapeHtml(proj.settings.collector.dshPlugin)}</div>
          </div>
          <div style="background:#F8FAFC; padding:10px; border-radius:4px;">
            <span style="color:var(--text-muted);">接收端服务端口</span>
            <div style="font-weight:600; margin-top:2px;">127.0.0.1:${proj.settings.collector.port}</div>
          </div>
          <div style="background:#F8FAFC; padding:10px; border-radius:4px;">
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
          <button class="btn-secondary" onclick="alert('已重新触发本地目录实时扫描')">重新扫描目录</button>
        </div>

        <div style="margin-bottom:12px; font-size:12px; color:#1B64B1; background:#EFF8FF; padding:8px 12px; border-radius:4px;">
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


/* ========================================================
   交互事件与场景模拟
   ======================================================== */
function bindViewEvents() {
  // 绑定侧边导航点击
  document.querySelectorAll('.nav-item').forEach(el => {
    el.onclick = function() {
      const page = this.getAttribute('data-page');
      if (page) navigateTo(page);
    };
  });
}

function selectNodeInTree(nodeId) {
  AppState.currentNodeId = nodeId;
  renderNodeTreeView();
}

function handleNodeTreeRoleFilter(role) {
  AppState.nodeTreeFilter.role = role;
  renderNodeTreeView();
}

function handleNodeTreeStatusFilter(status) {
  AppState.nodeTreeFilter.status = status;
  renderNodeTreeView();
}

function handleNodeTreeSearch(val) {
  AppState.nodeTreeFilter.search = val;
  renderNodeTreeView();
}

function setRawRecordsTab(tab) {
  AppState.rawRecordsTab = tab;
  renderRawRecordsView();
}

function handleRawRecordsSearch(val) {
  AppState.rawRecordsSearch = val;
  renderRawRecordsView();
}

function selectPlan(planId) {
  AppState.selectedPlanId = planId;
  renderPlansView();
}

function previewArtifact(artId) {
  AppState.selectedArtifactId = artId;
  renderArtifactsView();
}

function handleGitBranchChange(branch) {
  AppState.gitBranch = branch;
  renderGitView();
}

function setScenario(scenarioKey) {
  AppState.scenario = scenarioKey;
  renderCurrentView();
}

// 模拟弹窗通用系统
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

function showRegisterProjectModal() {
  showModal({
    title: '新建项目空间登记',
    content: `
      <div>
        <label style="display:block; margin-bottom:4px; font-weight:600;">项目名称</label>
        <input type="text" id="new-proj-name" placeholder="如 my-cool-project" style="width:100%; margin-bottom:12px;">
        <label style="display:block; margin-bottom:4px; font-weight:600;">项目根目录绝对路径</label>
        <input type="text" id="new-proj-path" placeholder="如 D:/projects/my-cool-project" style="width:100%; margin-bottom:12px;">
        <label style="display:block; margin-bottom:4px; font-weight:600;">远程 Git 仓库 URL (选填)</label>
        <input type="text" id="new-proj-repo" placeholder="https://github.com/..." style="width:100%; margin-bottom:12px;">
      </div>
    `,
    confirmText: '完成登记并进入',
    onConfirm: () => {
      alert('已成功登记新项目！');
      navigateTo('workbench');
    }
  });
}

function showNewAppointmentModal() {
  showModal({
    title: '登记新任职 (红线：不可顶名，不改写历史)',
    content: `
      <div style="display:flex; flex-direction:column; gap:10px;">
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">角色分配</label>
          <select style="width:100%;"><option>前端施工</option><option>后端施工</option><option>计划方</option></select>
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">智能体名称</label>
          <input type="text" placeholder="如 反重力 / dsh" style="width:100%;">
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">使用模型版本</label>
          <input type="text" placeholder="如 Gemini 3.8 Flash" style="width:100%;">
        </div>
        <div>
          <label style="display:block; margin-bottom:4px; font-weight:600;">首个执行工序节点</label>
          <input type="text" placeholder="如 C02-UI-002" style="width:100%;">
        </div>
      </div>
    `,
    confirmText: '提交开工上报',
    onConfirm: () => {
      alert('开工上报成功！系统已交叉核对并生成新任职工单。');
      renderCurrentView();
    }
  });
}

function confirmRecordAssignment(recId) {
  const proj = getProject();
  const rec = proj.rawRecords.find(r => r.id === recId);
  if (rec) {
    rec.status = 'confirmed';
    rec.associatedNode = rec.suggestedNode || 'C02-UI-001';
    renderCurrentView();
  }
}

function reassignRecord(recId) {
  showModal({
    title: '修正记录归属工序',
    content: `
      <div>
        <p style="margin-bottom:8px;">为记录 <code>${recId}</code> 重新指定归属节点：</p>
        <select id="reassign-select" style="width:100%;">
          <option value="C02-UI-001">C02-UI-001 制作 9+1 页面草案</option>
          <option value="C02-PLN-001">C02-PLN-001 编制 C02 需求与架构</option>
          <option value="C01-BE-LINK-002">C01-BE-LINK-002 后端联动复跑</option>
        </select>
      </div>
    `,
    confirmText: '保存修正留痕',
    onConfirm: () => {
      const select = document.getElementById('reassign-select');
      const proj = getProject();
      const rec = proj.rawRecords.find(r => r.id === recId);
      if (rec && select) {
        rec.associatedNode = select.value;
        renderCurrentView();
      }
    }
  });
}

function simulateOpenFolder() {
  alert('已调用操作系统标准目录选择器，选定目录后系统将自动识别 .c01 规范或建立配置映射。');
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(() => {
    alert('已成功复制完整 SHA-256 到剪贴板：\n' + text);
  }).catch(() => {
    alert('完整 SHA-256：\n' + text);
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

// 页面加载就绪初始化
window.addEventListener('DOMContentLoaded', () => {
  // 解析 URL Hash 与 Query，支持直接直达某页与场景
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

  if (hash) {
    AppState.currentPage = hash;
  }

  updateSidebarProjectCard();
  updateTopBar();
  renderCurrentView();

  // 同步场景选择下拉框
  const scenarioSelect = document.querySelector('.scenario-select');
  if (scenarioSelect) scenarioSelect.value = AppState.scenario;
});
