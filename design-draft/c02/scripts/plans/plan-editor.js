/**
 * 档案馆（前工作计划书）阅读预览与大弹窗排版直接编辑控制器 (scripts/plans/plan-editor.js)
 * 遵循 STA-20261024-016 要求：
 * 1. 侧栏与页标题均改为「档案馆」，承载协作约定 v1.7 §3.1 二十种文档分类；
 * 2. 左侧展示 20 类手风琴折叠行，当前选中文档所在分类默认展开，空类显示「这一类还没有文档」；
 * 3. 右侧保持排版阅读预览，各分类文档均可在近整页大弹窗内直接在排版正文上改字；
 * 4. 保存后转回 Markdown，已批准定稿文档走「修订并另存」生成新草稿，不覆盖原件。
 */

let activeModalState = null;

/** 确保档案馆排版编辑弹窗的基础样式已生效（已由 styles/components.css 静态加载）。 */
function ensurePlanEditorStyles() {
  // 基础样式已在 components.css 声明
}

/** 渲染单个文档列表条目 HTML。 */
function renderSinglePlanListItem(p, selectedPlanId) {
  const isSelected = p.id === selectedPlanId;
  const badgeClass = p.status === 'draft' ? 'badge-status-present' : 'badge-status-past';
  return `<div class="plan-list-item ${isSelected ? 'selected' : ''}" onclick="selectPlan('${p.id}')">
    <div style="display:flex; justify-content:space-between; align-items:center;">
      <span style="font-family:var(--font-mono); font-size:11px; color:var(--text-muted);">${escapeHtml(p.number)}</span>
      <span class="badge ${badgeClass}">${escapeHtml(p.statusLabel)}</span>
    </div>
    <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-top:4px;">${escapeHtml(p.title)}</div>
    <div style="font-size:11px; color:var(--text-muted); margin-top:6px; display:flex; justify-content:space-between;">
      <span>版本: ${escapeHtml(p.version)}</span>
      <span>${escapeHtml(p.date)}</span>
    </div>
  </div>`;
}

/** 切换指定文档类别的展开与收起状态。 */
function toggleArchiveCategory(prefix) {
  if (!AppState.expandedArchiveCategories) AppState.expandedArchiveCategories = {};
  const current = AppState.expandedArchiveCategories[prefix];
  AppState.expandedArchiveCategories[prefix] = !current;
  renderCurrentView();
}
window.toggleArchiveCategory = toggleArchiveCategory;

/** 判定指定分类当前是否应当处于展开状态。 */
function isCategoryExpanded(prefix, selectedPrefix, hasQuery, matchedPrefixes) {
  if (hasQuery) return matchedPrefixes.includes(prefix);
  if (AppState.expandedArchiveCategories && AppState.expandedArchiveCategories[prefix] !== undefined) {
    return Boolean(AppState.expandedArchiveCategories[prefix]);
  }
  return prefix === selectedPrefix;
}

/** 渲染档案馆单个分类分组及其子文档列表。 */
function renderArchiveCategoryGroup(cat, catDocs, isExpanded, selectedPlanId) {
  const headerHtml = `<div class="archive-cat-header ${isExpanded ? 'expanded' : ''}" onclick="toggleArchiveCategory('${cat.prefix}')">
    <div class="archive-cat-title">
      <span class="archive-cat-arrow">${isExpanded ? '▼' : '▶'}</span>
      <span class="badge badge-mono archive-cat-prefix">${escapeHtml(cat.prefix)}</span>
      <span class="archive-cat-name">${escapeHtml(cat.name)}</span>
    </div>
    <span class="archive-cat-count">${catDocs.length} 份</span>
  </div>`;

  if (!isExpanded) return headerHtml;

  if (catDocs.length === 0) {
    return `${headerHtml}<div class="archive-cat-body">
      <div class="secondary-text" style="padding:6px 12px; font-size:12px;">这一类还没有文档</div>
    </div>`;
  }

  let itemsHtml = '';
  for (const d of catDocs) {
    itemsHtml += renderSinglePlanListItem(d, selectedPlanId);
  }
  return `${headerHtml}<div class="archive-cat-body">${itemsHtml}</div>`;
}

