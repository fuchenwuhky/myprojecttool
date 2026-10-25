/**
 * C02 前端完整页面结构预览扩展控制器 (structure-preview.js)
 * 在保留原 P01～P10 全部页面、P03 节点图/4级树、P04 详情返回、P08 原始记录的基础上，
 * 将本轮首页重点置顶、文档检索与预览中编辑、四类成员核对、设置来源健康及融入统一入口。
 * 遵循 DEC-20261024-004 与 STA-20261024-003 要求；单文件严格控制在 500 行以内。
 */

PAGE_TITLES['questions'] = '消息与业务问答';
PAGE_TITLES['workbench'] = '首页';
if (typeof MOCK_PROJECTS !== 'undefined' && MOCK_PROJECTS['proj-alpha']) {
  MOCK_PROJECTS['proj-alpha'].name = 'myprojecttool';
  MOCK_PROJECTS['proj-alpha'].currentCycle = '2026年度 / 第二周期 (C02)';
}

Object.assign(AppState, {
  planSearch: '',
  planEditMode: 'read',
  planDraftBuffers: {},
  selectedQuestionId: '',
  questionActiveStage: 6,
  questionReplyDraft: '',
  questionDecisionOption: '批准'
});

/** 同步侧边栏首页入口与项目卡片的当前页面无障碍属性。 */
function syncEntryAriaCurrent() {
  const homeEntry = document.getElementById('home-entry');
  if (homeEntry) {
    if (AppState.currentPage === 'workbench') homeEntry.setAttribute('aria-current', 'page');
    else homeEntry.removeAttribute('aria-current');
  }
  const projectCard = document.querySelector('.sidebar-project-card');
  if (projectCard) {
    if (AppState.currentPage === 'project-select') projectCard.setAttribute('aria-current', 'page');
    else projectCard.removeAttribute('aria-current');
  }
}

const origUpdateTopBar = window.updateTopBar;

/** 扩展顶栏更新逻辑，注入待核对角标与无障碍属性同步。 */
function updateTopBarExtension() {
  origUpdateTopBar();
  const proj = getProject();
  const pendingCountEl = document.getElementById('sidebar-pending-count');
  if (pendingCountEl && proj && Array.isArray(proj.rawRecords)) {
    let pendingCount = 0;
    for (const r of proj.rawRecords) if (r.status === 'pending') pendingCount += 1;
    pendingCountEl.textContent = String(pendingCount);
    pendingCountEl.style.display = pendingCount > 0 ? 'inline-block' : 'none';
  }
  if (window.syncQuestionBadge) window.syncQuestionBadge();
  syncEntryAriaCurrent();
}
window.updateTopBar = updateTopBarExtension;

const origSwitchProject = window.switchProject;

/** 扩展项目切换逻辑，清理计划书与问答搜索状态。 */
function switchProjectExtension(projectId) {
  if (projectId === 'proj-broken') {
    showModal({
      title: '项目读取失败',
      content: `<div class="notice-error" style="padding:12px;border-radius:6px;">
        <strong>找不到项目工作目录</strong>
        <p style="margin-top:6px;">路径 <code>E:/non-existent-drive/project</code> 不存在或当前无读取权限。</p>
        <p style="margin-top:4px;color:var(--text-muted);font-size:12px;">此错误不会影响已登记的其他项目，系统已保持当前项目不变，亦不会改动真实磁盘或文件。</p>
      </div>`,
      confirmText: '我知道了'
    });
    return;
  }
  AppState.planSearch = '';
  AppState.planEditMode = 'read';
  const qList = window.getProjectQuestions ? window.getProjectQuestions(projectId) : [];
  AppState.selectedQuestionId = qList.length > 0 ? qList[0].id : null;
  origSwitchProject(projectId);
  if (window.syncQuestionBadge) window.syncQuestionBadge();
}
window.switchProject = switchProjectExtension;

const origNavigateTo = window.navigateTo;

