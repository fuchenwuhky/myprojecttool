/* ==========================================================================
   myprojecttool - 视图渲染器 (scripts/render.js)
   - 包含工作计划、工作记录、项目设置、分工角色与工具关联等所有界面的安全渲染
   - 严格进行文本实体转义，防止 XSS
   ========================================================================== */
'use strict';
{
  const D = window.Draft;
  const byId = document.getElementById.bind(document);

  /** 转义显示文本，避免特殊字符被解释为 HTML。 */
  function escapeText(value) {
    if (value === null || value === undefined) return '';
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value).replace(/[&<>"']/g, ch => entities[ch]);
  }

  /** 返回统一矢量 SVG 图标。 */
  function icon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D.icons[name] || D.icons.document}</svg>`;
  }

  /** 为整个 DOM 树填充图标。 */
  function fillIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach(el => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  /** 将键值对转为安全的详情列表。 */
  function facts(entries) {
    return entries.map(([k, v]) => `<div><dt>${escapeText(k)}</dt><dd>${escapeText(v)}</dd></div>`).join('');
  }

  /* --------------------------------------------------------------------------
     1. 工作计划渲染
     -------------------------------------------------------------------------- */
  function stepMarkup(step) {
    const current = step.id === '2' ? 'current' : '';
    const expanded = D.state.expanded === step.id;
    return `<div class="step">
      <button class="step-button" data-step="${step.id}" aria-expanded="${expanded}" aria-controls="step-body-${step.id}">
        <span class="step-index ${current}">${step.id}</span>
        <span class="step-text"><span class="step-title">${escapeText(step.title)}</span><span class="step-subtitle">${escapeText(step.subtitle)}</span></span>
        <span class="step-status ${current}">${step.status}</span>${icon('chevron')}
      </button>
      <div class="step-body" id="step-body-${step.id}" ${expanded ? '' : 'hidden'}>
        <h3>要做什么</h3><p>${escapeText(step.task)}</p>
        <h3>怎样算做好</h3><p>${escapeText(step.target)}</p>
        <div class="step-links">
          <button class="text-button" data-action="plan">${icon('document')}查看计划</button>
          <button class="text-button" data-proof="${step.id}">${icon('folder')}查看证明说明</button>
        </div>
      </div></div>`;
  }

  function steps() {
    byId('steps-list').innerHTML = D.steps.map(stepMarkup).join('');
  }

  function recentMarkup(record) {
    return `<button class="recent-row" data-record="${record.id}">
      <span class="event-icon">${icon('history')}</span>
      <span>${escapeText(record.title)}<span class="recent-source">${escapeText(record.sourceLabel)}</span></span>
      <time>${record.time}</time></button>`;
  }

  function recent() {
    byId('recent-list').innerHTML = D.state.scenario === 'empty'
      ? '<p class="records-footnote">还没有工作记录。工具开始工作后，相关记录会出现在这里。</p>'
      : D.records.slice(0, 3).map(recentMarkup).join('');
  }

  /* --------------------------------------------------------------------------
     2. 工作记录渲染
     -------------------------------------------------------------------------- */
  function filteredRecords() {
    if (D.state.scenario === 'empty') return [];
    const query = (byId('record-search')?.value || '').trim().toLowerCase();
    const source = byId('source-filter')?.value || 'all';
    const stage = byId('stage-filter')?.value || 'all';
    return D.records.filter(r => {
      const inTab = D.state.tab === 'all' || !r.stage;
      const inSource = source === 'all' || r.source === source;
      const inStage = stage === 'all' || (r.stage || 'none') === stage;
      const inQuery = `${r.title} ${r.summary} ${r.sourceLabel}`.toLowerCase().includes(query);
      return inTab && inSource && inStage && inQuery;
    });
  }

  function recordMarkup(r) {
    const stage = r.stage ? `第 ${r.stage} 步` : '等你确认';
    return `<button class="record-row" data-record="${r.id}">
      <span class="record-main"><strong>${escapeText(r.title)}</strong><small>${escapeText(r.sourceLabel)} · ${escapeText(r.summary)}</small></span>
      <span class="record-stage ${r.stage ? '' : 'pending'}">${stage}</span>
      <span class="record-kind">${r.kind}</span><time class="record-time">${r.time}</time></button>`;
  }

  function records() {
    const matches = filteredRecords();
    const empty = D.state.scenario === 'empty';
    const pending = empty ? 0 : D.records.filter(r => !r.stage).length;
    const clearedPending = D.state.tab === 'pending' && pending === 0 && !empty;
    byId('records-list').innerHTML = matches.map(recordMarkup).join('');
    byId('results-count').textContent = `${matches.length} 条记录`;
    byId('all-count').textContent = empty ? '0' : D.records.length;
    byId('tab-pending-count').textContent = pending;
    byId('pending-count').textContent = pending;
    byId('pending-count').hidden = pending === 0;
    byId('empty-records').hidden = matches.length > 0;
    byId('clear-filters').hidden = empty;
    byId('clear-filters').textContent = clearedPending ? '查看全部记录' : '清除筛选';
    byId('empty-title').textContent = empty ? '还没有工作记录' : (clearedPending ? '暂时没有需要确认的记录' : '没有符合条件的记录');
    byId('empty-description').textContent = empty ? '工具开始工作后，相关记录会出现在这里。' : (clearedPending ? '记录都已确认所属步骤，可以回到全部记录查看。' : '可以换个关键词，或清除筛选后查看全部记录。');
  }

  function detail(record) {
    byId('detail-title').textContent = record.title;
    byId('detail-summary').textContent = record.summary;
    byId('detail-facts').innerHTML = facts([
      ['记录来源', record.sourceLabel],
      ['所属步骤', record.stage ? `第 ${record.stage} 步` : '等你确认'],
      ['记录方式', record.kind],
      ['发生时间', `10 月 15 日 ${record.time}`],
      ['收到时间', `10 月 15 日 ${record.received}`],
      ['完成判断', '本条记录不代表验收通过']
    ]);
    byId('technical-facts').innerHTML = facts([
      ['记录编号', record.id],
      ['会话编号', 'sess-20261013-004'],
      ['数据来源', '内置示例，未连接后台'],
      ['关联依据', record.linked ? '本次预览中手动选择' : '示例预置，不是实际授权']
    ]);
    byId('binding-panel').hidden = Boolean(record.stage);
    byId('bind-stage').value = '';
    byId('bind-button').disabled = true;
    document.querySelector('.technical-details').open = false;
  }

  function plan() {
    const version = byId('plan-version').value;
    const content = D.plans[version];
    byId('document-title').textContent = `第一周期计划 · ${version}`;
    byId('history-notice').hidden = version !== 'v0.1';
    byId('document-mode').textContent = D.state.raw ? '返回阅读' : '查看原文';
    byId('document-mode').setAttribute('aria-pressed', String(D.state.raw));
    byId('document-content').innerHTML = D.state.raw
      ? `<pre>${escapeText(content)}</pre>`
      : content.split('\n').map(l => {
          if (l.startsWith('# ')) return '';
          if (l.startsWith('## ')) return `<h3>${escapeText(l.slice(3))}</h3>`;
          return l ? `<p>${escapeText(l)}</p>` : '';
        }).join('');
  }

  /* --------------------------------------------------------------------------
     3. 项目文件夹渲染 (setup-page)
     -------------------------------------------------------------------------- */
  function setup() {
    const unconfigured = D.state.scenario === 'unconfigured';
    byId('proj-id').value = unconfigured ? '' : D.project.id;
    byId('proj-name').value = unconfigured ? '' : D.project.name;
    byId('proj-dir').value = unconfigured ? '' : D.project.dirHandle;
    byId('proj-remote').value = unconfigured ? '' : D.project.remoteBackup;
    byId('proj-internal').value = unconfigured ? '' : D.project.remoteInternal;
    byId('proj-revision').textContent = unconfigured ? '未生成' : String(D.project.revision);

    // 各种状态专属提示
    byId('setup-notice-unconfigured').hidden = !unconfigured;
    byId('setup-notice-conflict').hidden = D.state.scenario !== 'conflict';
    byId('setup-notice-saving').hidden = D.state.scenario !== 'saving';
    byId('setup-notice-denied').hidden = D.state.scenario !== 'permission_denied';
  }

  /* --------------------------------------------------------------------------
     4. 成员与分工渲染 (roles-page)
     -------------------------------------------------------------------------- */
  function roleCardMarkup(role) {
    const selected = D.state.selectedRole === role.id ? 'selected' : '';
    const badgeClass = role.status === '启用中' ? 'success' : (role.status === '待开工' ? 'warning' : '');
    return `<div class="role-card ${selected}" data-role="${role.id}">
      <div class="role-info">
        <div class="role-name-row">
          <strong>${escapeText(role.name)}</strong>
          <span class="role-id">${role.id}</span>
        </div>
        <div class="role-duty">${escapeText(role.duty)}</div>
      </div>
      <div class="role-status-cell">
        <span class="tag-badge ${badgeClass}"><span class="small-dot"></span>${role.status}</span>
      </div>
      <div class="role-assignee-box">
        <span>当前承担：<strong>${escapeText(role.assignee)}</strong></span>
        <span>工作目录：<code>${escapeText(role.workspace)}</code></span>
      </div>
      <div class="role-actions">
        <button class="button outline" data-action="edit-role" data-id="${role.id}">${icon('edit')}更名</button>
        <button class="button subtle role-toggle-btn" data-action="toggle-role" data-id="${role.id}">${role.status === '已停用' ? '启用' : '停用'}</button>
        <button class="button primary" data-action="assign-role" data-id="${role.id}">调整安排</button>
      </div>
    </div>`;
  }

  function roles() {
    byId('role-list').innerHTML = D.roles.map(roleCardMarkup).join('');
    // 渲染选中的详细卡片
    const current = D.roles.find(r => r.id === D.state.selectedRole) || D.roles[0];
    byId('selected-role-name').textContent = `${current.name} (${current.id})`;
    byId('role-facts').innerHTML = facts([
      ['职责范围', current.duty],
      ['承担主体', current.assignee],
      ['工作目录', current.workspace],
      ['有效范围', current.scope],
      ['历史说明', current.history]
    ]);
  }

  /* --------------------------------------------------------------------------
     5. 工具关联渲染 (sources-page)
     -------------------------------------------------------------------------- */
  function toolCardMarkup(t) {
    const badgeClass = t.statusClass === 'success' ? 'success' : (t.statusClass === 'warning' ? 'warning' : 'danger');
    return `<div class="source-card">
      <div class="source-card-head">
        <strong>${escapeText(t.name)}</strong>
        <span class="tag-badge ${badgeClass}"><span class="small-dot"></span>${t.statusText}</span>
      </div>
      <p>${escapeText(t.note)}</p>
      <div class="source-meta-item"><span>连接依据</span><span>${escapeText(t.verifyBasis)}</span></div>
      <div class="source-meta-item"><span>当前会话</span><span>${escapeText(t.session)}</span></div>
      <div class="source-meta-item"><span>运行目录</span><span>${escapeText(t.path)}</span></div>
    </div>`;
  }

  function tools() {
    byId('source-list').innerHTML = D.tools.map(toolCardMarkup).join('');
    updateBindPreview();
  }

  function updateBindPreview() {
    const session = byId('bind-source-session')?.value || 'sess-20261013-004';
    const stage = byId('bind-target-stage')?.value || '2';
    const role = byId('bind-target-role')?.value || '后端开发 (dsh)';
    const preview = byId('bind-preview-text');
    if (preview) {
      preview.textContent = `即将关联：工具会话 [${session}] ➔ 第 ${stage} 步 ➔ 承担者 [${role}]。关联操作将打上“手动关联”标识，不修改历史记录。`;
    }
  }

  D.render = {
    byId, escapeText, icon, fillIcons, facts,
    steps, recent, records, detail, plan,
    setup, roles, tools, updateBindPreview
  };
}
