/* ==========================================================================
   myprojecttool - 交互控制器 (scripts/app.js)
   - 包含导航切换、场景演示切换、弹窗管理、表单操作与提示反馈
   - 纯前端内存操作，不触发真实网络或文件写入
   ========================================================================== */
'use strict';
{
  const D = window.Draft;
  const R = D.render;
  const el = R.byId;
  let toastTimer;
  let dialogOpener;

  /**
   * 切换主导航页面，更新选中状态与标题。
   * @param {string} page 目标页面名称
   */
  function navigate(page) {
    D.state.page = page;
    const pages = ['plan', 'records', 'setup', 'roles', 'sources'];
    for (const p of pages) {
      const pageEl = el(`${p}-page`);
      if (pageEl) pageEl.hidden = p !== page;
    }

    const buttons = document.querySelectorAll('.sidebar [data-page]');
    for (const button of buttons) {
      const selected = button.dataset.page === page;
      button.classList.toggle('selected', selected);
      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    }

    const pageTitles = {
      plan: '工作计划', records: '工作记录', setup: '项目文件夹',
      roles: '成员与分工', sources: '工具关联'
    };
    document.title = `${pageTitles[page] || '工作台'} · 简洁草案 01`;
    el('main-content').scrollTop = 0;

    if (page === 'setup') R.setup();
    if (page === 'roles') R.roles();
    if (page === 'sources') R.tools();
  }

  /**
   * 清空所有记录搜索与筛选条件。
   */
  function clearFilters() {
    el('record-search').value = '';
    el('source-filter').value = 'all';
    el('stage-filter').value = 'all';
    R.records();
  }

  /**
   * 切换工作记录标签页 (全部 / 等你确认)。
   * @param {string} tab 目标标签
   */
  function selectTab(tab) {
    D.state.tab = tab;
    const tabButtons = document.querySelectorAll('[data-tab]');
    for (const btn of tabButtons) {
      const sel = btn.dataset.tab === tab;
      btn.setAttribute('aria-selected', String(sel));
      btn.tabIndex = sel ? 0 : -1;
    }
    el('record-results').setAttribute('aria-labelledby', `${tab}-tab`);
    clearFilters();
  }

  /**
   * 打开指定对话框弹窗。
   * @param {string} id 对话框元素 ID
   */
  function openDialog(id) {
    dialogOpener = document.activeElement;
    const d = el(id);
    if (d && typeof d.showModal === 'function') d.showModal();
  }

  /**
   * 关闭指定对话框弹窗。
   * @param {string} id 对话框元素 ID
   */
  function closeDialog(id) {
    const d = el(id);
    if (d && typeof d.close === 'function') d.close();
    if (dialogOpener?.isConnected) dialogOpener.focus();
    else el('main-content').focus();
  }

  /**
   * 打开单条记录详情抽屉。
   * @param {string} id 记录唯一编号
   */
  function openRecord(id) {
    let record = null;
    for (const item of D.records) {
      if (item.id === id) { record = item; break; }
    }
    if (!record) return;
    D.state.record = record;
    R.detail(record);
    openDialog('detail-dialog');
  }

  /**
   * 打开工作计划文档预览。
   */
  function openPlan() {
    D.state.raw = false;
    el('document-tools').hidden = false;
    el('document-eyebrow').textContent = '计划文档 · 示例';
    el('plan-version').value = 'v0.2';
    R.plan();
    openDialog('document-dialog');
  }

  /**
   * 展示通用信息说明弹窗。
   * @param {string} title 标题文案
   * @param {string} content 内容 HTML 片段
   */
  function showInfo(title, content) {
    el('document-title').textContent = title;
    el('document-eyebrow').textContent = '草案说明';
    el('document-tools').hidden = true;
    el('history-notice').hidden = true;
    el('document-content').innerHTML = content;
    openDialog('document-dialog');
  }

  /**
   * 展示证明说明信息弹窗。
   * @param {string} id 步骤代号
   */
  function showProof(id) {
    let step = null;
    for (const s of D.steps) {
      if (s.id === id) { step = s; break; }
    }
    if (!step) return;
    showInfo(`第 ${id} 步 · 证明说明`, `<h3>${R.escapeText(step.title)}</h3>
      <p style="margin: 8px 0 14px; color: var(--secondary);">正式交付时，这里应展示对应文件、检查结果、提交版本和独立验收意见。</p>
      <div class="bind-preview-box"><strong>达标要求</strong><p>${R.escapeText(step.target)}</p></div>
      <p style="font-size: 12px; color: var(--secondary);">当前为页面草案，没有读取真实证明，也没有作出验收结论。</p>`);
  }

  /**
   * 隐藏轻提示消息浮层。
   */
  function hideToast() {
    el('toast').hidden = true;
  }

  /**
   * 显示轻量操作反馈提示。
   * @param {string} message 提示文案
   */
  function toast(message) {
    const t = el('toast');
    clearTimeout(toastTimer);
    t.textContent = message;
    t.hidden = false;
    toastTimer = setTimeout(hideToast, 2600);
  }

  /**
   * 处理场景切换与状态提示更新。
   * @param {string} scenario 场景标识
   */
  function handleScenarioChange(scenario) {
    D.state.scenario = scenario;
    el('connection-notice').hidden = scenario !== 'offline';
    R.recent();
    R.records();
    R.setup();
    const msgs = {
      permission_denied: '已切换为：目录访问受限/越界示例',
      conflict: '已切换为：版本冲突(409)示例',
      saving: '已切换为：保存结果待确认示例',
      unconfigured: '已切换为：首次进入未设置示例',
      offline: '已切换为：后台暂时连接不上示例'
    };
    toast(msgs[scenario] || '已恢复为：正常示例');
  }

  /**
   * 处理项目文件夹保存与取消交互。
   * @param {string} action 动作代号
   */
  function handleSetupActions(action) {
    if (action === 'pick-dir') {
      el('proj-dir').value = 'd:\\myprojecttool';
      toast('已通过系统窗口选择文件夹：d:\\myprojecttool');
    } else if (action === 'save-setup') {
      if (D.state.scenario === 'conflict') {
        toast('保存失败：其他人员已提交了更新版本，请先比对差异');
        return;
      }
      D.project.name = el('proj-name').value;
      D.project.dirHandle = el('proj-dir').value;
      D.project.remoteBackup = el('proj-remote').value;
      D.project.revision += 1;
      R.setup();
      toast('项目资料已成功保存到本地数据库（版本号已更新）');
    } else if (action === 'cancel-setup') {
      R.setup();
      toast('已取消未保存的修改，恢复原有设置');
    }
  }

  /**
   * 处理角色更名、启停用与表单保存。
   * @param {string} action 动作代号
   * @param {Element} target 触发按钮
   */
  function handleRoleActions(action, target) {
    const rid = target.dataset.id || el('edit-role-id').textContent;
    let role = null;
    for (const r of D.roles) {
      if (r.id === rid) { role = r; break; }
    }
    if (!role) return;

    if (action === 'edit-role') {
      el('edit-role-id').textContent = role.id;
      el('edit-role-name').value = role.name;
      el('edit-role-duty').value = role.duty;
      openDialog('role-form-dialog');
    } else if (action === 'toggle-role') {
      role.status = role.status === '已停用' ? '启用中' : '已停用';
      R.roles();
      toast(role.status === '已停用' ? '已停用该分工（不能再安排新人员，历史记录保留）' : '已重新启用该分工');
    } else if (action === 'save-role-form') {
      role.name = el('edit-role-name').value;
      role.duty = el('edit-role-duty').value;
      closeDialog('role-form-dialog');
      R.roles();
      toast('分工更名成功（保持稳定编号不变）');
    }
  }

  /**
   * 处理弹窗关闭与辅助视图切换。
   * @param {string} action 动作代号
   */
  function handleDialogActions(action) {
    if (action === 'plan') openPlan();
    else if (action === 'close-detail') closeDialog('detail-dialog');
    else if (action === 'close-document') closeDialog('document-dialog');
    else if (action === 'close-role-dialog') closeDialog('role-form-dialog');
    else if (action === 'document-mode') {
      D.state.raw = !D.state.raw;
      R.plan();
    } else if (action === 'clear-filters') {
      clearFilters();
    }
  }

  /**
   * 处理记录关联绑定动作。
   */
  function handleBindRecordAction() {
    const stage = el('bind-stage').value;
    if (D.state.record && stage) {
      D.state.record.stage = stage;
      D.state.record.linked = true;
      R.detail(D.state.record);
      R.records();
      toast(`已关联到第 ${stage} 步（仅在本次预览有效）`);
    }
  }

  /**
   * 全局页面点击委托总调度器。
   * @param {MouseEvent} e 点击事件对象
   */
  function handleGlobalClick(e) {
    const proofBtn = e.target.closest('[data-proof]');
    if (proofBtn) { showProof(proofBtn.dataset.proof); return; }

    const row = e.target.closest('[data-record]');
    if (row) { openRecord(row.dataset.record); return; }

    const target = e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (['pick-dir', 'save-setup', 'cancel-setup'].includes(action)) {
      handleSetupActions(action);
    } else if (['edit-role', 'toggle-role', 'save-role-form'].includes(action)) {
      handleRoleActions(action, target);
    } else if (action === 'bind') {
      handleBindRecordAction();
    } else if (action === 'bind-source') {
      toast('工具会话与步骤关联已登记（打上“手动关联”标识）');
    } else {
      handleDialogActions(action);
    }
  }

  /**
   * 响应侧栏页面切换点击。
   * @param {MouseEvent} e 点击事件
   */
  function handleNavClick(e) {
    const btn = e.target.closest('[data-page]');
    if (btn) navigate(btn.dataset.page);
  }

  /**
   * 响应场景选择器下拉变化。
   * @param {Event} e 变化事件
   */
  function handleScenarioSelect(e) {
    handleScenarioChange(e.target.value);
  }

  /**
   * 响应步骤列表项折叠点击。
   * @param {MouseEvent} e 点击事件
   */
  function handleStepToggle(e) {
    const btn = e.target.closest('[data-step]');
    if (!btn) return;
    const id = btn.dataset.step;
    D.state.expanded = D.state.expanded === id ? null : id;
    R.steps();
  }

  /**
   * 响应记录选项卡切换点击。
   * @param {MouseEvent} e 点击事件
   */
  function handleTabClick(e) {
    const tab = e.target.closest('[data-tab]');
    if (tab) selectTab(tab.dataset.tab);
  }

  /**
   * 初始化所有视图与全局事件监听。
   */
  function initializeApp() {
    R.fillIcons();
    R.steps();
    R.recent();
    R.records();
    R.setup();
    R.roles();
    R.tools();

    // 侧栏与快捷按钮监听
    document.querySelector('.sidebar')?.addEventListener('click', handleNavClick);
    el('scenario')?.addEventListener('change', handleScenarioSelect);
    el('steps-list')?.addEventListener('click', handleStepToggle);
    document.querySelector('.record-tabs')?.addEventListener('click', handleTabClick);
    document.addEventListener('click', handleGlobalClick);
  }

  document.addEventListener('DOMContentLoaded', initializeApp);
}
