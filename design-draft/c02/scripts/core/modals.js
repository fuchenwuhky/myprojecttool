/**
 * C02 前端页面草案 - 通用弹窗对话框与启动初始化控制器
 * 包含新建项目登记模态框、演示文件夹模拟器、通用弹窗与全局 DOM 事件监听。
 */

/** 生成新建工程登记表单的内部控件 HTML 字符串。 */
function renderRegisterProjectModalBody(data) {
  return `<div style="display:flex; flex-direction:column; gap:10px;">
    <div>
      <label style="display:block; margin-bottom:4px; font-weight:600;">项目名称</label>
      <input type="text" id="new-proj-name" placeholder="如 my-cool-project" style="width:100%;" value="${escapeHtml(data.name)}">
    </div>
    <div>
      <label style="display:block; margin-bottom:4px; font-weight:600;">项目根目录绝对路径</label>
      <div style="display:flex; gap:6px;">
        <input type="text" id="new-proj-path" placeholder="如 D:/projects/sample-third-project" style="flex:1;" value="${escapeHtml(data.path)}">
        <button class="btn-secondary" style="white-space:nowrap; padding:6px 12px; font-size:12px;" onclick="simulateOpenFolder()">浏览文件夹...</button>
      </div>
    </div>
    <div>
      <label style="display:block; margin-bottom:4px; font-weight:600;">周期结构 (A12: 补齐字段)</label>
      <input type="text" id="new-proj-cycle" placeholder="如 2026年度 / 第一周期 (C01)" style="width:100%;" value="${escapeHtml(data.cycle)}">
    </div>
    <div>
      <label style="display:block; margin-bottom:4px; font-weight:600;">远程 Git 仓库 URL (选填)</label>
      <input type="text" id="new-proj-repo" placeholder="https://github.com/..." style="width:100%;" value="${escapeHtml(data.repo)}">
    </div>
  </div>`;
}

