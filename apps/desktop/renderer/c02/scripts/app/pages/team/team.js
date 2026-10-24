/**
 * P09 成员与分工：在岗任职、任职档案与登记入口；不伪造任职写操作。
 */

/** 渲染成员页：没有在岗任职时说明暂无，并保留历史档案区块。 */
function renderTeamView() {
  const proj = getProject();
  const members = proj.members || { activeRoles: [], history: [] };
  return `
    <div class="team-container">
      <div class="page-title-row">
        <div><h1 class="page-title">成员与分工</h1></div>
        <button class="btn-primary" onclick="showNewAppointmentModal()">+ 登记新任职</button>
      </div>
      <section>
        <h2 style="font-size:14px; font-weight:600; margin-bottom:10px; color:var(--text-main);">当前在岗人员 / 智能体</h2>
        ${renderActiveRoles(members.activeRoles)}
      </section>
      ${renderMemberHistory(members.history)}
    </div>
  `;
}

/** 在岗任职网格；为空时显示无任职说明。 */
function renderActiveRoles(activeRoles) {
  if (activeRoles.length === 0) {
    return `<div style="text-align:center; padding:40px; background:#FFFFFF; border:1px dashed var(--border-light); border-radius:8px; color:var(--text-muted); font-size:13px;">
      暂无在岗人员/智能体。可点击上方按钮登记首个在岗任职。
    </div>`;
  }
  return `<div class="active-roles-grid">${activeRoles.map(/** 渲染一张任职卡。 */ (member) => renderMemberCard(member)).join('')}</div>`;
}

/** 历史任职折叠区：逐条列出封存记录。 */
function renderMemberHistory(history) {
  return `
    <details class="member-history">
      <summary>过往任职 · ${history.length} 条</summary>
      ${history.length > 0 ? history.map(renderHistoryEntry).join('') : '<p class="secondary-text">暂无封存的任职历史档案。</p>'}
    </details>
  `;
}

/** 单条历史任职：人员、角色、周期、换任原因与档案字段。 */
function renderHistoryEntry(entry) {
  const completed = (entry.completedNodes || []).join('、') || '未记录';
  return `
    <article class="history-entry">
      <h3>${escapeHtml(entry.assignee || '未登记')} · ${escapeHtml(entry.roleName || '角色未登记')}</h3>
      <p class="secondary-text">${escapeHtml(entry.period || '周期未提供')}</p>
      <p>换任原因：${escapeHtml(entry.reason || '未提供')}</p>
      <details class="member-details"><summary>查看任职档案</summary><dl>
        <dt>任职编号</dt><dd>${escapeHtml(entry.id || '未提供')}</dd>
        <dt>模型</dt><dd>${escapeHtml(entry.model || '未提供')}</dd>
        <dt>完成工序</dt><dd>${escapeHtml(completed)}</dd>
      </dl></details>
    </article>
  `;
}

/** 结束任职入口：只说明真实写入所需的编号，不在前端改写内存或历史。 */
function endAppointmentPrompt(roleId) {
  const proj = getProject();
  const member = proj.members.activeRoles.find(/** 找目标任职。 */ (item) => item.id === roleId);
  if (!member) return;
  showModal({
    title: `结束任职: ${member.roleName || '角色未登记'} (${member.assignee || '未登记'})`,
    content: `
      <p style="margin-bottom:8px; font-size:13px;">确定要结束任职 <strong>${escapeHtml(member.id)}</strong> 吗？</p>
      <div style="padding:10px; background:var(--status-error-bg); border:1px solid var(--status-error-border); border-radius:6px; font-size:12px; color:var(--status-error);">
        结束后该任职档案立即封存，不可改名或顶替；后续开工必须新建独立任职工单。本页不直接改写历史档案。
      </div>
    `,
    confirmText: '关闭'
  });
}

/** 登记新任职：交给真实任职面板；面板未加载时如实说明。 */
function showNewAppointmentModal() {
  if (typeof c02OpenNewAssignment === 'function') {
    void c02OpenNewAssignment();
    return;
  }
  alertServiceUnavailable('登记新任职');
}
