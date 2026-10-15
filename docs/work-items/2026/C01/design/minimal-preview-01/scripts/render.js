/* 只渲染内存中的示例数据；所有插入 HTML 的文本先转义。 */
'use strict';
{
  const D = window.Draft;
  const byId = document.getElementById.bind(document);

  /** 转义显示文本，避免搜索词或记录内容被解释为 HTML。 */
  function escapeText(value) {
    const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    // 将每个特殊字符映射为对应实体。
    return String(value).replace(/[&<>"']/g, character => entities[character]);
  }

  /** 返回内部固定图标的 SVG；未知名称使用文档图标。 */
  function icon(name) {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${D.icons[name] || D.icons.document}</svg>`;
  }

  /** 给指定区域中的图标占位元素填入固定 SVG。 */
  function fillIcons(root = document) {
    // 图标名称仅引用本文件中的固定图形。
    root.querySelectorAll('[data-icon]').forEach(element => {
      element.innerHTML = icon(element.dataset.icon);
    });
  }

  /** 生成一个可展开的步骤；内容只描述示例任务和达标要求。 */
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
        <div class="step-links"><button class="text-button" data-action="plan">${icon('document')}查看计划</button>
          <button class="text-button" data-proof="${step.id}">${icon('folder')}查看证明说明</button></div>
      </div></div>`;
  }

  /** 更新步骤列表；重新创建按钮后由调用方恢复焦点。 */
  function steps() {
    byId('steps-list').innerHTML = D.steps.map(stepMarkup).join('');
  }

  /** 生成最近一条记录的入口，点击后展示该条详情。 */
  function recentMarkup(record) {
    return `<button class="recent-row" data-record="${record.id}"><span class="event-icon">${icon('history')}</span>
      <span>${escapeText(record.title)}<span class="recent-source">${escapeText(record.sourceLabel)}</span></span><time>${record.time}</time></button>`;
  }

  /** 更新首页最近记录；无记录演示不显示旧的记录行。 */
  function recent() {
    byId('recent-list').innerHTML = D.state.scenario === 'empty'
      ? '<p class="records-footnote">还没有工作记录。工具开始工作后，相关记录会出现在这里。</p>'
      : D.records.slice(0, 3).map(recentMarkup).join('');
  }

  /** 根据当前选择返回符合来源、步骤和关键词的记录，不修改原数据。 */
  function filteredRecords() {
    if (D.state.scenario === 'empty') return [];
    const query = byId('record-search').value.trim().toLowerCase();
    const source = byId('source-filter').value;
    const stage = byId('stage-filter').value;
    // 每个条件独立判断；未归属记录只有 stage 为 null。
    return D.records.filter(record => {
      const inTab = D.state.tab === 'all' || !record.stage;
      const inSource = source === 'all' || record.source === source;
      const inStage = stage === 'all' || (record.stage || 'none') === stage;
      const inQuery = `${record.title} ${record.summary} ${record.sourceLabel}`.toLowerCase().includes(query);
      return inTab && inSource && inStage && inQuery;
    });
  }

  /** 生成整行可点击的工作记录，技术编号不放在主列表中。 */
  function recordMarkup(record) {
    const stage = record.stage ? `第 ${record.stage} 步` : '等你确认';
    return `<button class="record-row" data-record="${record.id}">
      <span class="record-main"><strong>${escapeText(record.title)}</strong><small>${escapeText(record.sourceLabel)} · ${escapeText(record.summary)}</small></span>
      <span class="record-stage ${record.stage ? '' : 'pending'}">${stage}</span>
      <span class="record-kind">${record.kind}</span><time class="record-time">${record.time}</time></button>`;
  }

  /** 更新记录列表、数量与空状态；筛选无结果和没有数据分别说明。 */
  function records() {
    const matches = filteredRecords();
    const emptyScenario = D.state.scenario === 'empty';
    // 数量仅来自当前示例；不会当作真实项目进度。
    const pending = emptyScenario ? 0 : D.records.filter(record => !record.stage).length;
    const clearedPending = D.state.tab === 'pending' && pending === 0 && !emptyScenario;
    byId('records-list').innerHTML = matches.map(recordMarkup).join('');
    byId('results-count').textContent = `${matches.length} 条记录`;
    byId('all-count').textContent = emptyScenario ? '0' : D.records.length;
    byId('tab-pending-count').textContent = pending;
    byId('pending-count').textContent = pending;
    byId('pending-count').hidden = pending === 0;
    byId('empty-records').hidden = matches.length > 0;
    byId('clear-filters').hidden = emptyScenario;
    byId('clear-filters').textContent = clearedPending ? '查看全部记录' : '清除筛选';
    byId('empty-title').textContent = emptyScenario ? '还没有工作记录' : '没有符合条件的记录';
    byId('empty-description').textContent = emptyScenario
      ? '工具开始工作后，相关记录会出现在这里。'
      : '可以换个关键词，或清除筛选后查看全部记录。';
    if (clearedPending) {
      byId('empty-title').textContent = '暂时没有需要确认的记录';
      byId('empty-description').textContent = '记录都已确认所属步骤，可以回到全部记录查看。';
    }
  }

  /** 将名称和值转成安全的详情清单；值可包含任意纯文本。 */
  function facts(entries) {
    // 详情始终是纯文本，不允许嵌入可执行内容。
    return entries.map(([label, value]) => `<div><dt>${escapeText(label)}</dt><dd>${escapeText(value)}</dd></div>`).join('');
  }

  /** 填充指定记录详情及关联表单；关闭状态不自动执行任何关联。 */
  function detail(record) {
    byId('detail-title').textContent = record.title;
    byId('detail-summary').textContent = record.summary;
    byId('detail-facts').innerHTML = facts([
      ['记录来源', record.sourceLabel], ['所属步骤', record.stage ? `第 ${record.stage} 步` : '等你确认'],
      ['记录方式', record.kind], ['发生时间', `10 月 15 日 ${record.time}`],
      ['收到时间', `10 月 15 日 ${record.received}`], ['完成判断', '本条记录不代表验收通过']
    ]);
    byId('technical-facts').innerHTML = facts([
      ['记录编号', record.id], ['会话编号', 'demo-session-01'],
      ['数据来源', '内置示例，未连接后台'], ['关联依据', record.linked ? '本次预览中手动选择' : '示例预置，不是实际授权']
    ]);
    byId('binding-panel').hidden = Boolean(record.stage);
    byId('bind-stage').value = '';
    byId('bind-button').disabled = true;
    document.querySelector('.technical-details').open = false;
  }

  /** 将简单的示例计划排成标题和段落；不执行或解析任意 HTML。 */
  function planLine(line) {
    if (line.startsWith('# ')) return '';
    if (line.startsWith('## ')) return `<h3>${escapeText(line.slice(3))}</h3>`;
    return line ? `<p>${escapeText(line)}</p>` : '';
  }

  /** 更新计划版本、只读提示和原文模式，不修改任何正式计划。 */
  function plan() {
    const version = byId('plan-version').value;
    const content = D.plans[version];
    byId('document-title').textContent = `第一周期计划 · ${version}`;
    byId('history-notice').hidden = version !== 'v0.1';
    byId('document-mode').textContent = D.state.raw ? '返回阅读' : '查看原文';
    byId('document-mode').setAttribute('aria-pressed', String(D.state.raw));
    byId('document-content').innerHTML = D.state.raw
      ? `<pre>${escapeText(content)}</pre>` : content.split('\n').map(planLine).join('');
  }

  D.render = { byId, escapeText, icon, fillIcons, steps, recent, records, detail, plan };
}