/** 扩展页面导航跳转逻辑，记录来源页面并同步高亮。 */
function navigateToExtension(pageId, options = {}) {
  if (pageId === 'questions' && AppState.currentPage !== 'questions') {
    AppState.previousPage = AppState.currentPage;
  }
  if (options.questionId) AppState.selectedQuestionId = options.questionId;
  origNavigateTo(pageId, options);
  syncEntryAriaCurrent();
}
window.navigateTo = navigateToExtension;

/** 渲染项目卡片单项。 */
function renderPreviewProjectCard(p, isCurrent) {
  const activeClass = isCurrent ? 'active-project' : '';
  return `<div class="project-select-card ${activeClass}" onclick="switchProject('${p.id}'); navigateTo('workbench');">
    <div class="project-card-top"><div><h2 class="project-card-title">${escapeHtml(p.name)}</h2><div class="project-card-path">${escapeHtml(p.rootPath)}</div></div></div>
    <div class="project-card-footer"><span>${escapeHtml(p.currentCycle)}</span><span>${escapeHtml(p.lastOpened)}</span></div>
  </div>`;
}

/** 扩展首屏项目选择页渲染。 */
function renderProjectSelectViewExtension() {
  const projKeys = Object.keys(MOCK_PROJECTS);
  if (AppState.scenario === 'empty' || projKeys.length === 0) {
    return `<div class="view-project-select">
      <div class="page-title-row"><h1 class="page-title">项目选择</h1><button type="button" class="btn-primary" onclick="showRegisterProjectModal()">登记新项目</button></div>
      <div class="empty-state-card"><h2>还没有项目</h2><div style="margin-top:12px;"><button type="button" class="btn-primary" onclick="showRegisterProjectModal()">登记新项目</button></div></div>
    </div>`;
  }
  const cards = [];
  for (const k of projKeys) {
    const p = MOCK_PROJECTS[k];
    const isCurrent = p.id === AppState.currentProjectId;
    cards.push(renderPreviewProjectCard(p, isCurrent));
  }
  const brokenCard = `<div class="project-select-card project-card-error" onclick="switchProject('proj-broken')">
    <div class="project-card-top"><div><h2 class="project-card-title">broken-path-project</h2><div class="project-card-path">E:/non-existent-drive/project</div></div></div>
    <div class="project-card-footer"><span style="color:var(--status-error);">目录不可读 · 找不到磁盘或无权限</span><span>查看原因</span></div>
  </div>`;

  return `<div class="view-project-select">
    <div class="page-title-row"><h1 class="page-title">项目选择</h1><button type="button" class="btn-primary" onclick="showRegisterProjectModal()">登记新项目</button></div>
    <div class="project-cards-grid">${cards.join('')}${brokenCard}</div>
  </div>`;
}
window.renderProjectSelectView = renderProjectSelectViewExtension;

/** 收集登记项目表单数据并持久化。 */
function handleRegisterProjectSubmit() {
  const name = document.getElementById('new-proj-name')?.value || 'new-project';
  const rootPath = document.getElementById('new-proj-path')?.value || 'D:/projects/new-project';
  const cycle = document.getElementById('new-proj-cycle')?.value || '2026年度 / 第一周期 (C01)';
  const repo = document.getElementById('new-proj-repo')?.value || '';
  const newId = `proj-${Date.now()}`;
  MOCK_PROJECTS[newId] = Object.assign({}, JSON.parse(JSON.stringify(MOCK_PROJECTS['proj-alpha'])), {
    id: newId, name, shortName: name.split('/').pop() || name, rootPath, repository: repo,
    currentCycle: cycle, cycleStructure: cycle, lastOpened: '刚刚', status: 'active'
  });
  switchProject(newId);
  navigateTo('workbench');
}

