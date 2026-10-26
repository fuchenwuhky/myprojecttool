/**
 * C02 生产渲染层 - 团队成员与系统设置视图 (P09 & P10)
 * 成员卡读真实任职，登记/结束任职经本地服务写入；设置页展示真实目录检查与连接状态。
 */

/** 渲染当前在岗人员或智能体卡片网格。 */
function renderActiveRolesSection(activeRoles) {
  if (!activeRoles.length) {
    return `<div style="text-align:center; padding:40px; background:#FFFFFF; border:1px dashed var(--border-light); border-radius:8px; color:var(--text-muted); font-size:13px;">
      暂无在岗人员或智能体。可点击上方按钮登记首个在岗任职。
    </div>`;
  }
  const cards = [];
  for (const m of activeRoles) cards.push(renderMemberCard(m, false));
  return `<div class="active-roles-grid">${cards.join('')}</div>`;
}

/** 渲染成员空态占位区块。 */
function renderTeamEmptyState() {
  return `<div class="team-container">
    <div class="page-title-row">
      <div><h1 class="page-title">成员与分工</h1></div>
      <button class="btn-primary" onclick="showNewAppointmentModal()">+ 登记新任职</button>
    </div>
    <div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; box-shadow:var(--shadow-sm);">
      <h2 style="font-size:18px; color:var(--text-main);">暂无在岗成员与任职</h2>
      <p style="color:var(--text-muted); max-width:440px; margin:8px auto 20px auto; font-size:13px;">当前项目还没有登记任何执行智能体或人员任职。可点击上方按钮登记开工任职。</p>
    </div>
  </div>`;
}

/** 渲染成员与分工主视图 (P09)。 */
function renderTeamView() {
  if (AppState.scenario === 'empty') return renderTeamEmptyState();
  const proj = getProject();
  const rolesHtml = renderActiveRolesSection(proj.members.activeRoles);

  return `<div class="team-container">
    <div class="page-title-row"><div><h1 class="page-title">成员与分工</h1></div><button class="btn-primary" onclick="showNewAppointmentModal()">+ 登记新任职</button></div>
    <div><h2 style="font-size:14px; font-weight:600; margin-bottom:10px; color:var(--text-main);">当前在岗人员 / 智能体</h2>${rolesHtml}</div>
  </div>`;
}

/** 弹出结束智能体任职的不可撤销确认对话框。 */
function endAppointmentPrompt(roleId) {
  const proj = getProject();
  let role = null;
  for (const r of proj.members.activeRoles) if (r.id === roleId) { role = r; break; }
  if (!role) return;

  showModal({
    title: `结束任职确认: ${role.roleName} (${role.assignee})`,
    content: `<div>
      <p style="margin-bottom:8px; font-size:13px;">确定要结束任职 <strong>${escapeHtml(role.id)}</strong> (${escapeHtml(role.assignee)}) 吗？</p>
      <div style="padding:10px; background:var(--status-error-bg); border:1px solid var(--status-error-border); border-radius:6px; font-size:12px; color:var(--status-error);">
        结束后该任职记录立即封存，不可改名或顶替。后续开工必须新建独立任职。
      </div>
      <div id="end-role-error" class="secondary-text" style="color:var(--status-error);"></div>
    </div>`,
    confirmText: '确认结束并归档',
    onConfirm: /** 提交结束任职并等待服务端确认 */ async () => {
      const error = await c02EndAssignment(role.id, '用户确认结束任职，正常交接封存');
      if (error) {
        const box = document.getElementById('end-role-error');
        if (box) box.textContent = `未能结束任职：${error}`;
        return false;
      }
      renderCurrentView();
    }
  });
}

/** 渲染新任职角色下拉选项。 */
function renderRoleOptionHtml(options) {
  const rows = ['<option value="">请选择角色</option>'];
  for (const role of options) rows.push(`<option value="${escapeHtml(role.id)}">${escapeHtml(role.name)}</option>`);
  return rows.join('');
}

/** 渲染新任职所属任务下拉选项。 */
function renderTaskOptionHtml(nodes) {
  const rows = ['<option value="">请选择任务</option>'];
  for (const node of nodes) rows.push(`<option value="${escapeHtml(node.id)}">${escapeHtml(node.title)}</option>`);
  return rows.join('');
}

