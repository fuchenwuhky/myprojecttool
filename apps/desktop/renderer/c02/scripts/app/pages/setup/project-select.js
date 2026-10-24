/**
 * P01 项目选择：只展示已登记的真实项目；没有项目时给出空态与真实登记入口。
 */

/** 渲染项目选择页：按存储里的真实项目出卡片，没有项目就显示空态。 */
function renderProjectSelectView() {
  const projects = Object.values(C02_PROJECTS);
  return `
    <div class="view-project-select">
      <div class="page-title-row">
        <div><h1 class="page-title">项目选择</h1></div>
        <button class="btn-primary" onclick="showRegisterProjectModal()">+ 登记新项目</button>
      </div>
      ${projects.length > 0 ? renderProjectCards(projects) : renderProjectSelectEmpty()}
      ${renderProjectQuickActions()}
    </div>
  `;
}

/** 没有已登记项目时的空态；不提供示例项目或演示文件夹。 */
function renderProjectSelectEmpty() {
  return `
    <div class="empty-state-card">
      <h2>暂无登记项目</h2>
      <p>还没有登记任何本地工程目录。请点击上方“登记新项目”，或先打开本地文件夹完成登记。</p>
      <button class="btn-primary" onclick="showRegisterProjectModal()">登记新项目</button>
    </div>
  `;
}

/** 项目卡片网格；卡片顺序沿用存储顺序。 */
function renderProjectCards(projects) {
  return `<div class="project-cards-grid">${projects.map(renderProjectCard).join('')}</div>`;
}

/** 单张项目卡片：状态、名称、根目录、周期与登记时间。 */
function renderProjectCard(project) {
  const isCurrent = project.id === AppState.currentProjectId;
  const active = project.status === 'active';
  return `
    <div class="project-select-card ${isCurrent ? 'active-project' : ''}"
      onclick="switchProject('${escapeHtml(project.id)}'); navigateTo('workbench');">
      <div class="project-card-top">
        <div>
          <div class="badge ${active ? 'badge-status-success' : 'badge-status-past'}">
            ● ${active ? '当前项目' : '未打开'}
          </div>
          <h2 class="project-card-title" style="margin-top:6px;">${escapeHtml(project.name)}</h2>
          <div class="project-card-path">${escapeHtml(project.rootPath || '未提供目录')}</div>
        </div>
      </div>
      <div class="project-card-footer">
        <span>${escapeHtml(project.currentCycle || '未登记周期')}</span>
        <span>${escapeHtml(project.lastOpened || '登记时间未知')}</span>
      </div>
    </div>
  `;
}

/** 快捷操作：打开本地文件夹（登记流程）与手动登记；两者都走真实桥调用。 */
function renderProjectQuickActions() {
  return `
    <div class="project-quick-actions">
      <div class="action-box" onclick="openProjectFolder()">
        <div style="font-weight:600; color:var(--text-main);">打开本地文件夹</div>
      </div>
      <div class="action-box" onclick="showRegisterProjectModal()">
        <div style="font-weight:600; color:var(--text-main);">手动登记项目</div>
      </div>
    </div>
  `;
}

/** 判断渲染层是否拿到可用的本地桥；没有桥时只能如实提示未连接。 */
function hasProjectBridge() {
  return typeof window !== 'undefined' && window.myprojecttool !== undefined;
}

/** 未连接本地服务时的统一提示；不伪造登记结果。 */
function alertServiceUnavailable(action) {
  alert(`未连接本地服务，无法${action}。请先启动桌面端主程序。`);
}

/** 打开本地文件夹入口：有桥时打开真实登记面板，没有桥时如实提示。 */
function openProjectFolder() {
  if (!hasProjectBridge()) {
    alertServiceUnavailable('打开本地文件夹');
    return;
  }
  if (typeof c02OpenRegisterProject === 'function') {
    c02OpenRegisterProject();
    return;
  }
  showRegisterProjectModal();
}

/** 登记新项目入口：交给实时层读取名称与根目录并写入，禁止在前端伪造项目。 */
function showRegisterProjectModal() {
  if (!hasProjectBridge()) {
    alertServiceUnavailable('登记新项目');
    return;
  }
  if (typeof c02OpenRegisterProject === 'function') {
    c02OpenRegisterProject();
    return;
  }
  alert('登记入口尚未加载，请稍后重试。');
}