/** 渲染档案馆左侧分类与文档列表侧栏。 */
function renderPlanSidebar(params) {
  const { groups, selectedDoc, hasQuery, matchedPrefixes, totalFiltered } = params;
  const groupsHtml = [];
  for (const cat of ARCHIVE_CATEGORIES) {
    const catDocs = groups[cat.prefix] || [];
    const isExpanded = isCategoryExpanded(cat.prefix, selectedDoc.prefix, hasQuery, matchedPrefixes);
    groupsHtml.push(renderArchiveCategoryGroup(cat, catDocs, isExpanded, selectedDoc.id));
  }

  return `<div class="plans-sidebar">
    <input type="search" id="plans-search-input" aria-label="检索计划或文档" placeholder="检索文档标题、编号或正文..." value="${escapeHtml(AppState.planSearch || '')}" oninput="handlePlanSearchInput(this.value)" style="width:100%; margin-bottom:8px;">
    ${hasQuery && totalFiltered === 0 ? '<div class="secondary-text" style="padding:12px 4px;">无匹配的文档</div>' : ''}
    <div class="archive-categories-list" style="display:flex; flex-direction:column; gap:2px;">
      ${groupsHtml.join('')}
    </div>
  </div>`;
}

/** 渲染档案馆右侧排版阅读预览区。 */
function renderPlanReaderPane(selectedPlan, proj, isApproved, isReadonlyPerm) {
  const statusBadge = isApproved
    ? '<span class="badge badge-status-past" style="margin-left:6px;">✓ 已批准定稿 (禁止直接覆盖)</span>'
    : '<span class="badge badge-status-present" style="margin-left:6px;">▶ 编制中草案</span>';
  const editBtn = isApproved
    ? `<button type="button" class="btn-primary" id="btn-plan-revise" onclick="openPlanEditorModal('${selectedPlan.id}', 'newDraft')" ${isReadonlyPerm ? 'disabled' : ''}>修订并另存</button>`
    : `<button type="button" class="btn-primary" id="btn-plan-edit" onclick="openPlanEditorModal('${selectedPlan.id}', 'edit')" ${isReadonlyPerm ? 'disabled' : ''}>编辑</button>`;

  const cat = getArchiveCategory(selectedPlan.prefix);
  return `<div class="plans-reader-pane">
    <div style="border-bottom:1px solid var(--border-light); padding-bottom:16px; margin-bottom:14px;">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
        <div>
          <span class="badge badge-role-planner">${escapeHtml(cat.prefix)} ${escapeHtml(cat.name)}</span>
          <span class="badge badge-mono" style="margin-left:4px;">${escapeHtml(selectedPlan.number)}</span>
          ${statusBadge}
          <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">${escapeHtml(selectedPlan.title)}</h1>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${editBtn}
          <button type="button" class="btn-secondary" id="btn-plan-return-workbench" onclick="navigateTo('workbench')">返回工作台</button>
        </div>
      </div>
      <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:12px; color:var(--text-muted); margin-top:8px;">
        <span>制定人: ${escapeHtml(selectedPlan.author)}</span>
        <span>日期: ${escapeHtml(selectedPlan.date)}</span>
        <span>状态: ${escapeHtml(selectedPlan.statusLabel)}</span>
        <span>版本: ${escapeHtml(selectedPlan.version)}</span>
      </div>
    </div>
    <div class="markdown-rendered-view" id="plan-reader-content">${renderMarkdownToHtml(selectedPlan.contentMarkdown)}</div>
    <div style="margin-top:20px; padding-top:12px; border-top:1px solid var(--border-light); font-size:12px; color:var(--text-muted);">
      示例数据 · 按协作约定 v1.7 §3.1 二十种文档分类统一归档与排版编辑，未读取真实库且不会改动真实文件。
    </div>
  </div>`;
}

/** 过滤匹配查询条件的文档列表。 */
function filterPlansByQuery(plans, q) {
  if (!q) return plans;
  const result = [];
  for (const p of plans) {
    const t = (p.title || '').toLowerCase();
    const n = (p.number || '').toLowerCase();
    const c = (p.contentMarkdown || '').toLowerCase();
    if (t.includes(q) || n.includes(q) || c.includes(q)) {
      result.push(p);
    }
  }
  return result;
}

/** 定位当前选中的文档条目。 */
function findSelectedPlan(plans, defaultPlan, targetId) {
  for (const p of plans) {
    if (p.id === targetId) return p;
  }
  return plans[0] || defaultPlan;
}

/** 收集检索命中文档所在的所有分类前缀集合。 */
function collectMatchedPrefixes(filteredPlans) {
  const prefixes = [];
  for (const p of filteredPlans) {
    if (!prefixes.includes(p.prefix)) prefixes.push(p.prefix);
  }
  return prefixes;
}

