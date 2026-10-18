W.filteredRecords = /** 返回符合当前筛选的虚构记录；不修改原始数据。 */
function filteredRecords() {
  return W.records.filter(/** 按当前标识或筛选条件检查输入项，返回匹配结果，不修改输入。 */ function match(record) {
    // 同时应用“等你确认”标签和用户输入的普通文本搜索。
    const tabMatches = W.state.recordTab !== 'pending' || record.state === '等你确认';
    return tabMatches && `${record.title}${record.source}${record.step}`.includes(W.state.query);
  });
};

W.recordRows = /** 将记录渲染为表格；窄窗口保留列并允许表格内部水平滚动。 */
function recordRows() {
  return W.filteredRecords().map(/** 将固定记录生成表格行，保留来源和详情入口。 */ function renderRecord(record) {
    // 所有值来自上游固定示例；详情按钮提供键盘入口。
    return `<tr><td>${record.title}<small>${record.desc}</small></td><td>${record.source}<small>${record.kind}</small></td>
      <td>${W.tag(record.state, record.state === '等你确认' ? 'warn' : '')}</td><td><time>${record.time}</time></td>
      <td><button class="icon-button" data-detail="${record.id}" aria-label="查看${record.title}">${W.icon('chevron-right')}</button></td></tr>`;
  }).join('');
};

W.updateRecords = /** 更新搜索结果区域；保留搜索框节点与焦点，避免每敲一个字就失焦。 */
function updateRecords() {
  const body = document.querySelector('#record-body');
  if (!body) return;
  body.innerHTML = W.recordRows();
  document.querySelector('#no-results').hidden = W.filteredRecords().length > 0;
};

W.recordPage = /** 渲染工作记录及三种实际可切换预览状态，不模拟网络请求。 */
function recordPage() {
  const empty = W.state.scenario === 'empty';
  return `${W.heading('工作记录', '', '<label class="scenario">预览状态 <select id="scenario"><option value="normal">正常</option><option value="empty">空记录</option><option value="offline">离线</option></select></label>')}
    ${W.state.scenario === 'offline' ? W.offline() : ''}
    <div class="segmented" aria-label="记录筛选"><button data-record-tab="all" class="${W.state.recordTab === 'all' ? 'active' : ''}">全部记录 <span class="count">${empty ? 0 : 5}</span></button>
      <button data-record-tab="pending" class="${W.state.recordTab === 'pending' ? 'active' : ''}">等你确认 <span class="count">${empty ? 0 : 1}</span></button></div>
    <div class="toolbar"><label class="search">${W.icon('search')}<span class="sr-only">搜索工作记录</span><input id="record-search" type="search" placeholder="搜索记录或工具" value="${W.escape(W.state.query)}"></label><span class="muted">今天 · 10 月 18 日</span></div>
    ${empty ? W.empty() : `<div class="table-wrap"><table><thead><tr><th>做了什么</th><th>来自哪里</th><th>状态</th><th>时间</th><th><span class="sr-only">详情</span></th></tr></thead><tbody id="record-body">${W.recordRows()}</tbody></table></div>
    <div id="no-results" class="empty" ${W.filteredRecords().length ? 'hidden' : ''}><h3>没有找到这条记录</h3><p>换个关键词，或清空搜索再看看。</p><button class="button" data-clear-search>清空搜索</button></div>`}
    <p class="records-note">${W.icon('shield-check')}自动记录、手动记录和施工者陈述分别标明；完成陈述不等于验收通过。</p>`;
};
