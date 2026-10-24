/**
 * C02 前端完整页面结构预览 - 消息提醒与集中业务问答视图控制器 (questions-view.js)
 * 纳入原左侧主导航，与工作台首页、项目切换、P03 工序节点图和 P04 节点详情相互关联。
 * 遵循 DEC-20261024-004 与 STA-20261024-003 要求；单文件严格控制在 500 行以内。
 */
(function initQuestionsViewModule() {
  'use strict';

  /** 集中业务问答与消息提醒示例数据（按项目隔离） */
  const PROJECT_QUESTIONS = {
    'proj-alpha': [
      {
        id: 'Q-20261024-002',
        kind: '业务问题',
        status: 'pending_answer',
        statusLabel: '▶ 待我答复',
        role: 'backend',
        roleName: '后端施工 · dsh',
        nodeId: 'C01-BE-LINK-002',
        title: '隔离样本目录含旧 .c01/project.json 是否允许执行迁移预演？',
        what: '隔离样本目录检测到旧版 .c01/project.json 使用 id 字段而非 projectId，需确认是否在隔离库执行显式迁移预演。',
        whyUser: '涉及旧项目目录格式兼容边界；未经用户确认不得静默改写旧格式文件。',
        impact: '仅阻塞旧格式迁移预演子项；其余合同与只读扫描任务照常推进，不制造全局停工。',
        suggestion: '建议选择“附条件批准”：仅准在隔离测试目录备份后预演，不触碰真实目录。',
        channelNote: '⚠ 自动回传未验证：通路未就绪 · 人工承接（通过交接单/决定文档回传）'
      },
      {
        id: 'NTF-20261024-018',
        kind: '阶段提醒',
        status: 'unread',
        statusLabel: '● 未读提醒',
        role: 'frontend',
        roleName: '前端施工 · 反重力',
        nodeId: 'C02-UI-001',
        title: 'C02 完整页面结构预览已生成，待您审阅页面结构并提调整意见',
        what: '已将首页置顶区、文档预览编辑、消息与业务问答并入原 P01～P10 完整入口，原 P03 节点图完整保留。',
        whyUser: '按 DEC-20261024-004 先行提供完整结构预览，由您查看导航、区域与跳转关系后决定如何调整。',
        impact: '收到您的结构调整意见前，不进入 U3 或真实产品接线。',
        suggestion: '可从工作台看板点击进入工序节点树、节点详情、工作计划书及本问答页体验完整跳转闭环。',
        channelNote: '本地静态预览提醒（平台已显示 displayed ≠ 用户已读）'
      },
      {
        id: 'Q-20261022-001',
        kind: '业务问题',
        status: 'answered',
        statusLabel: '✓ 已答复',
        role: 'planner',
        roleName: '计划方 · Codex',
        nodeId: 'C02-PLN-001',
        title: '工作台看板指示是否并入 C02 需求并归后端实现？',
        what: '确认 2026-10-21 关于工作台与页面生产级精修指示的归属范围。',
        whyUser: '涉及 C01 收口与 C02 需求边界划分。',
        impact: '确认后纳入 C02 后端计划，不阻塞 C01 复跑。',
        suggestion: '并入 C02 需求，实现归 backend/C02。',
        channelNote: '已由 DEC-20261022-005 确认归档'
      },
      {
        id: 'Q-20261019-001',
        kind: '业务问题',
        status: 'answered',
        statusLabel: '✓ 已答复',
        role: 'backend',
        roleName: '后端施工 · dsh',
        nodeId: 'C01-BE-LINK-002',
        title: '历史 32 条 occurred_at 为空的旧采集记录是否回溯补写？',
        what: '0.2.5 旧插件产生的 32 条历史记录缺少 occurred_at 字段。',
        whyUser: '涉及真实历史库只读不可篡改原则。',
        impact: '不回溯修改历史行，仅在新版本修复采集并如实披露。',
        suggestion: '按 DEC-20261019-004 披露保留原样，不回溯改写。',
        channelNote: '已由 DEC-20261019-004 确认归档'
      }
    ],
    'proj-beta': [
      {
        id: 'Q-ECOMM-001',
        kind: '业务问题',
        status: 'answered',
        statusLabel: '✓ 已答复',
        role: 'frontend',
        roleName: '前端开发 · Bob',
        nodeId: 'ECOMM-002',
        title: '离线购物车优惠券叠加顺序是否按满减优先结算？',
        what: '结算组件存在满减券与折扣券同时勾选场景，需确认默认计算顺序。',
        whyUser: '影响订单应付金额展示规则。',
        impact: '仅影响结算抽屉折算预览行。',
        suggestion: '建议先计算满减再计算折扣，并在明细行注明。',
        channelNote: '示例项目历史已答复问题（设计示例，非真实运行数据）'
      }
    ],
    'proj-chinese-space': []
  };

  const QUESTION_STAGES = [
    { id: 1, label: '1. 已请求', desc: '施工角色发起结构化业务问题，绑定当前项目、工序节点与任职编号。' },
    { id: 2, label: '2. 待转交(人工承接)', desc: '自动回传通路未验证就绪前，系统明确标记“通路未就绪 · 人工承接”，不伪造已自动送达。' },
    { id: 3, label: '3. 已送达面板', desc: '问题与阶段提醒进入本产品面板队列；区分系统显示状态与用户实际已读状态。' },
    { id: 4, label: '4. 待用户答复', desc: '展示是什么、为什么由你定、不决定的影响、建议方案四要素；无答复仅阻塞相关子项。' },
    { id: 5, label: '5. 已答复(含范围)', desc: '用户提交决定与适用范围/期限（演示内存保存，版本变更后旧答复不串用）。' },
    { id: 6, label: '6. 已回传(待确认)', desc: '生成可复制的结构化决定摘要供人工转交对应会话，等待接收方确认回执。' },
    { id: 7, label: '7. 对方已收到(ACK)', desc: '施工角色确认收到决定回执（仅代表收到，不等于外部已执行完成）。' },
    { id: 8, label: '8. 执行结果已声明', desc: '施工方提交执行结果与证据引用（来源执行声明不等于计划方独立验收通过）。' }
  ];

  window.getProjectQuestions = function(projId) {
    return PROJECT_QUESTIONS[projId] || [];
  };

  window.syncQuestionBadge = function() {
    const badge = document.getElementById('sidebar-question-count');
    if (!badge) return;
    const list = window.getProjectQuestions(AppState.currentProjectId);
    const pendingCount = list.filter(q => q.status === 'pending_answer' || q.status === 'unread').length;
    badge.textContent = String(pendingCount);
    badge.style.display = pendingCount > 0 ? 'inline-block' : 'none';
  };

  window.renderQuestionsView = function() {
    const proj = getProject();
    const list = window.getProjectQuestions(proj.id);
    if (AppState.scenario === 'empty' || list.length === 0) {
      return `
        <div class="empty-state-card">
          <h2>暂无消息提醒或业务问题</h2>
          <p>当前项目（${escapeHtml(proj.name)}）没有待处理的业务问题或阶段提醒。</p>
          <div style="display:flex; justify-content:center; gap:10px;">
            <button type="button" class="btn-secondary" onclick="navigateTo('workbench')">返回工作台看板</button>
            <button type="button" class="btn-primary" onclick="setScenario('normal')">恢复正常示例</button>
          </div>
        </div>`;
    }
    const q = (AppState.questionSearch || '').toLowerCase().trim();
    const matched = list.filter(item => !q || item.title.toLowerCase().includes(q) || item.id.toLowerCase().includes(q) || item.what.toLowerCase().includes(q) || item.roleName.toLowerCase().includes(q));
    const pendingItems = matched.filter(item => item.status !== 'answered');
    const answeredItems = matched.filter(item => item.status === 'answered');
    const selected = matched.find(item => item.id === AppState.selectedQuestionId) || list.find(item => item.id === AppState.selectedQuestionId) || list[0];
    const activeStage = QUESTION_STAGES.find(s => s.id === AppState.questionActiveStage) || QUESTION_STAGES[5];
    const prevLabel = PAGE_TITLES[AppState.previousPage] || '首页';
    const showAnswered = Boolean(q && answeredItems.length > 0) || Boolean(AppState.collapseState?.questionsAnswered) || (pendingItems.length === 0 && answeredItems.some(i => i.id === AppState.selectedQuestionId && AppState.collapseState?.questionsAnswered));
    const renderQItem = item => `
      <div class="plan-list-item ${item.id === selected.id ? 'selected' : ''}" onclick="selectQuestionItem('${item.id}')">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${escapeHtml(item.id)}</span>
          <span class="badge ${item.status === 'answered' ? 'badge-status-past' : 'badge-status-present'}">${escapeHtml(item.statusLabel)}</span>
        </div>
        <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-top:4px;">${escapeHtml(item.title)}</div>
        <div style="font-size:11px; color:var(--text-muted); margin-top:6px; display:flex; justify-content:space-between;">
          <span>${escapeHtml(item.roleName)}</span>
          <span>节点: ${escapeHtml(item.nodeId)}</span>
        </div>
      </div>`;
    const pendingSliced = window.sliceListWithMore ? window.sliceListWithMore(pendingItems, 'q-pending', renderQItem) : pendingItems.map(renderQItem).join('');
    const answeredSliced = window.sliceListWithMore ? window.sliceListWithMore(answeredItems, 'q-answered', renderQItem) : answeredItems.map(renderQItem).join('');

    return `
      <div style="display:flex; flex-direction:column; gap:16px;">
        <div class="page-title-row">
          <div>
            <h1 class="page-title">消息与业务问答</h1>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn-secondary" onclick="navigateTo('${escapeHtml(AppState.previousPage || 'workbench')}')">← 返回 ${escapeHtml(prevLabel)}</button>
            <button type="button" class="btn-secondary" onclick="navigateTo('node-detail', { nodeId: '${escapeHtml(selected.nodeId)}' })">查看关联节点 (${escapeHtml(selected.nodeId)}) →</button>
          </div>
        </div>

        <div class="plans-layout">
          <div class="plans-sidebar">
            <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">
              待处理 (${pendingItems.length})
            </div>
            <input type="search" id="questions-search-input" aria-label="搜索问题" placeholder="搜索问题或编号..."
              value="${escapeHtml(AppState.questionSearch || '')}" oninput="handleQuestionSearchInput(this.value)" style="width:100%; margin-bottom:6px;">
            ${matched.length === 0 ? '<div class="secondary-text" style="padding:12px 4px;">暂无匹配的消息或业务问题</div>' : ''}
            ${pendingItems.length > 0 ? pendingSliced : (matched.length > 0 ? '<div class="secondary-text" style="padding:6px 4px;">当前无待处理项</div>' : '')}
            ${answeredItems.length > 0 ? `
              <button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('questionsAnswered')">
                <span>${showAnswered ? '▼' : '▶'} 已答复 · ${answeredItems.length} 条</span>
                <span class="secondary-text">${showAnswered ? '收起' : '展开'}</span>
              </button>
              ${showAnswered ? answeredSliced : ''}
            ` : ''}
          </div>

          <div class="plans-reader-pane">
            <div style="border-bottom:1px solid var(--border-light); padding-bottom:14px; margin-bottom:14px;">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
                <div>
                  <span class="badge badge-role-${escapeHtml(selected.role)}">${escapeHtml(selected.roleName)}</span>
                  <span class="badge badge-status-pending" style="margin-left:6px;">${escapeHtml(selected.channelNote)}</span>
                  <h2 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">${escapeHtml(selected.title)}</h2>
                </div>
                <button type="button" class="btn-subtle" onclick="navigateTo('nodetree', { nodeId: '${escapeHtml(selected.nodeId)}' })">在工序节点图中定位 →</button>
              </div>
            </div>

            <div class="sp-q-grid">
              <div class="sp-q-box"><strong>1. 是什么（问题事实）</strong>${escapeHtml(selected.what)}</div>
              <div class="sp-q-box"><strong>2. 为什么必须由你决定</strong>${escapeHtml(selected.whyUser)}</div>
              <div class="sp-q-box"><strong>3. 不决定的影响（仅阻塞相关子项）</strong>${escapeHtml(selected.impact)}</div>
              <div class="sp-q-box"><strong>4. 建议方案</strong>${escapeHtml(selected.suggestion)}</div>
            </div>

            <div class="detail-section-card" style="margin-bottom:14px;">
              <div class="detail-section-title">
                <span>您的答复与决定（示例内存演示 · 不伪造自动送达）</span>
                <span class="secondary-text">设计示例，非真实运行数据</span>
              </div>
              <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
                <label style="font-size:13px; color:var(--text-muted);">决定类型:</label>
                <select onchange="AppState.questionDecisionOption = this.value" ${AppState.scenario === 'no_permission' ? 'disabled' : ''}>
                  <option value="附条件批准（限定隔离目录与 R0 期限）">附条件批准（限定隔离目录与 R0 期限）</option>
                  <option value="批准">批准</option>
                  <option value="拒绝并要求调整">拒绝并要求调整</option>
                </select>
              </div>
              <textarea id="question-reply-input" rows="3" style="width:100%;" oninput="AppState.questionReplyDraft = this.value" ${AppState.scenario === 'no_permission' ? 'disabled' : ''}>${escapeHtml(AppState.questionReplyDraft)}</textarea>
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <span class="secondary-text">由于当前工具回传通路未验证就绪，保存后将标记为“待人工转交”，不假报已自动执行。</span>
                <button type="button" class="btn-primary" onclick="submitQuestionAnswerDemo('${selected.id}')" ${AppState.scenario === 'no_permission' ? 'disabled' : ''}>保存答复并生成人工转交摘要（演示）</button>
              </div>
            </div>

            <div class="detail-section-card">
              <div class="detail-section-title">
                <span>问题回传与执行状态轨迹（点击阶段查看说明 · 严禁用单个“已完成”混同）</span>
                <span class="badge badge-status-present">当前阶段：${escapeHtml(activeStage.label)}</span>
              </div>
              <div class="sp-trajectory-bar">
                ${QUESTION_STAGES.map(st => `
                  <button type="button" class="sp-stage-chip ${st.id === activeStage.id ? 'active' : ''}" onclick="setQuestionStage(${st.id})">
                    ${escapeHtml(st.label)}
                  </button>
                `).join('')}
              </div>
              <p class="secondary-text">${escapeHtml(activeStage.desc)}</p>
            </div>
          </div>
        </div>
      </div>`;
  };

  window.selectQuestionItem = function(qId) {
    AppState.selectedQuestionId = qId;
    renderCurrentView();
  };

  window.setQuestionStage = function(stageId) {
    AppState.questionActiveStage = stageId;
    renderCurrentView();
  };

  window.submitQuestionAnswerDemo = function(qId) {
    const list = window.getProjectQuestions(AppState.currentProjectId);
    const item = list.find(q => q.id === qId);
    if (!item) return;
    item.status = 'answered';
    item.statusLabel = '✓ 已答复(待人工转交)';
    AppState.questionActiveStage = 6;
    window.syncQuestionBadge();
    renderCurrentView();
    showModal({
      title: '【演示】已记录答复并生成人工转交摘要',
      content: `
        <div>
          <p>问题单 <strong>${escapeHtml(item.id)}</strong> 已在页面示例内存中更新为“已答复（待人工转交）”。</p>
          <pre style="margin-top:8px; padding:10px; background:var(--bg-card-subtle); border:1px solid var(--border-light); white-space:pre-wrap; font-size:12px;">[人工转交摘要] 问题 ${escapeHtml(item.id)} (${escapeHtml(item.nodeId)})
决定：${escapeHtml(AppState.questionDecisionOption)}
答复说明：${escapeHtml(AppState.questionReplyDraft)}
回传状态：通路未就绪 · 请人工粘贴至对应施工会话</pre>
        </div>`,
      confirmText: '好的'
    });
  };

  const origRenderCurrentView = window.renderCurrentView;
  window.renderCurrentView = function() {
    if (AppState.currentPage !== 'questions' || AppState.scenario === 'loading') {
      origRenderCurrentView();
      return;
    }
    const container = document.getElementById('viewport-container');
    if (!container) return;
    container.innerHTML = window.renderQuestionsView();
    bindViewEvents();
    updateTopBar();
  };
})();
