/**
 * C02 前端页面草案 - 团队成员与系统设置视图 (P09 & P10)
 * 包含在岗人员卡片、任职档案归档与新增开工上报、以及系统目录合规检查与采集端口配置。
 */

/** 渲染过往已封存的任职历史档案列表。 */
function renderMemberHistorySection(history) {
  if (!history.length) return '<p class="secondary-text">暂无封存的任职历史档案。</p>';
  const items = [];
  for (const h of history) {
    const nodesText = h.completedNodes?.join('、') || '无';
    items.push(`<article class="history-entry">
      <h3>${escapeHtml(h.assignee)} · ${escapeHtml(h.roleName)}</h3>
      <p class="secondary-text">${escapeHtml(h.period)}</p>
      <p>换任原因：${escapeHtml(h.reason)}</p>
      <details class="member-details"><summary>查看任职档案</summary><dl>
        <dt>任职编号</dt><dd>${escapeHtml(h.id)}</dd><dt>模型</dt><dd>${escapeHtml(h.model)}</dd>
        <dt>完成工序</dt><dd>${escapeHtml(nodesText)}</dd>
      </dl></details>
    </article>`);
  }
  return items.join('');
}

/** 渲染当前在岗人员或智能体卡片网格。 */
function renderActiveRolesSection(activeRoles, isNoPerm) {
  if (!activeRoles.length) {
    return `<div style="text-align:center; padding:40px; background:#FFFFFF; border:1px dashed var(--border-light); border-radius:8px; color:var(--text-muted); font-size:13px;">
      暂无在岗人员/智能体。可点击上方按钮登记首个在岗任职。
    </div>`;
  }
  const cards = [];
  for (const m of activeRoles) cards.push(renderMemberCard(m, isNoPerm));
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
      <p style="color:var(--text-muted); max-width:440px; margin:8px auto 20px auto; font-size:13px;">当前项目处于空态演示，尚未登记任何执行智能体或人员档案，请点击上方按钮登记开工任职。</p>
      <button class="btn-primary" onclick="setScenario('normal')">恢复示例成员</button>
    </div>
  </div>`;
}

/** 渲染成员与分工主视图 (P09)。 */
function renderTeamView() {
  if (AppState.scenario === 'empty') return renderTeamEmptyState();
  const proj = getProject();
  const isNoPerm = AppState.scenario === 'no_permission';
  const rolesHtml = renderActiveRolesSection(proj.members.activeRoles, isNoPerm);
  const historyHtml = renderMemberHistorySection(proj.members.history);
  const actionBtn = isNoPerm
    ? '<button class="btn-primary" disabled style="opacity:0.5; cursor:not-allowed;" title="只读保护状态，无法登记新任职">+ 登记新任职 (只读锁定)</button>'
    : '<button class="btn-primary" onclick="showNewAppointmentModal()">+ 登记新任职</button>';
  const noticeBar = isNoPerm
    ? '<div style="background:var(--status-error-bg); border:1px solid var(--status-error-border); border-radius:6px; padding:12px 16px; font-size:12px; color:var(--status-error); margin-bottom:12px; display:flex; align-items:center; gap:8px;"><span><strong>只读保护提示</strong>：当前项目处于只读权限或保护状态，不能新增、变更或注销智能体任职。</span></div>'
    : '';

  return `<div class="team-container">
    <div class="page-title-row"><div><h1 class="page-title">成员与分工</h1></div>${actionBtn}</div>
    ${noticeBar}
    <div><h2 style="font-size:14px; font-weight:600; margin-bottom:10px; color:var(--text-main);">当前在岗人员 / 智能体</h2>${rolesHtml}</div>
    <details class="member-history">
      <summary>过往任职 · ${proj.members.history.length} 条</summary>
      ${historyHtml}
    </details>
  </div>`;
}

/** 执行结束任职逻辑并将档案封存至历史。 */
function finalizeEndAppointment(role, proj) {
  role.status = 'offline';
  role.statusText = '已结束任职';
  role.reportStatusText = '任职已结束并归档';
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
  renderCurrentView();
}

/** 弹出结束智能体任职的不可撤销确认对话框。 */
function endAppointmentPrompt(roleId) {
  if (AppState.scenario === 'no_permission') {
    alert('当前为只读保护状态，无法变更或结束任职。');
    return;
  }
  const proj = getProject();
  let role = null;
  for (const r of proj.members.activeRoles) if (r.id === roleId) { role = r; break; }
  if (!role) return;

  showModal({
    title: `结束任职确认: ${role.roleName} (${role.assignee})`,
    content: `<div>
      <p style="margin-bottom:8px; font-size:13px;">确定要结束任职 <strong>${escapeHtml(role.id)}</strong> (${escapeHtml(role.assignee)}) 吗？</p>
      <div style="padding:10px; background:var(--status-error-bg); border:1px solid var(--status-error-border); border-radius:6px; font-size:12px; color:var(--status-error);">
        红线约束：结束后该任职档案将立即封存归档，不可再改名或顶替。后续开工必须新建独立任职工单。
      </div>
    </div>`,
    confirmText: '确认结束并归档',
    onConfirm: /** 确认结束任职 */ () => finalizeEndAppointment(role, proj)
  });
}

/** 提交新任职表单并更新项目成员字典。 */
function handleCreateAppointmentConfirm() {
  const proj = getProject();
  const type = document.getElementById('new-role-type')?.value || 'frontend';
  const assignee = document.getElementById('new-role-assignee')?.value || '新成员';
  const model = document.getElementById('new-role-model')?.value || '通用模型';
  const node = document.getElementById('new-role-node')?.value || 'C02-UI-002';
  let roleName = '计划方';
  if (type === 'frontend') roleName = '前端施工';
  else if (type === 'backend') roleName = '后端施工';

  proj.members.activeRoles.push({
    id: `ROL-${type.toUpperCase().substring(0, 3)}-${String(Date.now()).slice(-3)}`,
    roleName, roleType: type, assignee, model,
    scope: '负责接续工序的视觉实现与自检',
    lastHeartbeat: '刚刚', currentNode: node, currentNodeTitle: '新分配工序',
    status: 'online', statusText: '在岗执行中', reportStatus: 'reported',
    reportStatusText: '开工上报合规', startDate: '刚刚 (2026-10-21)'
  });
  renderCurrentView();
}

/** 弹出登记新在岗任职模态对话框。 */
function showNewAppointmentModal() {
  if (AppState.scenario === 'no_permission') {
    alert('当前为只读保护状态，无法登记新任职。');
    return;
  }
  showModal({
    title: '登记新任职 (红线：不可顶名，不改写历史)',
    content: `<div style="display:flex; flex-direction:column; gap:10px;">
      <div>
        <label style="display:block; margin-bottom:4px; font-weight:600;">角色分配</label>
        <select id="new-role-type" style="width:100%;">
          <option value="frontend">前端施工 (反重力)</option>
          <option value="backend">后端施工 (dsh)</option>
          <option value="planner">计划方 (Codex)</option>
        </select>
      </div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">智能体名称</label><input type="text" id="new-role-assignee" placeholder="如 反重力 / dsh" style="width:100%;" value="反重力"></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">使用模型版本</label><input type="text" id="new-role-model" placeholder="如 Gemini 3.8 Flash" style="width:100%;" value="Gemini 3.8 Flash"></div>
      <div><label style="display:block; margin-bottom:4px; font-weight:600;">首个执行工序节点</label><input type="text" id="new-role-node" placeholder="如 C02-UI-002" style="width:100%;" value="C02-UI-002"></div>
    </div>`,
    confirmText: '提交开工上报 (【演示】)',
    onConfirm: handleCreateAppointmentConfirm
  });
}

/** 渲染系统设置视图主骨架 (P10)。 */
function renderSettingsView() {
  const proj = getProject();
  const locked = AppState.scenario === 'no_permission';
  if (AppState.scenario === 'empty') {
    return `<div class="settings-container"><h1 class="page-title">系统设置</h1>
      <div class="empty-state-card"><h2>未检测到项目配置</h2>
        <button class="btn-primary" onclick="setScenario('normal')">恢复示例配置</button></div></div>`;
  }
  const project = proj.settings.project;
  const collector = proj.settings.collector;
  const connected = AppState.scenario !== 'offline' && proj.collectorStatus.connected;
  const portText = collector.port ? `127.0.0.1:${collector.port}` : '未配置';

  return `<div class="settings-container">
    <h1 class="page-title">系统设置</h1>
    ${locked ? '<div class="system-notice-bar notice-error">只读保护：无法修改设置或重新扫描目录。</div>' : ''}
    <section class="settings-section">
      <h2>当前项目</h2>
      <dl class="settings-fields">
        <div><dt>项目名称</dt><dd>${escapeHtml(project.name)}</dd></div>
        <div><dt>当前周期</dt><dd>${escapeHtml(project.cycleStructure || project.currentCycle)}</dd></div>
        <div><dt>本地目录</dt><dd>${escapeHtml(project.directory)}</dd></div>
        <div><dt>Git 仓库</dt><dd>${escapeHtml(project.gitRepo)}</dd></div>
      </dl>
    </section>
    <section class="settings-section">
      <div class="settings-heading"><h2>采集连接</h2>
        <span class="quiet-status ${connected ? '' : 'pending'}" id="settings-connection">${connected ? '● 已连接' : '○ 离线'}</span></div>
      <details class="settings-details"><summary>连接详情</summary>
        <dl class="settings-fields">
          <div><dt>宿主插件</dt><dd>${escapeHtml(collector.dshPlugin)}</dd></div>
          <div><dt>接收端口</dt><dd>${escapeHtml(portText)}</dd></div>
          <div><dt>重试策略</dt><dd>${escapeHtml(collector.autoRetry)}</dd></div>
          <div><dt>运行模式</dt><dd>${escapeHtml(collector.mode || '未提供')}</dd></div>
        </dl>
      </details>
    </section>
    ${renderDirectorySettings(proj.settings.directoryTemplate, locked)}
  </div>`;
}

/** 渲染目录规范校验与扫描结果面板。 */
function renderDirectorySettings(template, locked) {
  const warnings = [];
  const fullList = [];
  for (const row of template.standardTree) {
    if (row.status !== 'valid' || row.notice) {
      warnings.push(`<li><div><code>${escapeHtml(row.path)}</code><span>${escapeHtml(row.notice || '目录待核对')}</span></div><button class="text-link" onclick="navigateTo('raw-records')">去核对</button></li>`);
    }
    const stateClass = row.status === 'valid' ? '' : 'pending';
    const stateSymbol = row.status === 'valid' ? '✓' : '!';
    fullList.push(`<li><span class="directory-state ${stateClass}" aria-label="${row.status === 'valid' ? '正常' : '待核对'}">${stateSymbol}</span><code>${escapeHtml(row.path)}</code><span>${escapeHtml(row.desc)}</span></li>`);
  }
  const warningListHtml = warnings.length ? `<ul class="directory-warnings">${warnings.join('')}</ul>` : '<span class="quiet-status">✓ 目录正常</span>';

  return `<section class="settings-section">
    <div class="settings-heading"><h2>目录检查</h2>
      <button class="btn-secondary" onclick="simulateRescanDirectory()" ${locked ? 'disabled' : ''}>重新扫描目录（演示）</button></div>
    ${warningListHtml}
    <details class="settings-details"><summary>全部目录（${template.standardTree.length}）</summary>
      <div class="directory-legend" aria-label="图例"><span>✓ 正常</span><span>! 待核对</span></div>
      <ul class="directory-list">${fullList.join('')}</ul>
    </details>
  </section>`;
}

/** 弹出本地目录规范静态重扫描模拟进度对话框。 */
function simulateRescanDirectory() {
  if (AppState.scenario === 'no_permission') {
    alert('当前为只读保护状态，无法重新扫描目录。');
    return;
  }
  showModal({
    title: '【演示】目录规范实时扫描完成',
    content: `<div>
      <p style="font-size:13px;">已完成对本地目录规范的静态扫描模拟：</p>
      <ul style="margin:8px 0 8px 20px; font-size:12px; line-height:1.6;">
        <li><code>.c01/</code> 配置文件结构完整 (3/3)</li>
        <li><code>plans/</code> 计划书编号命名合规</li>
        <li><code>evidence/</code> 发现 1 个脱离节点的未关联证据，已同步列入待核对</li>
      </ul>
      <div style="font-size:11px; color:var(--text-muted);">说明：此为草案原型交互演示，未读取真实库。</div>
    </div>`,
    confirmText: '完成'
  });
}
