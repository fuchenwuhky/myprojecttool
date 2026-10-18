/* 演示交互只修改内存；没有保存、网络请求或后台控制。 */
'use strict';
{
  const D = window.Draft;
  const R = D.render;
  const el = R.byId;
  let toastTimer;
  let dialogOpener;

  /** 切换两张草案页面，更新导航及浏览器标题。 */
  function navigate(page) {
    D.state.page = page;
    el('plan-page').hidden = page !== 'plan';
    el('records-page').hidden = page !== 'records';
    // 只有侧边导航显示当前位置，正文中的查看全部不标记为导航选中。
    const navButtons = document.querySelectorAll('nav [data-page]');
    for (const button of navButtons) {
      const selected = button.dataset.page === page;
      button.classList.toggle('selected', selected);
      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }
    document.title = `${page === 'plan' ? '工作计划' : '工作记录'} · 简洁草案 01`;
    el('main-content').scrollTop = 0;
  }

  /** 清空记录筛选；只影响预览页面，不请求数据。 */
  function clearFilters() {
    el('record-search').value = '';
    el('source-filter').value = 'all';
    el('stage-filter').value = 'all';
    R.records();
  }

  /** 切换记录范围，同时重置筛选以展示该范围的所有记录。 */
  function selectTab(tab) {
    D.state.tab = tab;
    // 采用一个可聚焦的选项，左右方向键可以切换。
    const tabButtons = document.querySelectorAll('[data-tab]');
    for (const button of tabButtons) {
      const selected = button.dataset.tab === tab;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
    }
    el('record-results').setAttribute('aria-labelledby', `${tab}-tab`);
    clearFilters();
  }

  /** 打开原生对话框，记录打开位置以便关闭后恢复键盘焦点。 */
  function openDialog(id) {
    dialogOpener = document.activeElement;
    el(id).showModal();
  }

  /** 关闭对话框后返回原按钮；列表重绘使按钮消失时返回主要区域。 */
  function restoreFocus() {
    if (dialogOpener?.isConnected) dialogOpener.focus();
    else el('main-content').focus();
  }

  /** 查找示例记录并打开详情；不存在的编号不产生操作。 */
  function openRecord(id) {
    // 仅匹配预置记录编号，不接受外部加载。
    let record = null;
    for (const item of D.records) {
      if (item.id === id) { record = item; break; }
    }
    if (!record) return;
    D.state.record = record;
    R.detail(record);
    openDialog('detail-dialog');
  }

  /** 打开当前示例计划，每次恢复阅读模式和当前版本。 */
  function openPlan() {
    D.state.raw = false;
    el('document-tools').hidden = false;
    el('document-eyebrow').textContent = '计划文档 · 示例';
    el('plan-version').value = 'v0.2';
    R.plan();
    openDialog('document-dialog');
  }

  /** 打开固定说明内容，隐藏计划专属工具，避免误称正式数据。 */
  function showInfo(title, content) {
    el('document-title').textContent = title;
    el('document-eyebrow').textContent = '草案说明';
    el('document-tools').hidden = true;
    el('history-notice').hidden = true;
    el('document-content').innerHTML = content;
    openDialog('document-dialog');
  }

  /** 说明步骤需要的证明；本草案不伪造真实截图、日志或通过结论。 */
  function showProof(id) {
    // 编号来自步骤按钮，只使用已知步骤内容。
    let step = null;
    for (const item of D.steps) {
      if (item.id === id) { step = item; break; }
    }
    if (!step) return;
    showInfo(`第 ${id} 步 · 证明说明`, `<h3>${R.escapeText(step.title)}</h3>
      <p>正式交付时，这里应展示对应文件、检查结果、提交版本和验收意见。</p>
      <p>${R.escapeText(step.target)}</p><p class="quiet">当前为页面草案，没有读取真实证明，也没有作出验收结论。</p>`);
  }

  /** 显示短暂操作反馈，计时结束只隐藏提示文字。 */
  function toast(message) {
    clearTimeout(toastTimer);
    el('toast').textContent = message;
    el('toast').hidden = false;
    /** 隐藏提示条。 */
    function hideToast() { el('toast').hidden = true; }
    toastTimer = setTimeout(hideToast, 4000);
  }

  /** 在内存中关联记录，更新数量；刷新后全部恢复到示例初态。 */
  function bindRecord() {
    const stage = el('bind-stage').value;
    const record = D.state.record;
    if (!stage || !record || record.stage) return;
    record.stage = stage;
    record.linked = true;
    record.title = '已确认工作会话的所属步骤';
    record.summary = `本次预览中，已手动关联到第 ${stage} 步。`;
    R.records();
    R.recent();
    el('detail-dialog').close();
    toast('示例关联已更新，刷新页面后恢复。');
  }

  /** 展开或收起某一步；列表更新后保留该步骤按钮的焦点。 */
  function toggleStep(id) {
    D.state.expanded = D.state.expanded === id ? null : id;
    R.steps();
    document.querySelector(`[data-step="${id}"]`).focus();
  }

  /** 从当前步骤跳到只含该步骤的记录列表。 */
  function relatedRecords() {
    selectTab('all');
    el('stage-filter').value = '2';
    R.records();
    navigate('records');
  }

  /** 展开预览工具；该工具只服务于设计评审，不是业务功能。 */
  function togglePreview() {
    el('preview-options').hidden = !el('preview-options').hidden;
    document.querySelector('[data-action="preview"]').setAttribute('aria-expanded', String(!el('preview-options').hidden));
  }

  /** 展示异常示例；保存中和冲突均不显示为已保存。 */
  function changeScenario() {
    const scenario = el('scenario').value;
    D.state.scenario = scenario;
    el('connection-notice').hidden = scenario !== 'offline';
    if (scenario === 'empty') { selectTab('all'); navigate('records'); }
    if (scenario === 'saving') {
      showInfo('正在确认保存结果', '<p>这次操作的结果还没有确认，请先不要重复提交。</p><p>正式版本应继续查询这次操作的结果；只有收到确认后，才显示已保存。</p><p class="quiet">这是说明性预览，没有发起实际保存。</p>');
    }
    if (scenario === 'conflict') {
      showInfo('内容已被更新', '<p>在你查看期间，这条内容有了新版本。请先查看最新内容，再决定是否重新提交。</p><p>正式版本应保留你未提交的内容，不能直接覆盖别人的更新。</p><p class="quiet">这里只展示提示语，没有修改实际资料。</p>');
    }
    R.records();
    R.recent();
  }

  /** 恢复普通数据视图，不重置用户在本次预览中的演示关联。 */
  function restoreScenario() {
    el('scenario').value = 'normal';
    changeScenario();
  }

  /** 切换示例计划的原文与阅读视图。 */
  function toggleDocumentMode() {
    D.state.raw = !D.state.raw;
    R.plan();
  }

  /** 展示项目资料的位置说明；不读取真实本机目录。 */
  function showProject() {
    showInfo('文件夹与仓库', '<h3>myprojecttool · 我的开发工具</h3><p>这里将集中展示项目目录、工作分支和仓库同步情况。</p><p class="quiet">本草案没有读取本机文件或 Git 状态。真实状态将在接入后显示。</p>');
  }

  /** 展示当前人员与工具关系示例，明确它不是实际连接状态。 */
  function showTeam() {
    showInfo('人员与工具', '<h3>分工可以调整</h3><p>计划与验收：Codex</p><p>后端开发：dsh</p><p>前端开发：反重力</p><p class="quiet">本页只演示角色展示方式。工具和模型可以更换，这里不表示它们已经连接。</p>');
  }

  /** 关闭详情侧栏，原生 close 事件负责恢复焦点。 */
  function closeDetail() { el('detail-dialog').close(); }

  /** 关闭说明窗口，原生 close 事件负责恢复焦点。 */
  function closeDocument() { el('document-dialog').close(); }

  const actions = {
    plan: openPlan, related: relatedRecords, preview: togglePreview, restore: restoreScenario,
    project: showProject, team: showTeam, bind: bindRecord, 'clear-filters': clearAllRecords,
    'document-mode': toggleDocumentMode, 'close-detail': closeDetail, 'close-document': closeDocument
  };

  /** 清除筛选并回到全部记录，避免待确认范围为空时无法恢复。 */
  function clearAllRecords() { selectTab('all'); }

  /** 分发按钮点击；只调用本地固定动作，不执行来自文本的指令。 */
  function handleClick(event) {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    if (button.dataset.page) return navigate(button.dataset.page);
    if (button.dataset.tab) return selectTab(button.dataset.tab);
    if (button.dataset.step) return toggleStep(button.dataset.step);
    if (button.dataset.record) return openRecord(button.dataset.record);
    if (button.dataset.proof) return showProof(button.dataset.proof);
    actions[button.dataset.action]?.();
  }

  /** 处理筛选和选择项变化，按目标元素更新相应区域。 */
  function handleChange(event) {
    const id = event.target.id;
    if (id === 'source-filter' || id === 'stage-filter') R.records();
    if (id === 'bind-stage') el('bind-button').disabled = !event.target.value;
    if (id === 'plan-version') R.plan();
    if (id === 'scenario') changeScenario();
  }

  /** 为选项卡提供左右方向键和 Home/End 导航。 */
  function handleTabKey(event) {
    if (!event.target.matches('[role="tab"]')) return;
    const targets = { ArrowLeft: 'all', ArrowRight: 'pending', Home: 'all', End: 'pending' };
    const tab = targets[event.key];
    if (!tab) return;
    event.preventDefault();
    selectTab(tab);
    el(`${tab}-tab`).focus();
  }

  /** 挂载原生事件并显示初始示例；不注册后台任务。 */
  function initialize() {
    R.fillIcons();
    R.steps();
    R.recent();
    R.records();
    document.addEventListener('click', handleClick);
    document.addEventListener('change', handleChange);
    document.addEventListener('keydown', handleTabKey);
    el('record-search').addEventListener('input', R.records);
    el('detail-dialog').addEventListener('close', restoreFocus);
    el('document-dialog').addEventListener('close', restoreFocus);
    navigate('plan');
  }

  initialize();
}
