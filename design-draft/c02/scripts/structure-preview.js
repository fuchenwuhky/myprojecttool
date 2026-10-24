/**
 * C02 前端完整页面结构预览扩展控制器 (structure-preview.js)
 * 在保留原 P01～P10 全部页面、P03 节点图/4级树、P04 详情返回、P08 原始记录的基础上，
 * 将本轮首页重点置顶、文档检索与预览中编辑、四类成员核对、设置来源健康及融入统一入口。
 * 遵循 DEC-20261024-004 与 STA-20261024-003 要求；单文件严格控制在 500 行以内。
 */
(function initStructurePreviewExtension() {
  'use strict';

  PAGE_TITLES['questions'] = '消息与业务问答';

  Object.assign(AppState, {
    planSearch: '',
    planEditMode: 'read',
    planDraftBuffers: {},
    selectedQuestionId: 'Q-20261024-002',
    questionActiveStage: 6,
    questionReplyDraft: '同意仅在隔离测试目录备份原件并核验 SHA-256 后预演 specVersion: 2 迁移；真实环境窗口另行申请。',
    questionDecisionOption: '附条件批准（限定隔离目录与 R0 期限）'
  });

  const origUpdateTopBar = window.updateTopBar;
  window.updateTopBar = function() {
    origUpdateTopBar();
    if (window.syncQuestionBadge) window.syncQuestionBadge();
  };

  const origSwitchProject = window.switchProject;
  window.switchProject = function(projectId) {
    AppState.planSearch = '';
    AppState.planEditMode = 'read';
    const qList = window.getProjectQuestions ? window.getProjectQuestions(projectId) : [];
    AppState.selectedQuestionId = qList.length > 0 ? qList[0].id : null;
    origSwitchProject(projectId);
    if (window.syncQuestionBadge) window.syncQuestionBadge();
  };

  const origNavigateTo = window.navigateTo;
  window.navigateTo = function(pageId, options = {}) {
    if (pageId === 'questions' && AppState.currentPage !== 'questions') {
      AppState.previousPage = AppState.currentPage;
    }
    if (options.questionId) {
      AppState.selectedQuestionId = options.questionId;
    }
    origNavigateTo(pageId, options);
  };

  /* P01 扩展：在原项目选择页底部追加模板初始化预演示例卡 */
  const origRenderProjectSelectView = window.renderProjectSelectView;
  window.renderProjectSelectView = function() {
    const baseHtml = origRenderProjectSelectView();
    if (AppState.scenario === 'empty') return baseHtml;
    const templateSection = `
      <section class="sp-template-box" aria-label="项目文档与协作模板初始化示例">
        <div class="block-title">
          <span>文档与协作模板初始化预演（结构预览示例 · 不写真实磁盘）</span>
          <span class="badge badge-status-past">设计示例，非真实运行数据</span>
        </div>
        <p class="secondary-text">创建新项目或为既有项目补齐规范时，可先预览将生成的目录与模板清单（<code>AGENTS.md</code>、<code>docs/collaboration/</code>、<code>.c01/project.json</code> 等），确认无冲突后再执行初始化。</p>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button type="button" class="btn-secondary" onclick="showTemplateInitPreviewModal()">预览标准模板生成清单（演示）</button>
          <button type="button" class="btn-subtle" onclick="navigateTo('settings')">查看当前项目目录检查 →</button>
        </div>
      </section>
    </div>`;
    return baseHtml.replace(/<\/div>\s*$/, templateSection);
  };

  window.showTemplateInitPreviewModal = function() {
    showModal({
      title: '【演示】项目协作模板初始化预演清单',
      content: `
        <div style="display:flex;flex-direction:column;gap:10px;">
          <p class="secondary-text">目标路径：<code>D:/projects/sample-third-project</code>（预演模式，未在真实磁盘创建目录）</p>
          <table class="data-table">
            <thead><tr><th>拟生成文件/目录</th><th>用途说明</th><th>预演状态</th></tr></thead>
            <tbody>
              <tr><td><code>.c01/project.json</code></td><td>项目基础信息、周期与阶段索引</td><td><span class="badge badge-status-past">✓ 可新建</span></td></tr>
              <tr><td><code>AGENTS.md</code></td><td>项目智能体工作入口与当前有效决定摘要</td><td><span class="badge badge-status-past">✓ 可新建</span></td></tr>
              <tr><td><code>docs/work-items/2026/C02/</code></td><td>计划(plan)、路线(route)、交接(handoff)、交付(delivery)</td><td><span class="badge badge-status-past">✓ 可新建</span></td></tr>
            </tbody>
          </table>
          <p class="secondary-text">说明：本弹窗仅为结构预览演示，不会写入任何本地文件夹。</p>
        </div>`,
      confirmText: '关闭预演'
    });
  };

  /* P02 扩展：工作台看板置顶“待你决定 / 受阻与缺口 / 阶段完成度”，保留原三泳道与底部摘要 */
  const origRenderWorkbenchView = window.renderWorkbenchView;
  window.renderWorkbenchView = function() {
    const baseHtml = origRenderWorkbenchView();
    if (AppState.scenario === 'empty' || getProject().nodes.length === 0) return baseHtml;
    const proj = getProject();
    const pendingRecords = proj.rawRecords.filter(r => r.status === 'pending');
    const questions = (window.getProjectQuestions ? window.getProjectQuestions(proj.id) : [])
      .filter(q => q.status === 'pending_answer' || q.status === 'unread');
    const completedNodes = proj.nodes.filter(n => n.status === 'completed').length;

    const topPriorityHtml = `
      <div class="sp-preview-notice">
        <span><strong>结构预览说明（临时推荐布局，待您调整）：</strong>已将“待你决定”与“受阻/缺口及完成度”置顶，下方完整保留原三角色泳道看板；首页不放审批、编辑或改归属表单，点击后进入对应完整页处理。</span>
        <span class="badge badge-status-past">设计示例，非真实运行数据</span>
      </div>
      <div class="sp-priority-grid" id="workbench-priority-top">
        <section class="sp-priority-card sp-focus">
          <div class="block-title">
            <span>待你决定与确认（置顶摘要）</span>
            <span class="badge badge-status-present">▶ ${questions.length + pendingRecords.length} 项待处理</span>
          </div>
          ${questions.length > 0 ? questions.map(q => `
            <div class="sp-priority-item">
              <div class="sp-priority-item-main">
                <strong>[${escapeHtml(q.kind)}] ${escapeHtml(q.title)}</strong>
                <span class="secondary-text">${escapeHtml(q.roleName)} · 关联节点 ${escapeHtml(q.nodeId)}</span>
              </div>
              <button type="button" class="btn-secondary" onclick="navigateTo('questions', { questionId: '${q.id}' })">去消息与问答页 →</button>
            </div>`).join('') : '<p class="secondary-text">当前无待答复业务问题。</p>'}
          ${pendingRecords.length > 0 ? `
            <div class="sp-priority-item">
              <div class="sp-priority-item-main">
                <strong>[待核对归属] ${pendingRecords.length} 条原始采集记录待确认所属任务</strong>
                <span class="secondary-text">${escapeHtml(recordSummary(pendingRecords[0]))}</span>
              </div>
              <button type="button" class="btn-secondary" onclick="AppState.rawRecordsTab='pending'; navigateTo('raw-records')">去原始记录页核对 →</button>
            </div>` : ''}
        </section>

        <section class="sp-priority-card">
          <div class="block-title">
            <span>受阻/识别缺口 &amp; 阶段进度摘要</span>
            <span class="quiet-status">仅汇总跳转 · 不造第二套口径</span>
          </div>
          <div class="sp-same-source-strip">
            <div class="sp-same-source-cell"><span class="secondary-text">已验收节点</span><strong>${completedNodes} / ${proj.nodes.length}</strong></div>
            <div class="sp-same-source-cell"><span class="secondary-text">进行中节点</span><strong>${proj.nodes.filter(n => n.status === 'in_progress').length} 项</strong></div>
            <div class="sp-same-source-cell"><span class="secondary-text">采集与目录状态</span><strong>${proj.collectorStatus.connected ? '● 采集正常' : '○ 采集离线'}</strong></div>
          </div>
          <div class="sp-priority-item">
            <div class="sp-priority-item-main">
              <strong>[目录与来源检查] ${escapeHtml(proj.directoryCompliance.noticeMessage)}</strong>
              <span class="secondary-text">问答回传状态：自动回传未验证（通路未就绪 · 人工承接）</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn-subtle" onclick="navigateTo('nodetree')">看工序节点图 →</button>
              <button type="button" class="btn-subtle" onclick="navigateTo('settings')">查系统设置 →</button>
            </div>
          </div>
        </section>
      </div>`;

    return baseHtml.replace('<!-- 角色泳道看板 -->', topPriorityHtml + '\n      <!-- 角色泳道看板 -->');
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

    return `
      <div class="plans-layout">
        <div class="plans-sidebar">
          <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">
            计划书与项目文档库 (${filteredPlans.length}/${proj.plans.length})
          </div>
          <input type="search" id="plans-search-input" aria-label="检索计划或文档" placeholder="检索文档标题、编号或正文..."
            value="${escapeHtml(AppState.planSearch)}" oninput="handlePlanSearchInput(this.value)" style="width:100%; margin-bottom:6px;">
          ${filteredPlans.length > 0 ? filteredPlans.map(p => `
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
            </div>
          `).join('') : '<div class="secondary-text" style="padding:12px 4px;">无匹配的计划或文档</div>'}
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
              ${proj.nodes.slice(0, 3).map(n => `
                <button type="button" class="btn-secondary" onclick="navigateTo('node-detail', { nodeId: '${n.id}' })">
                  [${escapeHtml(n.id)}] ${escapeHtml(n.title)} →
                </button>
              `).join('')}
            </div>
          </div>
        </div>
      </div>`;
  };

  window.handlePlanSearchInput = function(val) {
    AppState.planSearch = val;
    renderCurrentView();
  };

  window.setPlanEditMode = function(mode) {
    AppState.planEditMode = mode;
    renderCurrentView();
  };

  window.handlePlanMarkdownEdit = function(planId, val) {
    AppState.planDraftBuffers[planId] = val;
    const previewEl = document.getElementById('plan-live-preview');
    if (previewEl) {
      previewEl.innerHTML = renderMarkdownToHtml(val);
    }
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
