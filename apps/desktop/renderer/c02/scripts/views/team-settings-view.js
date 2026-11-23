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

/** 登记或替换任职的入口；无 edit 能力时不显示可写按钮，只说明原因。 */
function renderAppointmentEntry() {
  if (!c02HasCapability('edit')) {
    return '<span class="secondary-text">当前入口没有登记或替换任职的权限，不显示可写入口</span>';
  }
  return '<button class="btn-primary" onclick="showNewAppointmentModal()">+ 登记新任职</button>';
}

/** 渲染成员空态占位区块。 */
function renderTeamEmptyState() {
  return `<div class="team-container">
    <div class="page-title-row">
      <div><h1 class="page-title">成员与分工</h1></div>
      ${renderAppointmentEntry()}
    </div>
    <div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px; box-shadow:var(--shadow-sm);">
      <h2 style="font-size:18px; color:var(--text-main);">暂无在岗成员与任职</h2>
      <p style="color:var(--text-muted); max-width:440px; margin:8px auto 20px auto; font-size:13px;">当前项目还没有登记任何执行智能体或人员任职。</p>
    </div>
  </div>`;
}

/** 渲染成员与分工主视图 (P09)。 */
function renderTeamView() {
  if (AppState.scenario === 'empty') return renderTeamEmptyState();
  const proj = getProject();
  const rolesHtml = renderActiveRolesSection(proj.members.activeRoles);

  return `<div class="team-container">
    <div class="page-title-row"><div><h1 class="page-title">成员与分工</h1></div>${renderAppointmentEntry()}</div>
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

/** 标准角色全集列表，包含新标准与未知角色。 */
const C02_STANDARD_ROLE_ITEMS = [
  { id: 'role-global', name: '总体计划负责人' },
  { id: 'role-pm', name: '阶段计划编制' },
  { id: 'role-doc', name: '文档治理' },
  { id: 'role-qa', name: '独立验收' },
  { id: 'role-handoff', name: '集成与交接' },
  { id: 'role-owner', name: '需求方与最终决定者' },
  { id: 'role-fe', name: '前端视觉设计' },
  { id: 'role-be', name: '后端施工' },
  { id: 'role-bridge', name: '前后端衔接施工' },
  { id: 'role-self-test', name: '施工自测' },
  { id: 'role-unknown', name: '未知角色' }
];

/** 渲染新任职角色下拉选项。 */
function renderRoleOptionHtml(options) {
  const seen = new Set();
  const rows = ['<option value="">请选择角色</option>'];
  for (const role of (options || [])) {
    if (!seen.has(role.name)) {
      seen.add(role.name);
      rows.push(`<option value="${escapeHtml(role.id)}">${escapeHtml(role.name)}</option>`);
    }
  }
  for (const item of C02_STANDARD_ROLE_ITEMS) {
    if (!seen.has(item.name)) {
      seen.add(item.name);
      rows.push(`<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`);
    }
  }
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
    title: '登记新任职',
    content: `<div style="display:flex; flex-direction:column; gap:10px;">
      <p class="form-hint" style="color:var(--text-muted); font-size:12px; margin:0 0 4px 0;">规则说明：不可顶名，不改写历史任职记录。</p>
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

/** 来源许可状态中文：未取得文本就写未知，不冒认已授权。 */
const C02_LICENSE_LABELS = { declared: '已声明许可', unknown: '未取得许可文本' };
/** 连接状态中文；停用单独列出，不与撤回混写。 */
const C02_CONNECTION_LABELS = { unconfigured: '未配置', unverified: '未验证', observable: '可观察',
  unavailable: '不可用', disabled: '已停用', unknown: '未知' };
/** 逐工具能力状态中文；未验证不等于可用。 */
const C02_CAPABILITY_LABELS = { unknown: '未知', unverified: '未验证', verified: '已验证', unsupported: '明确不支持' };

/** 来源显示名：工具名带版本；空字段写未提供，不拼造名称。 */
function c02SourceName(source) {
  const name = String(source.toolName || '未命名来源');
  return source.toolVersion ? `${name} ${source.toolVersion}` : name;
}

/** 来源类空表行；表空时写明没有来源，不留空表。 */
function renderSourceEmptyRow(columns, text) {
  return `<tr><td colspan="${columns}" class="table-empty">${escapeHtml(text)}</td></tr>`;
}

/** 块一：来源与许可，逐来源给出许可原文与服务登记的许可状态。 */
function renderSourceLicenseBlock(sources) {
  const rows = sources.length ? sources.map(/** 逐来源给出许可原文。 */ (s) =>
    `<tr><td>${escapeHtml(c02SourceName(s))}</td><td>${escapeHtml(s.license || '未登记许可文字')}</td>
      <td>${escapeHtml(C02_LICENSE_LABELS[s.licenseStatus] || String(s.licenseStatus || '未知'))}</td></tr>`).join('')
    : renderSourceEmptyRow(3, '本项目还没有登记来源');
  return `<div class="settings-sub-section" style="margin-top:16px;"><h3 style="font-size:13px; font-weight:600; margin-bottom:8px;">来源与许可</h3>
    <div class="table-responsive"><table class="data-table">
      <thead><tr><th>来源</th><th>许可</th><th>许可状态</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

/** 块二：启用与撤回状态，逐来源给出是否撤回采集、连接状态与最近成功时间。 */
function renderSourceRevocationBlock(sources) {
  const rows = sources.length ? sources.map(/** 逐来源给出启用与撤回。 */ (s) => {
    const state = s.enabled ? '启用中' : '已停用（撤回采集）';
    const connection = C02_CONNECTION_LABELS[s.connectionState] || String(s.connectionState || '未知');
    return `<tr><td>${escapeHtml(c02SourceName(s))}</td><td>${escapeHtml(state)}</td>
      <td>${escapeHtml(connection)}</td><td>${escapeHtml(s.lastSuccessAt ? shortDate(s.lastSuccessAt) : '无成功记录')}</td></tr>`;
  }).join('') : renderSourceEmptyRow(4, '本项目还没有登记来源');
  return `<div class="settings-sub-section" style="margin-top:16px;"><h3 style="font-size:13px; font-weight:600; margin-bottom:8px;">启用与撤回</h3>
    <div class="table-responsive"><table class="data-table">
      <thead><tr><th>来源</th><th>启用状态</th><th>连接状态</th><th>最近成功</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

/** 块三：工具格式，逐来源给出日志／入口格式与入口种类；未登记写未登记。 */
function renderSourceFormatBlock(sources) {
  const rows = sources.length ? sources.map(/** 逐来源给出格式。 */ (s) => {
    const format = s.format && s.format !== 'unknown' ? s.format : '未登记格式';
    return `<tr><td>${escapeHtml(c02SourceName(s))}</td><td>${escapeHtml(format)}</td>
      <td>${escapeHtml(s.entryKind || '未登记入口种类')}</td></tr>`;
  }).join('') : renderSourceEmptyRow(3, '本项目还没有登记来源');
  return `<div class="settings-sub-section" style="margin-top:16px;"><h3 style="font-size:13px; font-weight:600; margin-bottom:8px;">工具格式</h3>
    <div class="table-responsive"><table class="data-table">
      <thead><tr><th>来源</th><th>格式</th><th>入口种类</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

/** 块四：逐工具能力，四类能力分别列出服务登记的验证状态。 */
function renderSourceCapabilityBlock(sources) {
  const label = /** 能力状态转中文。 */ (state) => C02_CAPABILITY_LABELS[state] || String(state || '未知');
  const rows = sources.length ? sources.map(/** 逐来源列出四项能力。 */ (s) => {
    const c = s.capabilities || {};
    return `<tr><td>${escapeHtml(c02SourceName(s))}</td><td>${escapeHtml(label(c.eventIdentity))}</td>
      <td>${escapeHtml(label(c.stageRecognition))}</td><td>${escapeHtml(label(c.backfill))}</td>
      <td>${escapeHtml(label(c.fieldSummary))}</td></tr>`;
  }).join('') : renderSourceEmptyRow(5, '本项目还没有登记来源');
  return `<div class="settings-sub-section" style="margin-top:16px;"><h3 style="font-size:13px; font-weight:600; margin-bottom:8px;">逐工具能力</h3>
    <div class="table-responsive"><table class="data-table">
      <thead><tr><th>来源</th><th>事件身份</th><th>阶段识别</th><th>回填</th><th>字段摘要</th></tr></thead>
      <tbody>${rows}</tbody></table></div></div>`;
}

/** 块五：扫描账本，显示服务端最近一次项目结构批次的汇总与前 20 条逐项结果。 */
function renderScanLedgerBlock(row) {
  const batch = row.scanBatch;
  if (!batch) return `<div class="settings-sub-section" style="margin-top:16px;"><h3 style="font-size:13px; font-weight:600; margin-bottom:8px;">扫描账本</h3>
    <p class="secondary-text">本项目还没有项目结构扫描批次；点上方「重新扫描并读取」会先扫描再读取账本，不用空表冒充结果。</p></div>`;
  const counts = `发现 ${batch.discovered} · 支持 ${batch.supported} · 成功 ${batch.succeeded} · 重复 ${batch.duplicates}`
    + ` · 更新 ${batch.updated} · 拒绝 ${batch.rejected} · 失败 ${batch.failed} · 缺失 ${batch.missing}`;
  const shown = row.scanEntries.slice(0, 20);
  const rows = shown.length ? shown.map(/** 逐项结果行。 */ (e) =>
    `<tr><td><code>${escapeHtml(e.itemRef)}</code></td><td>${escapeHtml(e.label || '未登记标签')}</td>
      <td>${escapeHtml(e.category)}</td><td>${escapeHtml(e.reason || '—')}</td></tr>`).join('')
    : renderSourceEmptyRow(4, '该批次没有逐项结果');
  return `<div class="settings-sub-section" style="margin-top:16px;"><h3 style="font-size:13px; font-weight:600; margin-bottom:8px;">扫描账本</h3>
    <p class="secondary-text">批次 ${escapeHtml(batch.id)} · ${escapeHtml(batch.status)} · 开始 ${escapeHtml(shortDate(batch.startedAt))} · ${escapeHtml(counts)}</p>
    <p class="secondary-text">显示前 ${shown.length} / 共 ${row.scanEntries.length} 条；内容读自服务端扫描账本。</p>
    <div class="table-responsive"><table class="data-table">
      <thead><tr><th>条目</th><th>标签</th><th>类别</th><th>原因</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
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
  const sources = proj.sources || [];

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
        <div><dt>采集工具</dt><dd>已登记 ${sources.length} 个，状态均为等待验证或已配置</dd></div>
      </dl>
      ${renderSourceLicenseBlock(sources)}
      ${renderSourceRevocationBlock(sources)}
      ${renderSourceFormatBlock(sources)}
      ${renderSourceCapabilityBlock(sources)}
    </section>
    ${renderDirectorySettings(proj.settings.directoryTemplate, proj)}
  </div>`;
}

/** 渲染单行目录检查项。 */
function renderSingleDirectoryRow(row) {
  const isValid = row.status === 'valid' && !row.notice;
  const stateClass = isValid ? '' : 'pending';
  const stateSymbol = isValid ? '✓' : '!';
  const stateLabel = isValid ? '正常' : '待核对';
  const descText = isValid ? escapeHtml(row.desc) : `${escapeHtml(row.desc)} · ${escapeHtml(row.notice || '目录待核对')}`;
  const actionBtn = isValid ? '' : '<button class="text-link" onclick="navigateTo(\'raw-records\')" style="white-space:nowrap;">去核对</button>';
  return `<li><span class="directory-state ${stateClass}" aria-label="${stateLabel}">${stateSymbol}</span><code>${escapeHtml(row.path)}</code><div style="display:flex; justify-content:space-between; align-items:center; gap:8px; min-width:0;"><span>${descText}</span>${actionBtn}</div></li>`;
}

/** 渲染目录规范校验与扫描结果面板。 */
function renderDirectorySettings(template, proj) {
  const fullList = (template?.standardTree || []).map(renderSingleDirectoryRow);
  const listHtml = fullList.length ? fullList.join('') : '<li class="secondary-text">还没有目录检查结果。</li>';
  const ledgerHtml = proj ? renderScanLedgerBlock(proj) : '';
  return `<section class="settings-section">
    <div class="settings-heading"><h2>目录检查</h2>
      <button class="btn-secondary" onclick="rescanDirectory()">重新扫描并读取</button></div>
    <div class="directory-legend" aria-label="图例"><span>✓ 正常</span><span>! 待核对</span></div>
    <ul class="directory-list">${listHtml}</ul>
    ${ledgerHtml}
  </section>`;
}

/** 构造目录账本结果条目列表；数字取自账本条目，不再现扫描。 */
function buildDirectoryScanReport(proj) {
  const tree = proj?.settings?.directoryTemplate?.standardTree || [];
  const total = tree.length;
  const pendingItems = [];
  for (const item of tree) {
    if (item.status !== 'valid') pendingItems.push(item);
  }
  const validCount = total - pendingItems.length;
  const lines = [];
  lines.push(`<li>账本共 ${total} 项路径，其中 ${validCount} 项规范正常</li>`);
  for (const item of pendingItems) {
    lines.push(`<li><code>${escapeHtml(item.path)}</code> ${escapeHtml(item.notice || '待核对')}</li>`);
  }
  return `<ul style="margin:8px 0 8px 20px; font-size:12px; line-height:1.6;">${lines.join('')}</ul>`;
}

/** 把服务返回的失败原文逐项列出：编号、说明、影响、可否重试与下一步照录，不改写也不吞掉。 */
function scanFailureContent(result) {
  const rows = [
    ['错误编号', result.error],
    ['说明', result.message],
    ['影响', result.impact],
    ['可否重试', result.retryable === true ? '可重试' : result.retryable === false ? '不可重试' : '未提供'],
    ['下一步', result.nextStep]
  ];
  const items = rows.map(/** 逐项列出原文。 */ ([label, value]) =>
    `<li>${label}：<code>${escapeHtml(value === undefined || value === null ? '未提供' : String(value))}</code></li>`).join('');
  return `<div><p style="font-size:13px;">扫描没有成功，以下为服务返回原文：</p>
    <ul style="margin:8px 0 8px 20px; font-size:12px; line-height:1.6;">${items}</ul></div>`;
}

/** 扫描成功后给出本次批次编号、检查与问题条数，再附刚读回的账本条目。 */
function scanSuccessContent(data, proj) {
  const checks = Array.isArray(data.checks) ? data.checks : [];
  const issues = Array.isArray(data.issues) ? data.issues : [];
  const issueItems = issues.length
    ? issues.map(/** 逐条列出本次问题。 */ (issue) => `<li><code>${escapeHtml(String(issue))}</code></li>`).join('')
    : '<li>没有发现问题</li>';
  return `<div>
    <p style="font-size:13px;">已调用服务扫描项目根 <code>.c01</code> 与证据目录，结果写入扫描账本，随后重新读取账本。</p>
    <p style="font-size:13px;">本次批次：<code>${escapeHtml(String(data.batchId || '未返回批次编号'))}</code>；
      检查 ${checks.length} 项，问题 ${issues.length} 项。</p>
    <ul style="margin:8px 0 8px 20px; font-size:12px; line-height:1.6;">${issueItems}</ul>
    <p style="font-size:13px;">账本读回：</p>
    ${buildDirectoryScanReport(proj)}
  </div>`;
}

/** 先调既有 project.scan 把扫描写进账本，成功后再读账本重绘；失败按服务原文展示，不伪造成功。 */
async function rescanDirectory() {
  const bridge = c02Bridge();
  const projectId = AppState.currentProjectId;
  if (!bridge || !projectId) {
    showModal({ title: '无法扫描', content: '<p style="font-size:13px;">本地服务未连接或没有当前项目，没有发起扫描。</p>', confirmText: '完成' });
    return;
  }
  let result = null;
  try {
    result = await bridge.scanProject({ projectId });
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    showModal({ title: '扫描失败（调用异常）', content: scanFailureContent({ error: '调用异常', message }), confirmText: '完成' });
    return;
  }
  if (!result || result.ok !== true) {
    showModal({ title: '扫描失败（服务原文）', content: scanFailureContent(result || {}), confirmText: '完成' });
    return;
  }
  await LiveRows.refreshCompliance();
  renderCurrentView();
  showModal({ title: '扫描完成（账本已刷新）', content: scanSuccessContent(result.data || {}, getProject()), confirmText: '完成' });
}
window.rescanDirectory = rescanDirectory;

if (typeof window !== 'undefined') {
  window.renderTeamView = renderTeamView;
  window.renderSettingsView = renderSettingsView;
}
