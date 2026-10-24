/**
 * P05 工作计划：左侧计划列表与右侧 Markdown 阅读区；没有计划时显示空态。
 */

/** 渲染工作计划页：无计划显示空态，有计划时渲染列表与正文。 */
function renderPlansView() {
  const proj = getProject();
  if (proj.plans.length === 0) return renderPlansEmpty();
  const selected = proj.plans.find(/** 找当前计划。 */ (plan) => plan.id === AppState.selectedPlanId) || proj.plans[0];
  return `
    <div class="plans-layout">
      ${renderPlanList(proj.plans, selected)}
      ${renderPlanReader(selected)}
    </div>
  `;
}

/** 计划页空态：指向 plans/ 目录命名规范。 */
function renderPlansEmpty() {
  return `
    <div class="empty-state-card">
      <h2>尚未产生计划书</h2>
      <p>请在 <code>plans/</code> 目录下按 PLN-编号-标题.md 规范编制计划书。</p>
    </div>
  `;
}

/** 左栏计划列表。 */
function renderPlanList(plans, selected) {
  return `
    <div class="plans-sidebar">
      <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">计划书列表 (${plans.length})</div>
      ${plans.map(/** 渲染一条计划。 */ (plan) => renderPlanListItem(plan, selected)).join('')}
    </div>
  `;
}

/** 单条计划列表项：编号、状态、标题、版本与日期。 */
function renderPlanListItem(plan, selected) {
  return `
    <div class="plan-list-item ${plan.id === selected.id ? 'selected' : ''}" onclick="selectPlan('${escapeHtml(plan.id)}')">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${escapeHtml(plan.number || '未编号')}</span>
        <span class="badge badge-status-past">${escapeHtml(plan.statusLabel || '已登记')}</span>
      </div>
      <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-top:4px;">${escapeHtml(plan.title || '未命名计划')}</div>
      <div style="font-size:11px; color:var(--text-muted); margin-top:6px; display:flex; justify-content:space-between;">
        <span>版本: ${escapeHtml(plan.version || '未提供')}</span>
        <span>${escapeHtml(plan.date || '日期未提供')}</span>
      </div>
    </div>
  `;
}

/** 右栏阅读区：头部元数据与 Markdown 正文。 */
function renderPlanReader(plan) {
  return `
    <div class="plans-reader-pane">
      <div style="border-bottom:1px solid var(--border-light); padding-bottom:16px; margin-bottom:16px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start;">
          <div>
            <span class="badge badge-role-planner">${escapeHtml(plan.number || '未编号')}</span>
            <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">${escapeHtml(plan.title || '未命名计划')}</h1>
          </div>
          <button class="btn-secondary" onclick="navigateTo('workbench')">返回工作台看板</button>
        </div>
        <div style="display:flex; gap:16px; font-size:12px; color:var(--text-muted); margin-top:8px;">
          <span>制定人: ${escapeHtml(plan.author || '未提供')}</span>
          <span>日期: ${escapeHtml(plan.date || '未提供')}</span>
          <span>状态: ${escapeHtml(plan.statusLabel || '未提供')}</span>
          <span>覆盖工序: ${escapeHtml(String(plan.nodeCount || 0))} 个节点</span>
        </div>
      </div>
      <div class="markdown-rendered-view">${renderMarkdownToHtml(plan.contentMarkdown || '')}</div>
    </div>
  `;
}

/** 切换计划：只写回选中编号，不复制正文。 */
function selectPlan(planId) {
  AppState.selectedPlanId = planId;
  renderCurrentView();
}
