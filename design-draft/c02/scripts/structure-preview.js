/**
 * C02 前端完整页面结构预览扩展控制器 (structure-preview.js)
 * 在保留原 P01～P10 全部页面、P03 节点图/4级树、P04 详情返回、P08 原始记录的基础上，
 * 将本轮首页重点置顶、文档检索与预览中编辑、四类成员核对、设置来源健康及融入统一入口。
 * 遵循 DEC-20261024-004 与 STA-20261024-003 要求；单文件严格控制在 500 行以内。
 */
(function initStructurePreviewExtension() {
  'use strict';

  PAGE_TITLES['questions'] = '消息与业务问答';
  PAGE_TITLES['workbench'] = '首页';
  if (typeof MOCK_PROJECTS !== 'undefined' && MOCK_PROJECTS['proj-alpha']) {
    MOCK_PROJECTS['proj-alpha'].name = 'myprojecttool';
    MOCK_PROJECTS['proj-alpha'].currentCycle = '2026年度 / 第二周期 (C02)';
  }

  Object.assign(AppState, {
    planSearch: '',
    planEditMode: 'read',
    planDraftBuffers: {},
    selectedQuestionId: 'Q-20261024-002',
    questionActiveStage: 6,
    questionReplyDraft: '同意仅在隔离测试目录备份原件并核验 SHA-256 后预演 specVersion: 2 迁移；真实环境窗口另行申请。',
    questionDecisionOption: '附条件批准（限定隔离目录与 R0 期限）'
  });

  function syncEntryAriaCurrent() {
    const homeEntry = document.getElementById('home-entry');
    if (homeEntry) {
      if (AppState.currentPage === 'workbench') homeEntry.setAttribute('aria-current', 'page');
      else homeEntry.removeAttribute('aria-current');
    }
    const projectCard = document.querySelector('.sidebar-project-card');
    if (projectCard) {
      if (AppState.currentPage === 'project-select') projectCard.setAttribute('aria-current', 'page');
      else projectCard.removeAttribute('aria-current');
    }
  }

  const origUpdateTopBar = window.updateTopBar;
  window.updateTopBar = function() {
    origUpdateTopBar();
    const proj = getProject();
    const pendingCountEl = document.getElementById('sidebar-pending-count');
    if (pendingCountEl && proj && Array.isArray(proj.rawRecords)) {
      const pendingCount = proj.rawRecords.filter(r => r.status === 'pending').length;
      pendingCountEl.textContent = String(pendingCount);
      pendingCountEl.style.display = pendingCount > 0 ? 'inline-block' : 'none';
    }
    if (window.syncQuestionBadge) window.syncQuestionBadge();
    syncEntryAriaCurrent();
  };

  const origSwitchProject = window.switchProject;
  window.switchProject = function(projectId) {
    if (projectId === 'proj-broken') {
      showModal({
        title: '项目读取失败',
        content: `<div class="notice-error" style="padding:12px;border-radius:6px;">
          <strong>找不到项目工作目录</strong>
          <p style="margin-top:6px;">路径 <code>E:/non-existent-drive/project</code> 不存在或当前无读取权限。</p>
          <p style="margin-top:4px;color:var(--text-muted);font-size:12px;">此问题不影响其他项目，当前项目保持不变。</p>
        </div>`,
        confirmText: '知道了'
      });
      return;
    }
    AppState.planSearch = '';
    AppState.planEditMode = 'read';
    const qList = window.getProjectQuestions ? window.getProjectQuestions(projectId) : [];
    AppState.selectedQuestionId = qList.length > 0 ? qList[0].id : null;
    origSwitchProject(projectId);
    if (window.syncQuestionBadge) window.syncQuestionBadge();
  };

  const origNavigateTo = window.navigateTo;
  window.navigateTo = function(pageId, options = {}) {
    if (pageId === 'questions' && AppState.currentPage !== 'questions') AppState.previousPage = AppState.currentPage;
    if (options.questionId) AppState.selectedQuestionId = options.questionId;
    origNavigateTo(pageId, options);
    syncEntryAriaCurrent();
  };

  /* P01 项目选择页：卡片展示项目名、路径、周期、最近打开时间；右上角只留登记新项目；选文件夹收进登记弹窗 */
  window.renderProjectSelectView = function() {
    const projKeys = Object.keys(MOCK_PROJECTS);
    if (AppState.scenario === 'empty' || projKeys.length === 0) {
      return `<div class="view-project-select">
        <div class="page-title-row"><h1 class="page-title">项目选择</h1><button type="button" class="btn-primary" onclick="showRegisterProjectModal()">登记新项目</button></div>
        <div class="empty-state-card"><h2>还没有项目</h2><div style="margin-top:12px;"><button type="button" class="btn-primary" onclick="showRegisterProjectModal()">登记新项目</button></div></div>
      </div>`;
    }
    return `<div class="view-project-select">
      <div class="page-title-row"><h1 class="page-title">项目选择</h1><button type="button" class="btn-primary" onclick="showRegisterProjectModal()">登记新项目</button></div>
      <div class="project-cards-grid">
        ${projKeys.map(k => {
          const p = MOCK_PROJECTS[k];
          const isCurrent = p.id === AppState.currentProjectId;
          return `<div class="project-select-card ${isCurrent ? 'active-project' : ''}" onclick="switchProject('${p.id}'); navigateTo('workbench');">
            <div class="project-card-top"><div><h2 class="project-card-title">${escapeHtml(p.name)}</h2><div class="project-card-path">${escapeHtml(p.rootPath)}</div></div></div>
            <div class="project-card-footer"><span>${escapeHtml(p.currentCycle)}</span><span>${escapeHtml(p.lastOpened)}</span></div>
          </div>`;
        }).join('')}
        <div class="project-select-card project-card-error" onclick="switchProject('proj-broken')">
          <div class="project-card-top"><div><h2 class="project-card-title">broken-path-project</h2><div class="project-card-path">E:/non-existent-drive/project</div></div></div>
          <div class="project-card-footer"><span style="color:var(--status-error);">目录不可读 · 找不到磁盘或无权限</span><span>查看原因</span></div>
        </div>
      </div>
    </div>`;
  };

  window.showRegisterProjectModal = function(initialData = {}) {
    const defaultName = initialData.name || 'sample-third-project';
    const defaultPath = initialData.path || 'D:/projects/sample-third-project';
    const defaultCycle = initialData.cycle || '2026年度 / 第一周期 (C01)';
    const defaultRepo = initialData.repo || `https://github.com/example/${defaultName}.git`;
    showModal({
      title: '登记新项目',
      content: `<div style="display:flex; flex-direction:column; gap:10px;">
        <div><label style="display:block; margin-bottom:4px; font-weight:600;">项目名称</label><input type="text" id="new-proj-name" placeholder="如 my-cool-project" style="width:100%;" value="${escapeHtml(defaultName)}"></div>
        <div><label style="display:block; margin-bottom:4px; font-weight:600;">项目根目录路径</label>
          <div style="display:flex; gap:6px;"><input type="text" id="new-proj-path" placeholder="如 D:/projects/sample-third-project" style="flex:1;" value="${escapeHtml(defaultPath)}"><button type="button" class="btn-secondary" style="white-space:nowrap; padding:6px 12px; font-size:12px;" onclick="simulateOpenFolder()">选择文件夹...</button></div>
        </div>
        <div><label style="display:block; margin-bottom:4px; font-weight:600;">当前周期</label><input type="text" id="new-proj-cycle" placeholder="如 2026年度 / 第一周期 (C01)" style="width:100%;" value="${escapeHtml(defaultCycle)}"></div>
        <div><label style="display:block; margin-bottom:4px; font-weight:600;">远程 Git 仓库 URL (选填)</label><input type="text" id="new-proj-repo" placeholder="https://github.com/..." style="width:100%;" value="${escapeHtml(defaultRepo)}"></div>
      </div>`,
      confirmText: '完成登记',
      onConfirm: () => {
        const name = document.getElementById('new-proj-name')?.value || 'new-project';
        const rootPath = document.getElementById('new-proj-path')?.value || 'D:/projects/new-project';
        const cycle = document.getElementById('new-proj-cycle')?.value || '2026年度 / 第一周期 (C01)';
        const repo = document.getElementById('new-proj-repo')?.value || '';
        const newId = `proj-${Date.now()}`;
        MOCK_PROJECTS[newId] = Object.assign({}, JSON.parse(JSON.stringify(MOCK_PROJECTS['proj-alpha'])), {
          id: newId, name, shortName: name.split('/').pop() || name, rootPath, repository: repo,
          currentCycle: cycle, cycleStructure: cycle, lastOpened: '刚刚', status: 'active'
        });
        switchProject(newId);
        navigateTo('workbench');
      }
    });
  };

  window.simulateOpenFolder = function() {
    showModal({
      title: '选择本地文件夹',
      content: `<div style="display:flex; flex-direction:column; gap:8px;">
        <div style="padding:10px; border:1px solid var(--border-light); border-radius:6px; cursor:pointer; background:var(--bg-card-subtle);" onclick="selectDemoFolder('D:/projects/sample-demo-tool', 'sample-demo-tool')"><strong>D:/projects/sample-demo-tool</strong><div style="font-size:11px; color:var(--text-muted); margin-top:2px;">包含 .c01 项目目录配置</div></div>
        <div style="padding:10px; border:1px solid var(--border-light); border-radius:6px; cursor:pointer; background:var(--bg-card-subtle);" onclick="selectDemoFolder('D:/projects/open-source-app', 'open-source-app')"><strong>D:/projects/open-source-app</strong><div style="font-size:11px; color:var(--text-muted); margin-top:2px;">本地工程文件夹</div></div>
      </div>`,
      cancelText: '取消',
      confirmText: '返回登记'
    });
  };

  /**
   * 首页要处理的一条。
   * @param {string} title 给人看的事情
   * @param {string} meta 谁提出、什么时候
   * @param {string} action 跳转按钮文字
   * @param {string} onclick 跳到对应页，首页本身不处理
   * @returns {string}
   */
  function homeAttentionRow(title, meta, action, onclick) {
    return `<li class="home-row">
      <div class="home-row-main">
        <strong>${escapeHtml(title)}</strong>
        <span class="secondary-text">${escapeHtml(meta)}</span>
      </div>
      <button type="button" class="btn-subtle" onclick="${onclick}">${escapeHtml(action)}</button>
    </li>`;
  }

  /**
   * 把仍带预览口吻的提醒收成日常说法。其他问题保留原标题。
   * @param {{kind: string, title: string}} item 问答或提醒
   * @returns {string}
   */
  function homeQuestionTitle(item) {
    if (item.kind === '阶段提醒' && /预览|演示/.test(item.title)) {
      return '页面已经排好，等你看一遍并说出要改的地方';
    }
    return item.title;
  }

  /**
   * 每个角色只留当前最该看的一条进展。
   * @param {object} proj 当前项目
   * @param {string} role 角色键
   * @param {string} roleName 角色名
   * @returns {string}
   */
  function homeRoleRow(proj, role, roleName) {
    const nodes = proj.nodes.filter(node => node.role === role);
    const current = nodes.find(node => node.status === 'in_progress')
      || nodes.find(node => node.isCurrent)
      || nodes[0];
    if (!current) return '';
    const statusText = current.status === 'completed' ? '已完成' : current.status === 'in_progress' ? '正在做' : '还没开始';
    return `<li class="home-row">
      <div class="home-row-main">
        <strong>${escapeHtml(roleName)} · ${statusText}</strong>
        <span class="secondary-text">${escapeHtml(current.title)} · ${escapeHtml(current.assignee)}</span>
      </div>
      <button type="button" class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${current.id}' })">打开</button>
    </li>`;
  }

  /**
   * 首页：要处理的事在上，各角色进展在下。点击进入对应页。
   * @returns {string}
   */
  window.renderWorkbenchView = function() {
    const proj = getProject();
    if (AppState.scenario === 'empty' || proj.nodes.length === 0) {
      return `<div class="home-board">
        <h1 class="page-title">首页</h1>
        <p class="secondary-text">这个项目还没有任务。</p>
        <button type="button" class="btn-primary" onclick="navigateTo('plans')">去工作计划</button>
      </div>`;
    }
    const questions = (window.getProjectQuestions ? window.getProjectQuestions(proj.id) : [])
      .filter(item => item.status === 'pending_answer' || item.status === 'unread');
    const pendingRecords = (proj.rawRecords || []).filter(record => record.status === 'pending');
    const attention = [];
    questions.forEach(item => {
      const who = String(item.roleName || '').split('·')[0].trim();
      attention.push(homeAttentionRow(
        homeQuestionTitle(item),
        who,
        item.kind === '业务问题' ? '去答复' : '去看',
        `navigateTo('questions', { questionId: '${item.id}' })`
      ));
    });
    if (pendingRecords.length > 0) {
      attention.push(homeAttentionRow(
        `${pendingRecords.length} 条记录还没确认属于哪个任务`,
        recordSummary(pendingRecords[0]),
        '去核对',
        `AppState.rawRecordsTab='pending'; navigateTo('raw-records')`
      ));
    }
    if (proj.directoryCompliance && proj.directoryCompliance.pendingPaths > 0) {
      attention.push(homeAttentionRow(
        `${proj.directoryCompliance.pendingPaths} 个文件还没挂到任务上`,
        '目录检查',
        '去检查',
        `navigateTo('settings')`
      ));
    }
    const roles = [...new Map(proj.nodes.map(node => [node.role, node.roleName])).entries()];
    return `<div class="home-board">
      <div class="workbench-header-strip">
        <div>
          <h1 class="page-title">首页</h1>
          <p class="page-desc">${escapeHtml(proj.shortName)} · ${escapeHtml(proj.currentCycle)}</p>
        </div>
        <span class="secondary-text">更新于 ${escapeHtml(shortDate(proj.collectorStatus.lastHeartbeat))}</span>
      </div>
      <section>
        <h2 class="block-title"><span>要你处理</span><span class="quiet-status">${attention.length} 件</span></h2>
        ${attention.length ? `<ul class="home-list">${attention.join('')}</ul>` : '<p class="secondary-text">现在没有要你处理的事。</p>'}
      </section>
      <section>
        <h2 class="block-title">各处进展</h2>
        <ul class="home-list">${roles.map(([role, name]) => homeRoleRow(proj, role, name)).join('')}</ul>
        <button type="button" class="btn-subtle section-action" onclick="navigateTo('nodetree')">看全部工序</button>
      </section>
    </div>`;
  };

  /* P05 扩展：在原工作计划书阅读器内整合文档检索、只读/双栏编辑切换、批准版另存新稿与冲突保护示例 */
  const origRenderPlansView = window.renderPlansView;
  window.renderPlansView = function() {
    const proj = getProject();
    if (AppState.scenario === 'empty' || proj.plans.length === 0) {
      return origRenderPlansView();
    }
    const q = (AppState.planSearch || '').toLowerCase().trim();
    const filteredPlans = proj.plans.filter(p => !q || p.title.toLowerCase().includes(q) || p.number.toLowerCase().includes(q) || p.contentMarkdown.toLowerCase().includes(q));
    const selectedPlan = filteredPlans.find(p => p.id === AppState.selectedPlanId) || filteredPlans[0] || proj.plans[0];
    const isApproved = selectedPlan.status === 'approved' || selectedPlan.status === 'active';
    const isReadonlyPerm = AppState.scenario === 'no_permission';
    const draftContent = AppState.planDraftBuffers[selectedPlan.id] ?? selectedPlan.contentMarkdown;

    const currentPlans = filteredPlans.filter(p => !p.isEarlierVersion);
    const earlierPlans = filteredPlans.filter(p => p.isEarlierVersion);
    const showEarlierPlans = Boolean(q && earlierPlans.length > 0) || Boolean(AppState.collapseState?.plansEarlier) || earlierPlans.some(p => p.id === selectedPlan.id && AppState.collapseState?.plansEarlier);
    const renderPlanItem = p => `
      <div class="plan-list-item ${p.id === selectedPlan.id ? 'selected' : ''}" onclick="selectPlan('${p.id}')">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${escapeHtml(p.number)}</span>
          <span class="badge ${p.status === 'draft' ? 'badge-status-present' : 'badge-status-past'}">${escapeHtml(p.statusLabel)}</span>
        </div>
        <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-top:4px;">${escapeHtml(p.title)}</div>
        <div style="font-size:11px; color:var(--text-muted); margin-top:6px; display:flex; justify-content:space-between;">
          <span>版本: ${escapeHtml(p.version)}</span>
          <span>${escapeHtml(p.date)}</span>
        </div>
      </div>`;
    const currentPlansHtml = window.sliceListWithMore ? window.sliceListWithMore(currentPlans, 'plans-current', renderPlanItem) : currentPlans.map(renderPlanItem).join('');
    const earlierPlansHtml = window.sliceListWithMore ? window.sliceListWithMore(earlierPlans, 'plans-earlier', renderPlanItem) : earlierPlans.map(renderPlanItem).join('');

    return `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="page-title-row"><h1 class="page-title">工作计划书</h1></div>
        <div class="plans-layout">
          <div class="plans-sidebar">
            <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">
              当前在用 (${currentPlans.length})
            </div>
            <input type="search" id="plans-search-input" aria-label="检索计划或文档" placeholder="检索文档标题、编号或正文..."
              value="${escapeHtml(AppState.planSearch)}" oninput="handlePlanSearchInput(this.value)" style="width:100%; margin-bottom:6px;">
            ${filteredPlans.length === 0 ? '<div class="secondary-text" style="padding:12px 4px;">无匹配的计划或文档</div>' : ''}
            ${currentPlansHtml}
            ${earlierPlans.length > 0 ? `
              <button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('plansEarlier')">
                <span>${showEarlierPlans ? '▼' : '▶'} 更早版本 · ${earlierPlans.length} 份</span>
                <span class="secondary-text">${showEarlierPlans ? '收起' : '展开'}</span>
              </button>
              ${showEarlierPlans ? earlierPlansHtml : ''}
            ` : ''}
          </div>

        <div class="plans-reader-pane">
          <div style="border-bottom:1px solid var(--border-light); padding-bottom:16px; margin-bottom:14px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
              <div>
                <span class="badge badge-role-planner">${escapeHtml(selectedPlan.number)}</span>
                <span class="badge ${isApproved ? 'badge-status-past' : 'badge-status-present'}" style="margin-left:6px;">
                  ${isApproved ? '✓ 已批准定稿 (禁止直接覆盖，仅准另存新草案)' : '▶ 编制中草案 (可编辑演示)'}
                </span>
                <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">${escapeHtml(selectedPlan.title)}</h1>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" class="${AppState.planEditMode === 'read' ? 'btn-primary' : 'btn-secondary'}" onclick="setPlanEditMode('read')">只读排版预览</button>
                <button type="button" class="${AppState.planEditMode === 'split' ? 'btn-primary' : 'btn-secondary'}" onclick="setPlanEditMode('split')" ${isReadonlyPerm ? 'disabled' : ''}>源文 + 实时预览双栏编辑</button>
                <button type="button" class="btn-secondary" onclick="navigateTo('workbench')">返回工作台看板</button>
              </div>
            </div>
            <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:12px; color:var(--text-muted); margin-top:8px;">
              <span>制定人: ${escapeHtml(selectedPlan.author)}</span>
              <span>日期: ${escapeHtml(selectedPlan.date)}</span>
              <span>状态: ${escapeHtml(selectedPlan.statusLabel)}</span>
              <span>覆盖工序: ${escapeHtml(selectedPlan.nodeCount)} 个节点</span>
              <span>示例标记: 设计示例，非真实落盘</span>
            </div>
          </div>

          ${AppState.planEditMode === 'split' ? `
            <div class="sp-editor-bar">
              <div>
                <strong>${isApproved ? '已批准版本保护：' : '草稿编辑模式：'}</strong>
                <span>${isApproved ? '原文件已锁定，点击“另存为新草案”将在示例内存中生成新草稿版本，不改写已批准原件。' : '支持左栏修改 Markdown 源文、右栏实时预览排版（仅修改页面内存示例）。'}</span>
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${isApproved
                  ? `<button type="button" class="btn-primary" onclick="savePlanAsNewDraft('${selectedPlan.id}')">另存为新草案 (演示)</button>`
                  : `<button type="button" class="btn-primary" onclick="savePlanDraftInMemory('${selectedPlan.id}')">保存草稿修改 (仅内存演示)</button>`}
                <button type="button" class="btn-secondary" onclick="simulatePlanConflictModal('${selectedPlan.id}')">模拟版本冲突保护</button>
              </div>
            </div>
            <div class="sp-editor-split">
              <div>
                <div class="secondary-text" style="margin-bottom:6px; font-weight:600;">Markdown 源文编辑区</div>
                <textarea id="plan-markdown-editor" class="sp-editor-textarea" oninput="handlePlanMarkdownEdit('${selectedPlan.id}', this.value)">${escapeHtml(draftContent)}</textarea>
              </div>
              <div>
                <div class="secondary-text" style="margin-bottom:6px; font-weight:600;">实时排版预览区</div>
                <div id="plan-live-preview" class="sp-editor-preview-box markdown-rendered-view">
                  ${renderMarkdownToHtml(draftContent)}
                </div>
              </div>
            </div>
          ` : `
            <div class="markdown-rendered-view">
              ${renderMarkdownToHtml(draftContent)}
            </div>
          `}

          <div style="margin-top:24px; padding-top:16px; border-top:1px solid var(--border-light);">
            <div style="font-weight:600; font-size:13px; margin-bottom:8px;">快捷跳转至本计划关联工序:</div>
            <div style="display:flex; gap:10px; flex-wrap:wrap;">
              ${proj.nodes.slice(0, 3).map(n => `<button type="button" class="btn-secondary" onclick="navigateTo('node-detail', { nodeId: '${n.id}' })">[${escapeHtml(n.id)}] ${escapeHtml(n.title)} →</button>`).join('')}
            </div>
          </div>
        </div>
      </div></div>`;
  };

  window.handlePlanSearchInput = function(val) { AppState.planSearch = val; renderCurrentView(); };
  window.setPlanEditMode = function(mode) { AppState.planEditMode = mode; renderCurrentView(); };
  window.handlePlanMarkdownEdit = function(planId, val) {
    AppState.planDraftBuffers[planId] = val;
    const previewEl = document.getElementById('plan-live-preview');
    if (previewEl) previewEl.innerHTML = renderMarkdownToHtml(val);
  };

  window.savePlanDraftInMemory = function(planId) {
    const proj = getProject();
    const plan = proj.plans.find(p => p.id === planId);
    if (!plan) return;
    if (AppState.planDraftBuffers[planId] !== undefined) {
      plan.contentMarkdown = AppState.planDraftBuffers[planId];
    }
    showModal({
      title: '【演示】草稿已在示例内存中更新',
      content: `<p>已更新 <strong>${escapeHtml(plan.title)}</strong> 的页面内存内容，切回只读预览即可查看渲染结果。</p><p class="secondary-text">说明：此为静态结构预览演示，未写入真实磁盘文件。</p>`,
      confirmText: '查看只读预览',
      onConfirm: () => { AppState.planEditMode = 'read'; renderCurrentView(); }
    });
  };

  window.savePlanAsNewDraft = function(planId) {
    const proj = getProject();
    const plan = proj.plans.find(p => p.id === planId);
    if (!plan) return;
    const newId = `${plan.id}-DRAFT-${String(proj.plans.length + 1)}`;
    const newContent = AppState.planDraftBuffers[planId] ?? plan.contentMarkdown;
    proj.plans.unshift({
      id: newId,
      number: `${plan.number}-DRAFT`,
      title: `${plan.title} (新修订草案)`,
      version: 'v0.2 草案',
      date: '刚刚 (示例)',
      status: 'draft',
      statusLabel: '编制中草案',
      coveredStages: plan.coveredStages,
      nodeCount: plan.nodeCount,
      author: '当前用户 (示例另存)',
      contentMarkdown: newContent
    });
    AppState.selectedPlanId = newId;
    AppState.planEditMode = 'read';
    renderCurrentView();
  };

  window.simulatePlanConflictModal = function() {
    showModal({
      title: '【演示】基线版本冲突保护 (保留已输入内容)',
      content: `<p>检测到磁盘文件自打开后已被其他会话更新，系统已阻止直接覆盖。</p>
        <p class="secondary-text" style="margin-top:6px;">您在编辑区编写的内容已完整保留在当前页面内存中，不会丢失。您可选择“另存为新草案”保留修改。</p>`,
      confirmText: '知道了（保留我的输入）'
    });
  };

  /* P09 & P10 局部结构补充：四类任职/交付/观察/核对说明与权限/问答通路状态 */
  const origRenderTeamView = window.renderTeamView;
  window.renderTeamView = function() {
    const baseHtml = origRenderTeamView();
    if (AppState.scenario === 'empty') return baseHtml;
    const summaryTable = `
      <section class="detail-section-card" aria-label="开工、交付、观察与核对四类记录对照">
        <div class="detail-section-title">
          <span>开工登记 · 交付签名 · 采集观察 · 身份核对（四类记录分离结构预览）</span>
          <span class="secondary-text">设计示例，非真实身份核验</span>
        </div>
        <table class="data-table">
          <thead><tr><th>记录类别</th><th>记录来源</th><th>当前项目示例内容</th><th>核对状态</th></tr></thead>
          <tbody>
            <tr><td><strong>1. 开工任职登记</strong></td><td>角色开工前声明</td><td>计划方 (Codex/Qoder)、后端 (dsh)、前端 (反重力)</td><td><span class="badge badge-status-past">✓ 已登记</span></td></tr>
            <tr><td><strong>2. 完工交付签名</strong></td><td>COD/EVD 交付署名</td><td>按实际编写会话与工具署名，模型未取得可核验标识时写“未验证/未知”</td><td><span class="badge badge-status-present">▶ 待独立复核</span></td></tr>
            <tr><td><strong>3. 采集来源观察</strong></td><td>插件/日志只读扫描</td><td>dsh 0.2.7 心跳正常；外部分析助手 (Demo) 产生未登记观察</td><td><span class="badge badge-status-pending">! 1 项待核对</span></td></tr>
            <tr><td><strong>4. 身份一致性核对</strong></td><td>开工登记 × 采集观察比对</td><td>外部分析助手未登记任职即产生观察，已标“身份待核对”</td><td><span class="badge badge-status-pending">需人工确认</span></td></tr>
          </tbody>
        </table>
      </section>
    </div>`;
    return baseHtml.replace(/<\/div>\s*$/, summaryTable);
  };

  const origRenderSettingsView = window.renderSettingsView;
  window.renderSettingsView = function() {
    const baseHtml = origRenderSettingsView();
    if (AppState.scenario === 'empty') return baseHtml;
    const extraSection = `
      <section class="settings-section" aria-label="读取编辑许可与问答通路状态">
        <div class="settings-heading">
          <h2>读取/编辑许可与业务问答通路区别（结构预览）</h2>
          <span class="badge badge-status-past">设计示例，非真实运行数据</span>
        </div>
        <dl class="settings-fields">
          <div><dt>目录读取与编辑许可</dt><dd>${AppState.scenario === 'no_permission' ? '只读受限模式（已禁用文档编辑、归属确认与目录重扫）' : '已授予本地目录读取与受控文档编辑许可（已批准文档仍禁止直接覆盖）'}</dd></div>
          <div><dt>采集健康与扫描来源</dt><dd>dsh 插件监听 + 本地目录规范扫描（已区分正常连接、离线缓存与目录待核对）</dd></div>
          <div><dt>集中业务问答回传通路</dt><dd><span class="quiet-status pending">⚠ 通路未就绪 · 人工承接</span>（自动回传原厂会话尚未验证，当前通过生成决定摘要人工转交）</dd></div>
          <div><dt>原厂工具启停与控制</dt><dd>下一阶段范围（当前面板仅做监控、文档预览编辑与集中问答，不启停外部宿主进程）</dd></div>
        </dl>
      </section>
    </div>`;
    return baseHtml.replace(/<\/div>\s*$/, extraSection);
  };
})();