/** 渲染档案馆主视图 (P05)。 */
function renderPlansView() {
  ensurePlanEditorStyles();
  const proj = getProject();
  ensureArchiveDocsLoaded(proj);

  if (AppState.scenario === 'empty' || proj.plans.length === 0) {
    return `<div style="text-align:center; padding:60px 20px; background:#FFFFFF; border:1px solid var(--border-light); border-radius:8px;">
      <h2 style="font-size:18px; color:var(--text-main);">档案馆暂无文档</h2>
      <p style="color:var(--text-muted); margin-top:8px; font-size:13px;">请在 docs/ 目录下按协作约定文档分类编制各阶段记录。</p>
      <button class="btn-primary" style="margin-top:16px;" onclick="setScenario('normal')">恢复示例档案</button>
    </div>`;
  }

  const q = (AppState.planSearch || '').toLowerCase().trim();
  const filteredPlans = filterPlansByQuery(proj.plans, q);
  const selectedDoc = findSelectedPlan(filteredPlans, proj.plans[0], AppState.selectedPlanId);
  const isApproved = selectedDoc.status === 'approved' || selectedDoc.status === 'active';
  const isReadonlyPerm = AppState.scenario === 'no_permission';
  const groups = groupArchiveDocs(filteredPlans);
  const matchedPrefixes = collectMatchedPrefixes(filteredPlans);

  const sidebarHtml = renderPlanSidebar({
    groups,
    selectedDoc,
    hasQuery: Boolean(q),
    matchedPrefixes,
    totalFiltered: filteredPlans.length
  });
  const readerHtml = renderPlanReaderPane(selectedDoc, proj, isApproved, isReadonlyPerm);

  return `<div style="display:flex; flex-direction:column; gap:12px;">
    <div class="page-title-row"><h1 class="page-title">档案馆</h1></div>
    <div class="plans-layout">${sidebarHtml}${readerHtml}</div>
  </div>`;
}
window.renderPlansView = renderPlansView;

/** 响应档案馆关键字检索输入。 */
function handlePlanSearchInput(val) {
  AppState.planSearch = val;
  renderCurrentView();
}
window.handlePlanSearchInput = handlePlanSearchInput;

/** 选中指定文档并默认展开该文档所属的分类。 */
function selectPlan(planId) {
  AppState.selectedPlanId = planId;
  const proj = getProject();
  for (const p of proj.plans) {
    if (p.id === planId) {
      if (!AppState.expandedArchiveCategories) AppState.expandedArchiveCategories = {};
      AppState.expandedArchiveCategories[p.prefix] = true;
      break;
    }
  }
  renderCurrentView();
}
window.selectPlan = selectPlan;

/** 构造文档排版编辑大弹窗骨架 HTML。 */
function renderPlanEditorModalHtml(plan, effectiveMode) {
  const cat = getArchiveCategory(plan.prefix);
  const modeBadge = effectiveMode === 'newDraft'
    ? '<span class="badge badge-status-past">修订并另存为新草稿（不覆盖已批准原件）</span>'
    : '<span class="badge badge-status-present">在排版正文上直接编辑</span>';

  return `<div class="plan-editor-backdrop" id="plan-editor-modal-backdrop" role="dialog" aria-modal="true" aria-label="编辑文档">
    <div class="plan-editor-dialog" id="plan-editor-modal">
      <div class="plan-editor-header">
        <div class="plan-editor-title-group">
          <span class="badge badge-role-planner">${escapeHtml(cat.prefix)} · ${escapeHtml(plan.number)}</span>
          <strong style="font-size:15px; color:var(--text-main);">${escapeHtml(plan.title)}</strong>
          ${modeBadge}
        </div>
        <div class="plan-editor-actions">
          <button type="button" class="btn-subtle" id="btn-plan-conflict-sim" onclick="triggerPlanEditorConflict()">版本冲突保护</button>
          <button type="button" class="btn-secondary" id="btn-plan-cancel-exit" onclick="closePlanEditorModal()">不保存退出</button>
          <button type="button" class="btn-primary" id="btn-plan-save-exit" onclick="saveAndExitPlanEditor()">保存并退出</button>
        </div>
      </div>
      <div class="plan-editor-toolbar" id="plan-editor-toolbar" role="toolbar" aria-label="排版编辑工具栏">
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="heading" onclick="applyPlanEditorCommand('heading')">标题</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="bold" onclick="applyPlanEditorCommand('bold')">加粗</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="italic" onclick="applyPlanEditorCommand('italic')">斜体</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="ul" onclick="applyPlanEditorCommand('ul')">无序列表</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="ol" onclick="applyPlanEditorCommand('ol')">有序列表</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="quote" onclick="applyPlanEditorCommand('quote')">引用</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="inline-code" onclick="applyPlanEditorCommand('inline-code')">行内代码</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="code-block" onclick="applyPlanEditorCommand('code-block')">代码块</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="link" onclick="applyPlanEditorCommand('link')">链接</button>
        <button type="button" class="plan-toolbar-btn" data-plan-cmd="table" onclick="applyPlanEditorCommand('table')">表格</button>
      </div>
      <div class="plan-editor-conflict-banner" id="plan-editor-conflict-banner" hidden>
        <div><strong>检测到基线版本变化：</strong>原文件在打开后已被更新，系统已阻止直接覆盖。您在下方编辑区输入的全部内容已完整保留在弹窗内。</div>
        <button type="button" class="btn-secondary" id="btn-plan-conflict-save-new" onclick="saveAndExitPlanEditor('newDraft')">另存为新草稿并退出</button>
      </div>
      <div class="plan-editor-body">
        <div id="plan-wysiwyg-editor" class="markdown-rendered-view plan-wysiwyg-surface" contenteditable="true" spellcheck="false">${renderMarkdownToHtml(plan.contentMarkdown)}</div>
      </div>
    </div>
  </div>`;
}