/** 扩展登记新项目模态弹窗对话框。 */
function showRegisterProjectModalExtension(initialData = {}) {
  const defaultName = initialData.name || 'sample-third-project';
  const defaultPath = initialData.path || 'D:/projects/sample-third-project';
  const defaultCycle = initialData.cycle || '2026年度 / 第一周期 (C01)';
  const defaultRepo = initialData.repo || `https://github.com/example/${defaultName}.git`;
  showModal({
    title: '登记新项目',
    content: `<div style="display:flex; flex-direction:column; gap:10px;">
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">项目名称</label><input type="text" id="new-proj-name" placeholder="如 my-cool-project" style="width:100%;" value="${escapeHtml(defaultName)}"></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">项目根目录路径</label>
        <div style="display:flex; gap:6px;"><input type="text" id="new-proj-path" placeholder="如 D:/projects/sample-third-project" style="flex:1;" value="${escapeHtml(defaultPath)}"><button type="button" class="btn-secondary" style="white-space:nowrap; padding:6px 12px; font-size:12px;" onclick="simulateOpenFolder()">选择文件夹...</button></div>
      </div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">当前周期</label><input type="text" id="new-proj-cycle" placeholder="如 2026年度 / 第一周期 (C01)" style="width:100%;" value="${escapeHtml(defaultCycle)}"></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">远程 Git 仓库 URL (选填)</label><input type="text" id="new-proj-repo" placeholder="https://github.com/..." style="width:100%;" value="${escapeHtml(defaultRepo)}"></div>
    </div>`,
    confirmText: '完成登记',
    onConfirm: handleRegisterProjectSubmit
  });
}
window.showRegisterProjectModal = showRegisterProjectModalExtension;

/** 扩展选择本地文件夹模拟器弹窗。 */
function simulateOpenFolderExtension() {
  showModal({
    title: '选择本地文件夹',
    content: `<div style="display:flex; flex-direction:column; gap:8px;">
      <div style="padding:10px; border:1px solid var(--border-light); border-radius:6px; cursor:pointer; background:var(--bg-card-subtle);" onclick="selectDemoFolder('D:/projects/sample-demo-tool', 'sample-demo-tool')"><strong>D:/projects/sample-demo-tool</strong><div style="font-size:11px; color:var(--text-muted); margin-top:2px;">包含 .c01 项目目录配置</div></div>
      <div style="padding:10px; border:1px solid var(--border-light); border-radius:6px; cursor:pointer; background:var(--bg-card-subtle);" onclick="selectDemoFolder('D:/projects/open-source-app', 'open-source-app')"><strong>D:/projects/open-source-app</strong><div style="font-size:11px; color:var(--text-muted); margin-top:2px;">本地工程文件夹</div></div>
    </div>`,
    cancelText: '取消',
    confirmText: '返回登记'
  });
}
window.simulateOpenFolder = simulateOpenFolderExtension;

/** 首页要处理的一条提醒。 */
function homeAttentionRow(title, meta, action, onclick) {
  return `<li class="home-row">
    <div class="home-row-main">
      <strong>${escapeHtml(title)}</strong>
      <span class="secondary-text">${escapeHtml(meta)}</span>
    </div>
    <button type="button" class="btn-subtle" onclick="${onclick}">${escapeHtml(action)}</button>
  </li>`;
}

/** 把仍带预览口吻的提醒收成日常说法。 */
function homeQuestionTitle(item) {
  if (item.kind === '阶段提醒' && /预览|演示/.test(item.title)) {
    return '页面已经排好，等你看一遍并说出要改的地方';
  }
  return item.title;
}

/** 寻找单角色最应关注的目标工序：优先正在做，无进行中时取该角色最近一道。 */
function findTargetRoleNode(proj, role) {
  for (const node of proj.nodes) {
    if (node.role === role && node.status === 'in_progress') return node;
  }
  for (let i = proj.nodes.length - 1; i >= 0; i -= 1) {
    if (proj.nodes[i].role === role) return proj.nodes[i];
  }
  return null;
}