/** 读表单文本值并去掉首尾空白；缺字段按空串处理。 */
function readAppointmentField(id) {
  return String(document.getElementById(id)?.value || '').trim();
}

/** 组装新任职提交内容；工具、模型等空项写明未提供，不冒填。 */
function appointmentPayload(taskId, roleId, assignee) {
  return {
    taskId, roleId, assignee,
    tool: readAppointmentField('new-role-tool') || '未提供',
    model: readAppointmentField('new-role-model') || '未取得可核验标识',
    environment: readAppointmentField('new-role-env') || '未提供',
    scope: readAppointmentField('new-role-scope') || '未填写范围',
    grantedBasis: readAppointmentField('new-role-basis') || '未填写授权依据'
  };
}

/** 收集新任职表单并提交本地服务；失败时保留弹窗并显示原因。 */
async function handleCreateAppointmentConfirm() {
  const taskId = readAppointmentField('new-role-task');
  const roleId = readAppointmentField('new-role-role');
  const assignee = readAppointmentField('new-role-assignee');
  if (!taskId || !roleId || !assignee) {
    const box = document.getElementById('new-role-error');
    if (box) box.textContent = '请选择角色与任务，并填写执行者名称。';
    return false;
  }
  const error = await c02SaveAssignment(appointmentPayload(taskId, roleId, assignee));
  if (error) {
    const box = document.getElementById('new-role-error');
    if (box) box.textContent = `未能登记任职：${error}`;
    return false;
  }
  renderCurrentView();
}

/** 弹出登记新在岗任职模态对话框。 */
function showNewAppointmentModal() {
  const proj = getProject();
  const roleOptions = proj.roleOptions || [];
  if (roleOptions.length === 0) {
    showModal({
      title: '登记新任职',
      content: '<p style="font-size:13px;">当前项目还没有角色，请先在服务端登记角色后再建立任职。</p>',
      confirmText: '知道了'
    });
    return;
  }
  showModal({
    title: '登记新任职（不可顶名，不改写历史）',
    content: `<div style="display:flex; flex-direction:column; gap:10px;">
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">角色</label>
        <select id="new-role-role" style="width:100%;">${renderRoleOptionHtml(roleOptions)}</select></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">执行任务</label>
        <select id="new-role-task" style="width:100%;">${renderTaskOptionHtml(proj.nodes)}</select></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">执行者名称</label><input type="text" id="new-role-assignee" placeholder="如 反重力 / dsh" style="width:100%;" value=""></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">工具</label><input type="text" id="new-role-tool" placeholder="如 Qoder Desktop" style="width:100%;" value=""></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">模型（未核验就写未取得可核验标识）</label><input type="text" id="new-role-model" placeholder="未取得可核验标识" style="width:100%;" value=""></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">运行环境</label><input type="text" id="new-role-env" placeholder="如 Windows 本机" style="width:100%;" value=""></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">负责范围</label><input type="text" id="new-role-scope" placeholder="如 本任务后端范围" style="width:100%;" value=""></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">授权依据</label><input type="text" id="new-role-basis" placeholder="如 某决定编号" style="width:100%;" value=""></div>
      <div id="new-role-error" class="secondary-text" style="color:var(--status-error);"></div>
    </div>`,
    confirmText: '提交开工上报',
    onConfirm: handleCreateAppointmentConfirm
  });
}

