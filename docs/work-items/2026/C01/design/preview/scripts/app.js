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

  /** 切换主导航页面，更新选中状态与标题。 */
  function navigate(page) {
    D.state.page = page;
    const pages = ['plan', 'records', 'setup', 'roles', 'sources'];
    pages.forEach(p => {
      const pageEl = el(`${p}-page`);
      if (pageEl) pageEl.hidden = p !== page;
    });

    document.querySelectorAll('.sidebar [data-page]').forEach(button => {
      const selected = button.dataset.page === page;
      button.classList.toggle('selected', selected);
      if (selected) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });

    const pageTitles = {
      plan: '工作计划',
      records: '工作记录',
      setup: '项目文件夹',
      roles: '成员与分工',
      sources: '工具关联'
    };
    document.title = `${pageTitles[page] || '工作台'} · 简洁草案 01`;
    el('main-content').scrollTop = 0;

    // 切换页面时刷新当前视图
    if (page === 'setup') R.setup();
    if (page === 'roles') R.roles();
    if (page === 'sources') R.tools();
  }

  function clearFilters() {
    el('record-search').value = '';
    el('source-filter').value = 'all';
    el('stage-filter').value = 'all';
    R.records();
  }

  function selectTab(tab) {
    D.state.tab = tab;
    document.querySelectorAll('[data-tab]').forEach(btn => {
      const sel = btn.dataset.tab === tab;
      btn.setAttribute('aria-selected', String(sel));
      btn.tabIndex = sel ? 0 : -1;
    });
    el('record-results').setAttribute('aria-labelledby', `${tab}-tab`);
    clearFilters();
  }

  function openDialog(id) {
    dialogOpener = document.activeElement;
    const d = el(id);
    if (d && typeof d.showModal === 'function') d.showModal();
  }

  function closeDialog(id) {
    const d = el(id);
    if (d && typeof d.close === 'function') d.close();
    if (dialogOpener?.isConnected) dialogOpener.focus();
    else el('main-content').focus();
  }

  function openRecord(id) {
    const record = D.records.find(item => item.id === id);
    if (!record) return;
    D.state.record = record;
    R.detail(record);
    openDialog('detail-dialog');
  }

  function openPlan() {
    D.state.raw = false;
    el('document-tools').hidden = false;
    el('document-eyebrow').textContent = '计划文档 · 示例';
    el('plan-version').value = 'v0.2';
    R.plan();
    openDialog('document-dialog');
  }

  function showInfo(title, content) {
    el('document-title').textContent = title;
    el('document-eyebrow').textContent = '草案说明';
    el('document-tools').hidden = true;
    el('history-notice').hidden = true;
    el('document-content').innerHTML = content;
    openDialog('document-dialog');
  }

  function showProof(id) {
    const step = D.steps.find(s => s.id === id);
    if (!step) return;
    showInfo(`第 ${id} 步 · 证明说明`, `<h3>${R.escapeText(step.title)}</h3>
      <p style="margin: 8px 0 14px; color: var(--secondary);">正式交付时，这里应展示对应文件、检查结果、提交版本和独立验收意见。</p>
      <div class="bind-preview-box"><strong>达标要求</strong><p>${R.escapeText(step.target)}</p></div>
      <p style="font-size: 12px; color: var(--secondary);">当前为页面草案，没有读取真实证明，也没有作出验收结论。</p>`);
  }

  function toast(message) {
    const t = el('toast');
    clearTimeout(toastTimer);
    t.textContent = message;
    t.hidden = false;
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function handleScenarioChange(scenario) {
    D.state.scenario = scenario;
    el('connection-notice').hidden = scenario !== 'offline';
    // 刷新各页面
    R.recent();
    R.records();
    R.setup();
    if (scenario === 'permission_denied') {
      toast('已切换为：目录访问受限/越界示例');
    } else if (scenario === 'conflict') {
      toast('已切换为：版本冲突(409)示例');
    } else if (scenario === 'saving') {
      toast('已切换为：保存结果待确认示例');
    } else if (scenario === 'unconfigured') {
      toast('已切换为：首次进入未设置示例');
    } else if (scenario === 'offline') {
      toast('已切换为：后台暂时连接不上示例');
    } else {
      toast('已恢复为：正常示例');
    }
  }

  // 初始化所有全局事件监听
  document.addEventListener('DOMContentLoaded', () => {
    R.fillIcons();
    R.steps();
    R.recent();
    R.records();
    R.setup();
    R.roles();
    R.tools();

    // 侧边栏导航点击
    document.querySelectorAll('.sidebar [data-page]').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.page));
    });

    // 侧边栏项目卡片点击跳转到设置
    document.querySelectorAll('[data-action="project"]').forEach(btn => {
      btn.addEventListener('click', () => navigate('setup'));
    });

    // 侧边栏分工点击跳转到分工
    document.querySelectorAll('[data-action="team"]').forEach(btn => {
      btn.addEventListener('click', () => navigate('roles'));
    });

    // 侧边栏工具点击跳转到工具
    document.querySelectorAll('[data-action="tools"]').forEach(btn => {
      btn.addEventListener('click', () => navigate('sources'));
    });

    // 场景演示切换器折叠与切换
    const previewBtn = document.querySelector('[data-action="preview"]');
    if (previewBtn) {
      previewBtn.addEventListener('click', () => {
        const opt = el('preview-options');
        const exp = previewBtn.getAttribute('aria-expanded') === 'true';
        previewBtn.setAttribute('aria-expanded', String(!exp));
        opt.hidden = exp;
      });
    }

    el('scenario')?.addEventListener('change', e => {
      handleScenarioChange(e.target.value);
    });

    // 步骤列表展开/收起
    el('steps-list')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-step]');
      if (!btn) return;
      const id = btn.dataset.step;
      D.state.expanded = D.state.expanded === id ? null : id;
      R.steps();
    });

    // 页面内通用按钮事件委托
    document.addEventListener('click', e => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;

      if (action === 'plan') openPlan();
      else if (action === 'related') {
        navigate('records');
        el('stage-filter').value = '2';
        R.records();
      } else if (action === 'restore') {
        el('scenario').value = 'normal';
        handleScenarioChange('normal');
      } else if (action === 'clear-filters') {
        clearFilters();
      } else if (action === 'close-detail') {
        closeDialog('detail-dialog');
      } else if (action === 'close-document') {
        closeDialog('document-dialog');
      } else if (action === 'close-role-dialog') {
        closeDialog('role-form-dialog');
      } else if (action === 'document-mode') {
        D.state.raw = !D.state.raw;
        R.plan();
      } else if (action === 'bind') {
        const stage = el('bind-stage').value;
        if (D.state.record && stage) {
          D.state.record.stage = stage;
          D.state.record.linked = true;
          R.detail(D.state.record);
          R.records();
          toast(`已关联到第 ${stage} 步（仅在本次预览有效）`);
        }
      } else if (action === 'pick-dir') {
        el('proj-dir').value = 'd:\\myprojecttool';
        toast('已通过系统窗口选择文件夹：d:\myprojecttool');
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
      } else if (action === 'edit-role') {
        const rid = target.dataset.id;
        const role = D.roles.find(r => r.id === rid);
        if (role) {
          el('edit-role-id').textContent = role.id;
          el('edit-role-name').value = role.name;
          el('edit-role-duty').value = role.duty;
          openDialog('role-form-dialog');
        }
      } else if (action === 'toggle-role') {
        const rid = target.dataset.id;
        const role = D.roles.find(r => r.id === rid);
        if (role) {
          role.status = role.status === '已停用' ? '启用中' : '已停用';
          R.roles();
          toast(role.status === '已停用' ? '已停用该分工（不能再安排新人员，历史记录保留）' : '已重新启用该分工');
        }
      } else if (action === 'save-role-form') {
        const rid = el('edit-role-id').textContent;
        const role = D.roles.find(r => r.id === rid);
        if (role) {
          role.name = el('edit-role-name').value;
          role.duty = el('edit-role-duty').value;
          closeDialog('role-form-dialog');
          R.roles();
          toast('分工更名成功（保持稳定编号不变）');
        }
      } else if (action === 'bind-source') {
        toast('工具会话与步骤关联已登记（打上“手动关联”标识）');
      }
    });

    // 证明入口
    document.addEventListener('click', e => {
      const proofBtn = e.target.closest('[data-proof]');
      if (proofBtn) showProof(proofBtn.dataset.proof);
    });

    // 记录详情点击
    document.addEventListener('click', e => {
      const row = e.target.closest('[data-record]');
      if (row) openRecord(row.dataset.record);
    });

    // 分工角色卡片选择
    document.addEventListener('click', e => {
      const card = e.target.closest('.role-card');
      if (card && !e.target.closest('button')) {
        D.state.selectedRole = card.dataset.role;
        R.roles();
      }
    });

    // 记录筛选器监听
    el('record-search')?.addEventListener('input', () => R.records());
    el('source-filter')?.addEventListener('change', () => R.records());
    el('stage-filter')?.addEventListener('change', () => R.records());

    // 记录选项卡监听
    document.querySelectorAll('[data-tab]').forEach(tab => {
      tab.addEventListener('click', () => selectTab(tab.dataset.tab));
    });

    // 计划版本选择
    el('plan-version')?.addEventListener('change', () => R.plan());

    // 关联步骤下拉框状态
    el('bind-stage')?.addEventListener('change', e => {
      el('bind-button').disabled = !e.target.value;
    });

    // 工具关联表单联动预览
    ['bind-source-session', 'bind-target-stage', 'bind-target-role'].forEach(id => {
      el(id)?.addEventListener('change', () => R.updateBindPreview());
    });
  });
}