/** 打开文档排版编辑近整页大弹窗。 */
function openPlanEditorModal(planId, mode) {
  if (AppState.scenario === 'no_permission') return;
  const proj = getProject();
  let plan = proj.plans[0];
  for (const p of proj.plans) if (p.id === planId) { plan = p; break; }
  if (!plan) return;
  const isApproved = plan.status === 'approved' || plan.status === 'active';
  const effectiveMode = mode || (isApproved ? 'newDraft' : 'edit');
  activeModalState = { planId: plan.id, mode: effectiveMode };

  const container = document.getElementById('modal-container');
  if (!container) return;
  container.innerHTML = renderPlanEditorModalHtml(plan, effectiveMode);

  const editorEl = document.getElementById('plan-wysiwyg-editor');
  if (editorEl) {
    editorEl.addEventListener('click', /** 阻止编辑区链接跳转 */ ev => {
      if (ev.target.closest('a')) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
    editorEl.focus();
  }
}
window.openPlanEditorModal = openPlanEditorModal;

/** 触发版本冲突保护横条模拟呈现。 */
function triggerPlanEditorConflict() {
  const banner = document.getElementById('plan-editor-conflict-banner');
  if (banner) banner.hidden = false;
}
window.triggerPlanEditorConflict = triggerPlanEditorConflict;

/** 关闭并销毁文档编辑弹窗。 */
function closePlanEditorModal() {
  activeModalState = null;
  const container = document.getElementById('modal-container');
  if (container) container.innerHTML = '';
}
window.closePlanEditorModal = closePlanEditorModal;

/** 另存为新草稿文档记录并插入列表顶部。 */
function saveAsNewDraftPlan(proj, plan, newMarkdown) {
  const nextNum = proj.plans.length + 1;
  const newId = `${plan.id}-DRAFT-${String(nextNum)}`;
  proj.plans.unshift({
    id: newId,
    prefix: plan.prefix,
    number: `${plan.number}-DRAFT`,
    title: `${plan.title} (修订草稿)`,
    version: 'v0.2 草案',
    date: '2026-10-25',
    status: 'draft',
    statusLabel: '编制中',
    coveredStages: plan.coveredStages || '',
    nodeCount: plan.nodeCount || 1,
    author: plan.author,
    contentMarkdown: newMarkdown
  });
  AppState.selectedPlanId = newId;
  if (!AppState.planDraftBuffers) AppState.planDraftBuffers = {};
  AppState.planDraftBuffers[newId] = newMarkdown;
  if (!AppState.expandedArchiveCategories) AppState.expandedArchiveCategories = {};
  AppState.expandedArchiveCategories[plan.prefix] = true;
}

/** 判定当前计划是否需要按新草案另存。 */
function shouldSaveAsNewDraft(plan, mode) {
  return mode === 'newDraft' || plan.status === 'approved' || plan.status === 'active';
}

/** 将排版编辑区 DOM 转换回 Markdown 并保存退出弹窗。 */
function saveAndExitPlanEditor(forceMode) {
  if (!activeModalState) return;
  const editorEl = document.getElementById('plan-wysiwyg-editor');
  if (!editorEl) return;
  const newMarkdown = htmlToMarkdown(editorEl);
  const proj = getProject();
  let plan = null;
  for (const p of proj.plans) if (p.id === activeModalState.planId) { plan = p; break; }
  if (!plan) { closePlanEditorModal(); return; }

  const mode = forceMode || activeModalState.mode;
  if (shouldSaveAsNewDraft(plan, mode)) {
    saveAsNewDraftPlan(proj, plan, newMarkdown);
  } else {
    plan.contentMarkdown = newMarkdown;
    if (!AppState.planDraftBuffers) AppState.planDraftBuffers = {};
    AppState.planDraftBuffers[plan.id] = newMarkdown;
  }
  closePlanEditorModal();
  renderCurrentView();
}
window.saveAndExitPlanEditor = saveAndExitPlanEditor;

/** 定位当前光标所在的块级父容器元素。 */
function getActiveBlockInEditor(editorEl) {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    let node = sel.anchorNode;
    while (node && node !== editorEl) {
      if (node.nodeType === 1 && /^(P|H[1-6]|LI|BLOCKQUOTE|PRE|DIV|TABLE)$/.test(node.tagName)) {
        return node;
      }
      node = node.parentNode;
    }
  }
  return editorEl.lastElementChild;
}

/** 包裹选中文字或在光标处插入行内富文本标签。 */
function wrapOrInsertInline(editorEl, tagName, fallbackText, attrs = {}) {
  editorEl.focus();
  const sel = window.getSelection();
  const el = document.createElement(tagName);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode) && !sel.isCollapsed) {
    el.textContent = sel.toString();
    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(el);
    return;
  }
  el.textContent = fallbackText;
  const target = getActiveBlockInEditor(editorEl) || editorEl;
  target.appendChild(el);
}