/** 渲染系统设置视图主骨架 (P10)。 */
function renderSettingsView() {
  const proj = getProject();
  if (AppState.scenario === 'empty') {
    return `<div class="settings-container"><h1 class="page-title">系统设置</h1>
      <div class="empty-state-card"><h2>还没有项目</h2><p>登记一个项目后可查看目录检查与连接状态。</p></div></div>`;
  }
  const project = proj.settings.project;
  const collector = proj.settings.collector;
  const connected = AppState.scenario !== 'offline' && proj.collectorStatus.connected;
  const portText = collector.port ? `127.0.0.1:${collector.port}` : '未配置';

  return `<div class="settings-container">
    <h1 class="page-title">系统设置</h1>
    <section class="settings-section">
      <h2>当前项目</h2>
      <dl class="settings-fields">
        <div><dt>项目名称</dt><dd>${escapeHtml(project.name)}</dd></div>
        <div><dt>当前周期</dt><dd>${escapeHtml(project.cycleStructure || project.currentCycle)}</dd></div>
        <div><dt>本地目录</dt><dd>${escapeHtml(project.directory)}</dd></div>
        <div><dt>Git 仓库</dt><dd>${escapeHtml(project.gitRepo || '未登记')}</dd></div>
      </dl>
    </section>
    <section class="settings-section">
      <div class="settings-heading"><h2>采集连接</h2>
        <span class="quiet-status ${connected ? '' : 'pending'}" id="settings-connection">${connected ? '● 已连接' : '○ 离线'}</span></div>
      <dl class="settings-fields">
        <div><dt>宿主插件</dt><dd>${escapeHtml(collector.dshPlugin)}</dd></div>
        <div><dt>接收端口</dt><dd>${escapeHtml(portText)}</dd></div>
        <div><dt>重试策略</dt><dd>${escapeHtml(collector.autoRetry)}</dd></div>
        <div><dt>运行模式</dt><dd>${escapeHtml(collector.mode || '未提供')}</dd></div>
        <div><dt>采集工具</dt><dd>dsh / Qoder / Codex / 反重力：等待验证（尚无通路证明）</dd></div>
      </dl>
    </section>
    ${renderDirectorySettings(proj.settings.directoryTemplate)}
  </div>`;
}

/** 渲染目录规范校验与扫描结果面板。 */
function renderDirectorySettings(template) {
  const fullList = [];
  for (const row of template.standardTree) {
    const isValid = row.status === 'valid' && !row.notice;
    const stateClass = isValid ? '' : 'pending';
    const stateSymbol = isValid ? '✓' : '!';
    const stateLabel = isValid ? '正常' : '待核对';
    const descText = isValid ? escapeHtml(row.desc) : `${escapeHtml(row.desc)} · ${escapeHtml(row.notice || '目录待核对')}`;
    const actionBtn = isValid ? '' : '<button class="text-link" onclick="navigateTo(\'raw-records\')" style="white-space:nowrap;">去核对</button>';
    fullList.push(`<li><span class="directory-state ${stateClass}" aria-label="${stateLabel}">${stateSymbol}</span><code>${escapeHtml(row.path)}</code><div style="display:flex; justify-content:space-between; align-items:center; gap:8px; min-width:0;"><span>${descText}</span>${actionBtn}</div></li>`);
  }
  const listHtml = fullList.length ? fullList.join('') : '<li class="secondary-text">还没有目录检查结果。</li>';

  return `<section class="settings-section">
    <div class="settings-heading"><h2>目录检查</h2>
      <button class="btn-secondary" onclick="rescanDirectory()">重新扫描目录</button></div>
    <div class="directory-legend" aria-label="图例"><span>✓ 正常</span><span>! 待核对</span></div>
    <ul class="directory-list">${listHtml}</ul>
  </section>`;
}

/** 构造本地目录检查结果条目列表。 */
function buildDirectoryScanReport(proj) {
  const tree = proj?.settings?.directoryTemplate?.standardTree || [];
  const total = tree.length;
  const pendingItems = [];
  for (const item of tree) {
    if (item.status !== 'valid') pendingItems.push(item);
  }
  const validCount = total - pendingItems.length;
  const lines = [];
  lines.push(`<li>共检查 ${total} 项路径，其中 ${validCount} 项规范正常</li>`);
  for (const item of pendingItems) {
    lines.push(`<li><code>${escapeHtml(item.path)}</code> ${escapeHtml(item.notice || '待核对')}</li>`);
  }
  return `<ul style="margin:8px 0 8px 20px; font-size:12px; line-height:1.6;">${lines.join('')}</ul>`;
}

/** 重新扫描当前项目目录并展示真实检查结果。 */
async function rescanDirectory() {
  await LiveRows.refreshCompliance();
  renderCurrentView();
  const proj = getProject();
  showModal({
    title: '目录检查结果',
    content: `<div>
      <p style="font-size:13px;">已按当前项目目录重新检查：</p>
      ${buildDirectoryScanReport(proj)}
    </div>`,
    confirmText: '完成'
  });
}
window.rescanDirectory = rescanDirectory;

if (typeof window !== 'undefined') {
  window.renderTeamView = renderTeamView;
  window.renderSettingsView = renderSettingsView;
}