/** 构造新建工程的初始数据模型对象。 */
function createNewProjectRecord(newId, options) {
  const { name, rootPath, cycle, repo } = options;
  const shortName = name.split('/').pop() || name;
  return {
    id: newId, name, shortName, rootPath, repository: repo, defaultBranch: 'main',
    currentCycle: cycle, cycleStructure: cycle, currentStage: '阶段 01: 初始搭建',
    lastOpened: '刚刚 (新建)', status: 'active',
    collectorStatus: { connected: false, pluginVersion: '未安装', port: 0, latencyMs: 0, lastHeartbeat: '新建' },
    directoryCompliance: { status: 'valid', scannedPaths: 5, validPaths: 5, pendingPaths: 0, noticeMessage: '新项目目录合规。' },
    cycles: [{ id: 'cycle-1', name: cycle, period: '2026-10-21 ~', status: 'in_progress', statusLabel: '进行中' }],
    stages: [{ id: 'new-st1', name: '阶段 01: 初始搭建', cycle, cycleId: 'cycle-1', period: '2026-10-21 ~', status: 'in_progress', statusLabel: '进行中', nodeIds: ['NEW-001'] }],
    nodes: [{
      id: 'NEW-001', title: '新建工程初始化', stageId: 'new-st1', stageName: '阶段 01: 初始搭建',
      role: 'frontend', roleName: '前端开发', roleColor: 'frontend', assignee: '当前用户',
      model: 'Gemini 3.8 Flash', appointmentId: 'ROL-NEW-01',
      timeline: { planStart: '2026-10-21', planEnd: '2026-10-22', actualStart: '刚刚', actualEnd: '进行中', progressPercent: 10 },
      status: 'in_progress', timeBucket: 'present', isCurrent: true,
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
      project: { name, directory: rootPath, gitRepo: repo, currentCycle: cycle, cycleStructure: cycle, storageType: '本地文件目录' },
      collector: { dshPlugin: '未安装', port: 0, serverPid: 0, mode: '未配置', autoRetry: '无' },
      directoryTemplate: { standardTree: [{ path: '.c01/project.json', desc: '项目定义', status: 'valid' }], configurableNote: '新项目目录映射' }
    }
  };
}

/** 收集表单输入并持久化至临时内存字典，随后自动切换至工作台。 */
function handleRegisterProjectConfirm() {
  const name = document.getElementById('new-proj-name')?.value || 'new-project';
  const rootPath = document.getElementById('new-proj-path')?.value || 'D:/projects/new-project';
  const cycle = document.getElementById('new-proj-cycle')?.value || '2026年度 / 第一周期 (C01)';
  const repo = document.getElementById('new-proj-repo')?.value || '';
  const newId = `proj-${Date.now()}`;
  MOCK_PROJECTS[newId] = createNewProjectRecord(newId, { name, rootPath, cycle, repo });
  switchProject(newId);
  navigateTo('workbench');
}

/** 弹出新建工程空间登记对话框。 */
function showRegisterProjectModal(initialData = {}) {
  const data = {
    name: initialData.name || 'sample-third-project',
    path: initialData.path || 'D:/projects/sample-third-project',
    cycle: initialData.cycle || '2026年度 / 第一周期 (C01)',
    repo: initialData.repo || (initialData.name ? `https://github.com/example/${initialData.name}.git` : 'https://github.com/example/sample-third-project.git')
  };
  showModal({
    title: '新建项目空间登记',
    content: renderRegisterProjectModalBody(data),
    confirmText: '完成登记并进入 (【演示】)',
    onConfirm: handleRegisterProjectConfirm
  });
}

/** 打开本地文件夹选择模拟器弹窗。 */
function simulateOpenFolder() {
  showModal({
    title: '【演示】选择本地工程文件夹',
    content: `<div>
      <p style="font-size:13px; margin-bottom:8px;">请选择欲载入的本地工程目录 (演示模拟):</p>
      <div style="display:flex; flex-direction:column; gap:8px;">
        <div style="padding:10px; border:1px solid var(--border-light); border-radius:6px; cursor:pointer; background:var(--bg-card-subtle);" onclick="selectDemoFolder('D:/projects/sample-demo-tool', 'sample-demo-tool')">
          <strong>D:/projects/sample-demo-tool</strong>
          <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">包含合规的 .c01 目录规范</div>
        </div>
        <div style="padding:10px; border:1px solid var(--border-light); border-radius:6px; cursor:pointer; background:var(--bg-card-subtle);" onclick="selectDemoFolder('D:/projects/open-source-app', 'open-source-app')">
          <strong>D:/projects/open-source-app</strong>
          <div style="font-size:11px; color:var(--text-muted); margin-top:2px;">开源前端应用，需初次映射</div>
        </div>
      </div>
      <div style="font-size:11px; color:var(--text-muted); margin-top:10px;">说明：点击条目模拟操作系统选定目录，不会改动真实磁盘或文件。</div>
    </div>`,
    cancelText: '取消',
    confirmText: '返回上一级'
  });
}

/** 选择模拟文件夹条目并将路径及名称回填至登记弹窗。 */
function selectDemoFolder(folderPath, folderName) {
  closeModal();
  showRegisterProjectModal({
    name: folderName,
    path: folderPath,
    cycle: '2026年度 / 第一周期 (C01)',
    repo: `https://github.com/example/${folderName}.git`
  });
}

/** 绑定侧边栏导航条目的点击跳转逻辑。 */
function bindViewEvents() {
  for (const el of document.querySelectorAll('.nav-item')) {
    el.onclick = /** 侧栏条目点击分发 */ function() {
      const page = this.getAttribute('data-page');
      if (page) navigateTo(page);
    };
  }
}

/** 切换工作计划列表中的当前选中计划书编号并触发视图刷新。 */
function selectPlan(planId) {
  AppState.selectedPlanId = planId;
  renderCurrentView();
}

/** 切换当前异常调试场景并同步更新浮动控制条选择器。 */
function setScenario(scenarioKey) {
  AppState.scenario = scenarioKey;
  renderCurrentView();
  const select = document.querySelector('.scenario-select');
  if (select) select.value = scenarioKey;
}

/** 展开或收起右下角场景调试浮动浮标条。 */
function toggleFloatingBar() {
  const bar = document.querySelector('.scenario-floating-bar');
  if (bar) bar.classList.toggle('collapsed');
}

/** 呈现全站统一标准模态弹窗对话框。 */
function showModal({ title, content, confirmText = '确定', cancelText = '取消', onConfirm }) {
  const modalContainer = document.getElementById('modal-container');
  if (!modalContainer) return;
  modalContainer.innerHTML = `<div class="modal-backdrop" onclick="closeModal(event)">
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
  document.getElementById('modal-confirm-btn').onclick = /** 弹窗确定回调 */ function() {
    if (onConfirm && onConfirm() === false) return;
    closeModal();
  };
}

/** 关闭并销毁当前处于展示状态的模态弹窗。 */
function closeModal(event) {
  const modalContainer = document.getElementById('modal-container');
  if (modalContainer) modalContainer.innerHTML = '';
}

/** 快捷跳转至项目选择首屏页面。 */
function switchProjectPrompt() {
  navigateTo('project-select');
}

/** 将指定字符串内容写入操作系统系统剪贴板。 */
function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(/** 复制成功 */ () => {
    alert(`已复制 SHA-256 到剪贴板：\n${text}`);
  }).catch(/** 复制降级 */ () => {
    alert(`SHA-256：\n${text}`);
  });
}

/** 对 HTML 敏感字符做安全转义处理。 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/** 读取 URL 查询参数并同步至初始全局状态。 */
function initUrlParams(urlParams, hash) {
  if (urlParams.has('scenario')) AppState.scenario = urlParams.get('scenario');
  if (urlParams.has('project')) AppState.currentProjectId = urlParams.get('project');
  if (urlParams.has('nodeId')) {
    AppState.currentNodeId = urlParams.get('nodeId');
    if (hash === 'nodetree') AppState.nodeTreeSelectedId = AppState.currentNodeId;
  }
  if (urlParams.has('hide_floating')) {
    AppState.hideFloating = urlParams.get('hide_floating') === 'true';
  }
  AppState.currentPage = hash || 'project-select';
}

/** 页面首次加载并解析完毕后的初始化总入口。 */
function initAppOnDOMContentLoaded() {
  const hash = window.location.hash.replace('#', '');
  const urlParams = new URLSearchParams(window.location.search);
  initUrlParams(urlParams, hash);
  if (AppState.hideFloating) {
    const floatingBar = document.querySelector('.scenario-floating-bar');
    if (floatingBar) floatingBar.style.display = 'none';
  }
  updateSidebarProjectCard();
  updateSidebarSelection();
  updateTopBar();
  renderCurrentView();
  const scenarioSelect = document.querySelector('.scenario-select');
  if (scenarioSelect) scenarioSelect.value = AppState.scenario;
}

window.addEventListener('DOMContentLoaded', initAppOnDOMContentLoaded);
