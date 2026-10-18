/* ==========================================================================
   myprojecttool - 视图渲染器 (scripts/render.js)
   - 包含工作计划、工作记录、项目设置、分工角色与工具关联等所有界面的安全渲染
   - 严格进行文本实体转义，防止 XSS
   ========================================================================== */
'use strict';
{
  const D = window.Draft;
  const byId = document.getElementById.bind(document);

  /**
   * 将特殊字符转义为 HTML 字符实体。
   * @param {string} ch 匹配到的特殊字符
   * @returns {string} 实体字符串
   */
  function escapeChar(ch) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return entities[ch] || ch;
  }

  /**
   * 转义显示文本，避免特殊字符被解释为 HTML。
   * @param {unknown} value 待转义原始值
   * @returns {string} 安全转义文本
   */
  function escapeText(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, escapeChar);
  }

  /**
   * 返回统一矢量 SVG 图标。
   * @param {string} name 图标名称
   * @returns {string} SVG 片段
   */
  function icon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D.icons[name] || D.icons.document}</svg>`;
  }

  /**
   * 为单个 DOM 元素填充矢量图标。
   * @param {Element} el 包含 data-icon 的 DOM 元素
   */
  function fillSingleIcon(el) {
    el.innerHTML = icon(el.dataset.icon);
  }

  /**
   * 为整个 DOM 树批量填充矢量图标。
   * @param {Element} [root=document] 根容器
   */
  function fillIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach(fillSingleIcon);
  }

  /**
   * 格式化单条事实元组。
   * @param {[string, string]} param0 键值元组
   * @returns {string} HTML 片段
   */
  function formatFactItem([k, v]) {
    return `<div><dt>${escapeText(k)}</dt><dd>${escapeText(v)}</dd></div>`;
  }

  /**
   * 将键值对转为安全的详情列表。
   * @param {Array<[string, string]>} entries 键值对数组
   * @returns {string} HTML dl 片段
   */
  function facts(entries) {
    return entries.map(formatFactItem).join('');
  }

  /**
   * 渲染单个计划步骤项。
   * @param {object} step 步骤对象
   * @returns {string} 步骤卡片 HTML 片段
   */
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

  /**
   * 渲染步骤列表容器。
   */
  function steps() {
    byId('steps-list').innerHTML = D.steps.map(stepMarkup).join('');
  }

  /**
   * 渲染最近活动单行 HTML。
   * @param {object} record 记录对象
   * @returns {string} 行 HTML 字符串
   */
  function recentMarkup(record) {
    return `<button class="recent-row" data-record="${record.id}">
      <span class="event-icon">${icon('history')}</span>
      <span>${escapeText(record.title)}<span class="recent-source">${escapeText(record.sourceLabel)}</span></span>
      <time>${record.time}</time></button>`;
  }

  /**
   * 渲染工作计划下方的最近记录列表。
   */
  function recent() {
    byId('recent-list').innerHTML = D.state.scenario === 'empty'
      ? '<p class="records-footnote">还没有工作记录。工具开始工作后，相关记录会出现在这里。</p>'
      : D.records.slice(0, 3).map(recentMarkup).join('');
  }

  /**
   * 检查单条记录是否匹配筛选条件。
   * @param {object} r 记录对象
   * @param {object} opts 筛选选项集
   * @returns {boolean} 是否匹配
   */
  function matchesRecordFilter(r, opts) {
    if (opts.tab === 'pending' && r.stage) return false;
    if (opts.source !== 'all' && r.source !== opts.source) return false;
    if (opts.stage !== 'all' && (r.stage || 'none') !== opts.stage) return false;
    if (!opts.query) return true;
    const text = `${r.title} ${r.summary} ${r.sourceLabel}`.toLowerCase();
    return text.includes(opts.query);
  }

  /**
   * 筛选并返回匹配当前搜索条件的工作记录。
   * @returns {Array<object>} 筛选后的记录数组
   */
  function filteredRecords() {
    if (D.state.scenario === 'empty') return [];
    const opts = {
      query: (byId('record-search')?.value || '').trim().toLowerCase(),
      source: byId('source-filter')?.value || 'all',
      stage: byId('stage-filter')?.value || 'all',
      tab: D.state.tab
    };
    const result = [];
    for (const r of D.records) {
      if (matchesRecordFilter(r, opts)) {
        result.push(r);
      }
    }
    return result;
  }

  /**
   * 渲染工作记录行 HTML。
   * @param {object} r 记录对象
   * @returns {string} 记录行 HTML
   */
  function recordMarkup(r) {
    const stage = r.stage ? `第 ${r.stage} 步` : '等你确认';
    return `<button class="record-row" data-record="${r.id}">
      <span class="record-main"><strong>${escapeText(r.title)}</strong><small>${escapeText(r.sourceLabel)} · ${escapeText(r.summary)}</small></span>
      <span class="record-stage ${r.stage ? '' : 'pending'}">${stage}</span>
      <span class="record-kind">${r.kind}</span><time class="record-time">${r.time}</time></button>`;
  }

  /**
   * 计算空状态文案与说明。
   * @param {boolean} empty 是否全局为空
   * @param {boolean} clearedPending 是否为已清空待办
   * @returns {{ title: string, desc: string }} 文案包
   */
  function getEmptyRecordTexts(empty, clearedPending) {
    if (empty) {
      return {
        title: '还没有工作记录',
        desc: '工具开始工作后，相关记录会出现在这里。'
      };
    }
    if (clearedPending) {
      return {
        title: '暂时没有需要确认的记录',
        desc: '记录都已确认所属步骤，可以回到全部记录查看。'
      };
    }
    return {
      title: '没有符合条件的记录',
      desc: '可以换个关键词，或清除筛选后查看全部记录。'
    };
  }

  /**
   * 渲染工作记录列表及相关统计状态。
   */
  function records() {
    const matches = filteredRecords();
    const empty = D.state.scenario === 'empty';
    let pending = 0;
    if (!empty) {
      for (const r of D.records) {
        if (!r.stage) pending += 1;
      }
    }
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
    const emptyTexts = getEmptyRecordTexts(empty, clearedPending);
    byId('empty-title').textContent = emptyTexts.title;
    byId('empty-description').textContent = emptyTexts.desc;
  }

  /**
   * 渲染单条工作记录详情抽屉。
   * @param {object} record 记录对象
   */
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

  /**
   * 格式化计划 Markdown 单行内容。
   * @param {string} l 文本行
   * @returns {string} 渲染片段
   */
  function formatPlanLine(l) {
    if (l.startsWith('# ')) return '';
    if (l.startsWith('## ')) return `<h3>${escapeText(l.slice(3))}</h3>`;
    return l ? `<p>${escapeText(l)}</p>` : '';
  }

  /**
   * 渲染计划文档弹窗内容。
   */
  function plan() {
    const version = byId('plan-version').value;
    const content = D.plans[version];
    byId('document-title').textContent = `第一周期计划 · ${version}`;
    byId('history-notice').hidden = version !== 'v0.1';
    byId('document-mode').textContent = D.state.raw ? '返回阅读' : '查看原文';
    byId('document-mode').setAttribute('aria-pressed', String(D.state.raw));
    byId('document-content').innerHTML = D.state.raw
      ? `<pre>${escapeText(content)}</pre>`
      : content.split('\n').map(formatPlanLine).join('');
  }

  /**
   * 填充项目文件夹表单字段。
   * @param {boolean} unconfigured 是否未设置
   */
  function populateSetupForm(unconfigured) {
    if (unconfigured) {
      byId('proj-id').value = '';
      byId('proj-name').value = '';
      byId('proj-dir').value = '';
      byId('proj-remote').value = '';
      byId('proj-internal').value = '';
      byId('proj-revision').textContent = '未生成';
      return;
    }
    byId('proj-id').value = D.project.id;
    byId('proj-name').value = D.project.name;
    byId('proj-dir').value = D.project.dirHandle;
    byId('proj-remote').value = D.project.remoteBackup;
    byId('proj-internal').value = D.project.remoteInternal;
    byId('proj-revision').textContent = String(D.project.revision);
  }

  /**
   * 更新项目设置顶部卡片与贴图。
   * @param {boolean} unconfigured 是否未设置
   */
  function updateSetupLead(unconfigured) {
    const art = byId('setup-lead-art');
    const title = byId('setup-lead-title');
    const desc = byId('setup-lead-desc');
    if (unconfigured) {
      byId('lead-revision').textContent = '未生成';
      byId('lead-status-text').textContent = '尚未配置';
      if (art) art.src = 'assets/images/setup.png';
      if (title) title.textContent = '初次使用 · 请先配置项目文件夹';
      if (desc) desc.textContent = '选择这台电脑上允许查看的本地项目文件夹，保存后即可开启日常审计与进度跟踪。';
      return;
    }
    byId('lead-revision').textContent = `v${D.project.revision}`;
    byId('lead-status-text').textContent = '正常运行';
    if (art) art.src = 'assets/images/project.png';
    if (title) title.textContent = '本地项目文件夹与代码仓库';
    if (desc) desc.textContent = '指定允许读取的本地工作目录，并登记项目远端仓库。仅读取授权文件夹，不越界访问外部资料。';
  }

  /**
   * 渲染项目文件夹设置表单数据。
   */
  function setup() {
    const scenario = D.state.scenario;
    const unconfigured = scenario === 'unconfigured';
    populateSetupForm(unconfigured);
    updateSetupLead(unconfigured);

    // 各种状态专属提示
    byId('setup-notice-unconfigured').hidden = !unconfigured;
    byId('setup-notice-conflict').hidden = scenario !== 'conflict';
    byId('setup-notice-saving').hidden = scenario !== 'saving';
    byId('setup-notice-denied').hidden = scenario !== 'permission_denied';
  }

  /**
   * 渲染成员与分工单张卡片 HTML。
   * @param {object} role 角色对象
   * @returns {string} 卡片 HTML
   */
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

  /**
   * 渲染分工角色列表与选中的分工详情。
   */
  function roles() {
    byId('role-list').innerHTML = D.roles.map(roleCardMarkup).join('');
    let current = D.roles[0];
    for (const r of D.roles) {
      if (r.id === D.state.selectedRole) {
        current = r;
        break;
      }
    }
    byId('selected-role-name').textContent = `${current.name} (${current.id})`;
    byId('role-facts').innerHTML = facts([
      ['职责范围', current.duty],
      ['承担主体', current.assignee],
      ['工作目录', current.workspace],
      ['有效范围', current.scope],
      ['历史说明', current.history]
    ]);
  }

  /**
   * 渲染单个工具来源卡片。
   * @param {object} t 工具对象
   * @returns {string} 卡片 HTML
   */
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

  /**
   * 渲染工具来源列表。
   */
  function tools() {
    byId('source-list').innerHTML = D.tools.map(toolCardMarkup).join('');
    updateBindPreview();
  }

  /**
   * 刷新工具关联确认预览文字。
   */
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