/** 每个角色只留当前最该看的一条进展；角色名、状态、任务和执行者来自同一道工序。 */
function homeRoleRow(proj, role) {
  const current = findTargetRoleNode(proj, role);
  if (!current) return '';
  let statusText = '还没开始';
  if (current.status === 'completed') statusText = '已完成';
  else if (current.status === 'in_progress') statusText = '正在做';

  const roleName = current.roleName || role;
  return `<li class="home-row">
    <div class="home-row-main">
      <strong>${escapeHtml(roleName)} · ${statusText}</strong>
      <span class="secondary-text">${escapeHtml(current.title)} · ${escapeHtml(current.assignee)}</span>
    </div>
    <button type="button" class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${current.id}' })">打开</button>
  </li>`;
}

/** 提取未决业务问题提醒列表。 */
function extractQuestionReminders(questions) {
  const result = [];
  for (const item of questions) {
    if (item.status !== 'pending_answer' && item.status !== 'unread') continue;
    const who = String(item.roleName || '').split('·')[0].trim();
    const actionLabel = item.kind === '业务问题' ? '去答复' : '去看';
    result.push(homeAttentionRow(homeQuestionTitle(item), who, actionLabel, `navigateTo('questions', { questionId: '${item.id}' })`));
  }
  return result;
}

/** 收集首页置顶待办事项列表集合。 */
function buildHomeAttentionList(proj) {
  const questions = (window.getProjectQuestions ? window.getProjectQuestions(proj.id) : []);
  const attention = extractQuestionReminders(questions);

  const pendingRecords = [];
  for (const record of (proj.rawRecords || [])) if (record.status === 'pending') pendingRecords.push(record);
  if (pendingRecords.length > 0) {
    attention.push(homeAttentionRow(`${pendingRecords.length} 条记录还没确认属于哪个任务`, recordSummary(pendingRecords[0]), '去核对', `AppState.rawRecordsTab='pending'; navigateTo('raw-records')`));
  }
  if (proj.directoryCompliance && proj.directoryCompliance.pendingPaths > 0) {
    attention.push(homeAttentionRow(`${proj.directoryCompliance.pendingPaths} 个文件还没挂到任务上`, '目录检查', '去检查', `navigateTo('settings')`));
  }
  return attention;
}

/** 扩展首页看板视图渲染。 */
function renderWorkbenchViewExtension() {
  const proj = getProject();
  if (AppState.scenario === 'empty' || proj.nodes.length === 0) {
    return `<div class="home-board">
      <h1 class="page-title">首页</h1>
      <p class="secondary-text">这个项目还没有任务。</p>
      <button type="button" class="btn-primary" onclick="navigateTo('plans')">去工作计划</button>
    </div>`;
  }
  const attention = buildHomeAttentionList(proj);
  const distinctRoles = [];
  for (const node of proj.nodes) {
    if (!distinctRoles.includes(node.role)) distinctRoles.push(node.role);
  }
  const roleRows = [];
  for (const role of distinctRoles) roleRows.push(homeRoleRow(proj, role));
  const attentionHtml = attention.length ? `<ul class="home-list">${attention.join('')}</ul>` : '<p class="secondary-text">现在没有要你处理的事。</p>';

  return `<div class="home-board">
    <div class="workbench-header-strip">
      <div>
        <h1 class="page-title">首页</h1>
        <p class="page-desc">${escapeHtml(proj.shortName)} · ${escapeHtml(proj.currentCycle)}</p>
      </div>
      <span class="secondary-text">更新于 ${escapeHtml(shortDate(proj.collectorStatus.lastHeartbeat))}</span>
    </div>
    <section>
      <h2 class="block-title"><span>要你处理</span><span class="quiet-status">${attention.length} 件</span></h2>
      ${attentionHtml}
    </section>
    <section>
      <h2 class="block-title">各处进展</h2>
      <ul class="home-list">${roleRows.join('')}</ul>
      <button type="button" class="btn-subtle section-action" onclick="navigateTo('nodetree')">看全部工序</button>
    </section>
  </div>`;
}
window.renderWorkbenchView = renderWorkbenchViewExtension;