/** 切换当前块的标题等级 (H2 -> H3 -> P -> H2)。 */
function toggleHeadingCommand(editorEl, block) {
  if (block && /^(P|H[1-6])$/.test(block.tagName) && block.parentNode === editorEl) {
    const nextTag = block.tagName === 'H2' ? 'H3' : (block.tagName === 'H3' ? 'P' : 'H2');
    const replacement = document.createElement(nextTag);
    replacement.innerHTML = block.innerHTML;
    editorEl.replaceChild(replacement, block);
  } else {
    const h2 = document.createElement('h2');
    h2.textContent = '新增文档小节';
    editorEl.appendChild(h2);
  }
}

/** 插入有序或无序列表块。 */
function insertListCommand(editorEl, cmd) {
  const list = document.createElement(cmd);
  const li = document.createElement('li');
  const p = document.createElement('p');
  p.textContent = cmd === 'ul' ? '新增无序列表项' : '新增有序列表项';
  li.appendChild(p);
  list.appendChild(li);
  editorEl.appendChild(list);
}

/** 插入引用、代码块或表格等复合块结构。 */
function insertComplexBlockCommand(editorEl, cmd) {
  if (cmd === 'quote') {
    const bq = document.createElement('blockquote');
    const p = document.createElement('p');
    p.textContent = '引用协作约定与验收规则';
    bq.appendChild(p);
    editorEl.appendChild(bq);
  } else if (cmd === 'code-block') {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = 'node tools/verify-structure-preview.cjs';
    pre.appendChild(code);
    editorEl.appendChild(pre);
  } else if (cmd === 'table') {
    const wrap = document.createElement('div');
    wrap.className = 'table-responsive';
    wrap.innerHTML = '<table class="data-table"><thead><tr><th>分类</th><th>文档名称</th><th>状态</th></tr></thead><tbody><tr><td>PLN</td><td>阶段实施计划</td><td>编制中</td></tr></tbody></table>';
    editorEl.appendChild(wrap);
  }
}

/** 执行行内富文本工具栏格式化。 */
function applyInlineCommand(cmd, editorEl) {
  if (cmd === 'bold') wrapOrInsertInline(editorEl, 'strong', '重点内容');
  else if (cmd === 'italic') wrapOrInsertInline(editorEl, 'em', '补充说明');
  else if (cmd === 'inline-code') wrapOrInsertInline(editorEl, 'code', 'C02-UI-001');
  else if (cmd === 'link') wrapOrInsertInline(editorEl, 'a', '协作约定', { href: 'docs/README.md' });
}

/** 应用工具栏格式化指令修改当前排版正文内容。 */
function applyPlanEditorCommand(cmd) {
  const editorEl = document.getElementById('plan-wysiwyg-editor');
  if (!editorEl) return;
  editorEl.focus();
  const block = getActiveBlockInEditor(editorEl);
  if (cmd === 'heading') toggleHeadingCommand(editorEl, block);
  else if (['bold', 'italic', 'inline-code', 'link'].includes(cmd)) applyInlineCommand(cmd, editorEl);
  else if (cmd === 'ul' || cmd === 'ol') insertListCommand(editorEl, cmd);
  else insertComplexBlockCommand(editorEl, cmd);
}
window.applyPlanEditorCommand = applyPlanEditorCommand;
