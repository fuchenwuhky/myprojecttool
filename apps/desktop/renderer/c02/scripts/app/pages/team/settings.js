/**
 * P10 系统设置：当前项目、采集连接与目录检查；扫描目录走真实接口。
 */

/** 渲染设置页：没有当前项目时显示空态，否则展示项目、采集与目录信息。 */
function renderSettingsView() {
  const proj = getProject();
  if (!proj.id) return renderSettingsEmpty();
  const settings = proj.settings || {};
  return `
    <div class="settings-container">
      <h1 class="page-title">系统设置</h1>
      ${renderProjectSettings(settings.project || {})}
      ${renderCollectorSettings(proj, settings.collector || {})}
      ${renderDirectorySettings(proj.directoryCompliance || {}, settings.directoryTemplate || {})}
    </div>
  `;
}

/** 设置页空态：尚未选择项目。 */
function renderSettingsEmpty() {
  return `
    <div class="settings-container">
      <h1 class="page-title">系统设置</h1>
      <div class="empty-state-card">
        <h2>未选择项目</h2>
        <p>请先在项目选择页登记或打开一个项目。</p>
        <button class="btn-primary" onclick="navigateTo('project-select')">去项目选择</button>
      </div>
    </div>
  `;
}

/** 当前项目字段：名称、周期、本地目录与 Git 仓库。 */
function renderProjectSettings(project) {
  return `
    <section class="settings-section">
      <h2>当前项目</h2>
      <dl class="settings-fields">
        <div><dt>项目名称</dt><dd>${escapeHtml(project.name || '未提供')}</dd></div>
        <div><dt>当前周期</dt><dd>${escapeHtml(project.cycleStructure || project.currentCycle || '未登记')}</dd></div>
        <div><dt>本地目录</dt><dd>${escapeHtml(project.directory || '未提供')}</dd></div>
        <div><dt>Git 仓库</dt><dd>${escapeHtml(project.gitRepo || '未检测到')}</dd></div>
      </dl>
    </section>
  `;
}

/** 采集状态文案：服务不提供采集器心跳，未知时如实写未提供。 */
function collectorStateLabel(proj) {
  const state = proj.collectorStatus || {};
  if (state.connected === null || state.connected === undefined) return '○ 未提供采集状态';
  const connected = AppState.scenario !== 'offline' && state.connected === true;
  return connected ? '● 已连接' : '○ 未连接';
}

/** 采集连接：状态文案与宿主插件、端口、重试策略、运行模式。 */
function renderCollectorSettings(proj, collector) {
  const connected = AppState.scenario !== 'offline' && (proj.collectorStatus || {}).connected === true;
  const port = collector.port ? `127.0.0.1:${collector.port}` : '未配置';
  return `
    <section class="settings-section">
      <div class="settings-heading"><h2>采集连接</h2>
        <span class="quiet-status ${connected ? '' : 'pending'}" id="settings-connection">${collectorStateLabel(proj)}</span></div>
      <details class="settings-details"><summary>连接详情</summary>
        <dl class="settings-fields">
          <div><dt>宿主插件</dt><dd>${escapeHtml(collector.dshPlugin || '未安装')}</dd></div>
          <div><dt>接收端口</dt><dd>${escapeHtml(port)}</dd></div>
          <div><dt>重试策略</dt><dd>${escapeHtml(collector.autoRetry || '未配置')}</dd></div>
          <div><dt>运行模式</dt><dd>${escapeHtml(collector.mode || '未提供')}</dd></div>
        </dl>
      </details>
    </section>
  `;
}

/** 目录检查：扫描结果摘要、待核对目录与完整目录清单。 */
function renderDirectorySettings(compliance, template) {
  const rows = template.standardTree || [];
  const warnings = rows.filter(/** 找出非正常目录。 */ (row) => row.status !== 'valid' || row.notice);
  return `
    <section class="settings-section">
      <div class="settings-heading"><h2>目录检查</h2>
        <button class="btn-secondary" onclick="rescanDirectory()">重新扫描目录</button></div>
      <p class="secondary-text">${escapeHtml(compliance.noticeMessage || '尚未扫描')}</p>
      ${renderDirectoryWarnings(warnings)}
      ${renderDirectoryList(rows)}
    </section>
  `;
}

/** 待核对目录列表；没有异常时显示目录正常。 */
function renderDirectoryWarnings(warnings) {
  if (warnings.length === 0) return '<span class="quiet-status">✓ 目录正常</span>';
  return `<ul class="directory-warnings">${warnings.map(/** 渲染一条告警。 */ (row) => `<li>
    <div><code>${escapeHtml(row.path)}</code><span>${escapeHtml(row.notice || '目录待核对')}</span></div>
    <button class="text-link" onclick="navigateTo('raw-records')">去核对</button></li>`).join('')}</ul>`;
}

/** 全部目录折叠清单：每行给出状态、路径与说明。 */
function renderDirectoryList(rows) {
  return `
    <details class="settings-details"><summary>全部目录（${rows.length}）</summary>
      <div class="directory-legend" aria-label="图例"><span>✓ 正常</span><span>! 待核对</span></div>
      <ul class="directory-list">${rows.map(/** 渲染一行目录。 */ (row) => `<li>
        <span class="directory-state ${row.status === 'valid' ? '' : 'pending'}" aria-label="${row.status === 'valid' ? '正常' : '待核对'}">${row.status === 'valid' ? '✓' : '!'}</span>
        <code>${escapeHtml(row.path)}</code><span>${escapeHtml(row.desc || '')}</span></li>`).join('')}</ul>
    </details>
  `;
}

/** 重新扫描目录：调用真实扫描后重新取数；失败时保留原页面并提示。 */
async function rescanDirectory() {
  if (!hasProjectBridge()) {
    alertServiceUnavailable('重新扫描目录');
    return;
  }
  const projectId = AppState.currentProjectId;
  if (!projectId) return;
  try {
    await window.myprojecttool.scanProject({ projectId });
    if (typeof c02ReloadProjectData === 'function') await c02ReloadProjectData();
    renderCurrentView();
  } catch {
    alert('扫描失败：无法读取项目目录，请检查路径与权限。');
  }
}
