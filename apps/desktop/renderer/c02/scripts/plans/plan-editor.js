/**
 * 档案馆阅读与排版编辑控制器 (scripts/plans/plan-editor.js)
 * 1. 文档条目来自当前项目 docs/ 的真实索引，正文按需经本地服务读取，不内置示例文档；
 * 2. 阅读区展示排版后的 Markdown，读取中、读取失败分别如实呈现，不补假正文；
 * 3. 编辑在近整页大弹窗内直接改排版正文，保存时转回 Markdown 交本地服务写入；
 * 4. 已批准文档走「修订并另存」，不覆盖原件；服务拒绝时保留弹窗内的编辑内容并显示真实原因。
 */

let activeModalState = null;

/** 渲染单个文档列表条目；文档路径放进数据集，不拼进内联脚本。 */
function renderSinglePlanListItem(p, selectedPlanId) {
  const isSelected = p.id === selectedPlanId;
  const badgeClass = p.status === 'approved' ? 'badge-status-past' : 'badge-status-present';
  return `<div class="plan-list-item ${isSelected ? 'selected' : ''}" data-plan-action="select" data-plan-id="${escapeHtml(p.id)}" title="${escapeHtml(p.id)}">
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
  AppState.expandedArchiveCategories[prefix] = !AppState.expandedArchiveCategories[prefix];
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

/** 读取文档正文的当前状态：ready / loading / failed；首次进入时发起真实读取。 */
function planDocState(plan) {
  const row = LiveRows.rowOf(AppState.currentProjectId);
  if (!row) return 'failed';
  const cached = row.planDocs[plan.id];
  if (cached === null) return 'failed';
  if (cached) return 'ready';
  if (!AppState.planPending) AppState.planPending = {};
  const key = `${row.id}|${plan.id}`;
  if (AppState.planPending[key]) return 'loading';
  AppState.planPending[key] = true;
  void LiveRows.planDoc(plan.id).then(/** 读取完成后按真实结果重绘本页 */ () => {
    delete AppState.planPending[key];
    renderCurrentView();
  });
  return 'loading';
}

/** 渲染阅读区正文：只有读到真实正文才展示内容，其余状态如实标注。 */
function renderPlanBody(plan, docState) {
  if (docState === 'ready') {
    return renderMarkdownToHtml(plan.contentMarkdown) || '<p class="secondary-text">这份文档没有正文。</p>';
  }
  if (docState === 'loading') return '<p class="secondary-text">正在读取正文…</p>';
  const errors = window.__c02SliceErrors || {};
  const reason = errors.planContent || '服务未返回正文';
  return `<div class="secondary-text">正文读取失败：${escapeHtml(reason)}。真实文件没有被改动。</div>
    <button type="button" class="btn-secondary" style="margin-top:8px;" data-plan-action="retry" data-plan-id="${escapeHtml(plan.id)}">重新读取</button>`;
}

/** 渲染阅读区右上角的编辑按钮；未获编辑权限时不出现，正文未读到真实内容前不可点。 */
function renderPlanEditButton(plan, approved, docState) {
  if (!c02HasCapability('edit')) return '<span class="secondary-text" style="font-size:12px;">当前入口没有编辑权限，不显示可写入口</span>';
  const mode = approved ? 'newDraft' : 'edit';
  const label = approved ? '修订并另存' : '编辑';
  const disabled = docState === 'ready' ? '' : 'disabled';
  return `<button type="button" class="btn-primary" id="btn-plan-edit" data-plan-action="edit"
    data-plan-id="${escapeHtml(plan.id)}" data-plan-mode="${mode}" ${disabled}>${label}</button>`;
}

/** 渲染节点跳转按钮；项目没有工序节点时不出现。 */
function renderPlanNodeJumpButton(proj) {
  const nodes = proj.nodes || [];
  if (nodes.length === 0) return '';
  return '<button type="button" class="btn-secondary" onclick="showPlanNodeJumpPrompt()">节点跳转</button>';
}

/** 渲染节点跳转弹窗中的工序节点行；每行只带真实节点编号与名称。 */
function renderPlanNodeJumpRows(nodes) {
  return nodes.map(/** 逐节点出一行。 */ (node) => `<button type="button" class="plan-list-item" style="text-align:left; width:100%;"
      data-plan-action="node" data-node-id="${escapeHtml(node.id)}">
      <div style="font-weight:600; font-size:13px;">${escapeHtml(node.title)}</div>
      <div style="font-size:11px; color:var(--text-muted); font-family:var(--font-mono);">${escapeHtml(node.id)}</div>
    </button>`).join('');
}

/** 打开节点跳转清单：文档与节点未在库内登记关联，只列本项目现有节点，选一个进入详情。 */
function showPlanNodeJumpPrompt() {
  const proj = getProject();
  const nodes = proj.nodes || [];
  showModal({
    title: '节点跳转',
    content: `<div style="display:flex; flex-direction:column; gap:8px;">
      <p style="margin:0; font-size:12px; color:var(--text-muted);">文档与工序节点未在库内登记关联，下列为本项目现有工序节点，选中后进入节点详情。</p>
      ${renderPlanNodeJumpRows(nodes)}
    </div>`,
    confirmText: '关闭'
  });
}
window.showPlanNodeJumpPrompt = showPlanNodeJumpPrompt;

/** 渲染档案馆右侧排版阅读预览区。 */
function renderPlanReaderPane(selectedPlan) {
  const approved = selectedPlan.status === 'approved' || selectedPlan.editable === false;
  const docState = planDocState(selectedPlan);
  const statusBadge = approved
    ? '<span class="badge badge-status-past" style="margin-left:6px;">已批准定稿 · 禁止直接覆盖</span>'
    : `<span class="badge badge-status-present" style="margin-left:6px;">${escapeHtml(selectedPlan.statusLabel)}</span>`;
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
          ${renderPlanEditButton(selectedPlan, approved, docState)}
          ${renderPlanRestoreButton(selectedPlan)}
          ${renderPlanNodeJumpButton(getProject())}
          <button type="button" class="btn-secondary" id="btn-plan-return-workbench" onclick="navigateTo('workbench')">返回工作台</button>
        </div>
      </div>
      <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:12px; color:var(--text-muted); margin-top:8px;">
        <span>制定人: ${escapeHtml(selectedPlan.author || '未登记')}</span>
        <span>日期: ${escapeHtml(selectedPlan.date)}</span>
        <span>状态: ${escapeHtml(selectedPlan.statusLabel)}</span>
        <span>版本: ${escapeHtml(selectedPlan.version)}</span>
        <span>文件: ${escapeHtml(selectedPlan.id)}</span>
      </div>
    </div>
    <div class="markdown-rendered-view" id="plan-reader-content">${renderPlanBody(selectedPlan, docState)}</div>
    ${renderPlanRestoreNote()}
    <div style="margin-top:20px; padding-top:12px; border-top:1px solid var(--border-light); font-size:12px; color:var(--text-muted);">
      正文读取自当前项目 docs/ 目录；保存在大弹窗内完成后由本地服务写入并登记版本。
    </div>
  </div>`;
}

/** 过滤匹配查询条件的文档列表；只匹配已读到的标题、编号与正文。 */
function filterPlansByQuery(plans, q) {
  if (!q) return plans;
  const result = [];
  for (const p of plans) {
    const matched = (p.title || '').toLowerCase().includes(q)
      || (p.number || '').toLowerCase().includes(q)
      || (p.contentMarkdown || '').toLowerCase().includes(q);
    if (matched) result.push(p);
  }
  return result;
}

/** 定位当前选中的文档条目；找不到时退回第一份。 */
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

/** 丢弃失败缓存后重新读取同一份文档正文。 */
function retryPlanContent(planId) {
  const row = LiveRows.rowOf(AppState.currentProjectId);
  if (!row) return;
  delete row.planDocs[planId];
  if (window.__c02SliceErrors) delete window.__c02SliceErrors.planContent;
  renderCurrentView();
}

/** 另存为新草稿时的默认路径：同目录、同名加「修订草稿」后缀，不覆盖原件。 */
function defaultDraftPath(plan) {
  const segments = String(plan.id).split('/');
  const base = segments.pop().replace(/\.md$/i, '');
  return segments.concat(`${base}-修订草稿.md`).join('/');
}

/** 构造文档排版编辑大弹窗骨架 HTML。 */
function renderPlanEditorModalHtml(plan, effectiveMode) {
  const cat = getArchiveCategory(plan.prefix);
  const isDraft = effectiveMode === 'newDraft';
  const modeBadge = isDraft
    ? '<span class="badge badge-status-past">修订并另存为新草稿（不覆盖已批准原件）</span>'
    : '<span class="badge badge-status-present">在排版正文上直接编辑</span>';
  const targetRow = isDraft
    ? `<div class="plan-editor-target" style="padding:8px 16px; border-bottom:1px solid var(--border-light); display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
        <label for="plan-draft-path-input" style="font-size:12px; color:var(--text-muted);">另存路径（相对项目根，不能与已有文件重名）</label>
        <input type="text" id="plan-draft-path-input" value="${escapeHtml(defaultDraftPath(plan))}" style="flex:1; min-width:280px; font-family:var(--font-mono); font-size:12px;">
      </div>`
    : '';

  return `<div class="plan-editor-backdrop" id="plan-editor-modal-backdrop" role="dialog" aria-modal="true" aria-label="编辑文档">
    <div class="plan-editor-dialog" id="plan-editor-modal">
      <div class="plan-editor-header">
        <div class="plan-editor-title-group">
          <span class="badge badge-role-planner">${escapeHtml(cat.prefix)} · ${escapeHtml(plan.number)}</span>
          <strong style="font-size:15px; color:var(--text-main);">${escapeHtml(plan.title)}</strong>
          ${modeBadge}
        </div>
        <div class="plan-editor-actions">
          <button type="button" class="btn-secondary" id="btn-plan-cancel-exit" onclick="closePlanEditorModal()">不保存退出</button>
          <button type="button" class="btn-primary" id="btn-plan-save-exit" onclick="saveAndExitPlanEditor()">保存并退出</button>
        </div>
      </div>
      ${targetRow}
      <div class="plan-editor-toolbar" id="plan-editor-toolbar" role="toolbar" aria-label="排版编辑工具栏">
        ${renderPlanToolbarButtons()}
      </div>
      <div class="plan-editor-conflict-banner" id="plan-editor-error-banner" role="alert" hidden>
        <div id="plan-editor-error-text"></div>
      </div>
      <div class="plan-editor-body">
        <div id="plan-wysiwyg-editor" class="markdown-rendered-view plan-wysiwyg-surface" contenteditable="true" spellcheck="false">${renderMarkdownToHtml(plan.contentMarkdown)}</div>
      </div>
    </div>
  </div>`;
}

/** 生成排版编辑工具栏按钮，指令名固定在自己的命令表内。 */
function renderPlanToolbarButtons() {
  const commands = [
    ['heading', '标题'], ['bold', '加粗'], ['italic', '斜体'], ['ul', '无序列表'], ['ol', '有序列表'],
    ['quote', '引用'], ['inline-code', '行内代码'], ['code-block', '代码块'], ['link', '链接'], ['table', '表格']
  ];
  return commands.map(/** 逐项生成按钮 */ ([cmd, label]) =>
    `<button type="button" class="plan-toolbar-btn" data-plan-cmd="${cmd}" onclick="applyPlanEditorCommand('${cmd}')">${label}</button>`
  ).join('');
}

/** 打开文档排版编辑近整页大弹窗；正文未读到真实内容时不打开。 */
function openPlanEditorModal(planId, mode) {
  const proj = getProject();
  const plan = proj.plans.find(/** 按路径定位文档。 */ (item) => item.id === planId);
  if (!plan || planDocState(plan) !== 'ready') return;
  const approved = plan.status === 'approved' || plan.editable === false;
  const effectiveMode = mode === 'newDraft' || approved ? 'newDraft' : 'edit';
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

/** 关闭并销毁文档编辑弹窗。 */
function closePlanEditorModal() {
  activeModalState = null;
  const container = document.getElementById('modal-container');
  if (container) container.innerHTML = '';
}
window.closePlanEditorModal = closePlanEditorModal;

/** 在弹窗内显示服务端返回的真实失败原因，不关闭弹窗、不丢编辑内容。 */
function showPlanEditorError(message) {
  const banner = document.getElementById('plan-editor-error-banner');
  const text = document.getElementById('plan-editor-error-text');
  if (text) text.textContent = message;
  if (banner) banner.hidden = false;
}

/** 按保存模式拼服务参数：更新沿用原路径并带基线摘要，另存走新路径且不带基线。 */
function planSaveParams(plan, markdown, mode, draftPath) {
  const isDraft = mode === 'newDraft';
  return {
    projectId: AppState.currentProjectId, path: plan.id, content: markdown,
    intent: isDraft ? 'newDraft' : 'update', newPath: isDraft ? draftPath : null,
    baseSha256: isDraft ? null : (plan.docSha256 || null)
  };
}

/** 拼保存成功提示：写清落到哪条路径、服务返回的修订号与摘要前缀。 */
function planSaveNote(path, data) {
  return `已保存 ${path}：服务返回 r${data.revision}，SHA-256 ${String(data.sha256 || '').slice(0, 12)}…`;
}

/** 把排版正文写回服务：更新沿用原路径，另存走新路径且不覆盖已有文件。 */
async function savePlanDocument(plan, markdown, mode, draftPath) {
  const bridge = c02Bridge();
  if (!bridge) return '本地服务不可用';
  if (typeof plan.docRevision !== 'number') return '这份文档的已登记修订还没有读到，不能保存';
  let data;
  try {
    data = c02Unwrap(await bridge.saveDoc(planSaveParams(plan, markdown, mode, draftPath), plan.docRevision));
  } catch (error) {
    return String(error.message || error);
  }
  const savedPath = mode === 'newDraft' ? draftPath : plan.id;
  if (mode === 'newDraft') AppState.selectedPlanId = draftPath;
  AppState.planRestoreNote = planSaveNote(savedPath, data);
  await LiveRows.refreshPlans();
  applyPlanWriteResult(savedPath, data);
  return null;
}

/** 将排版编辑区 DOM 转换回 Markdown 并交服务保存。 */
async function saveAndExitPlanEditor() {
  if (!activeModalState) return;
  const editorEl = document.getElementById('plan-wysiwyg-editor');
  const plan = getProject().plans.find(/** 按路径定位文档。 */ (item) => item.id === activeModalState.planId);
  if (!editorEl || !plan) { closePlanEditorModal(); return; }
  const mode = activeModalState.mode;
  const draftPath = mode === 'newDraft'
    ? String(document.getElementById('plan-draft-path-input')?.value || '').trim() : '';
  if (mode === 'newDraft' && !draftPath) { showPlanEditorError('请先填写另存路径。'); return; }
  const error = await savePlanDocument(plan, htmlToMarkdown(editorEl), mode, draftPath);
  if (error) { showPlanEditorError(`保存没有成功：${error}`); return; }
  closePlanEditorModal();
  renderCurrentView();
}
window.saveAndExitPlanEditor = saveAndExitPlanEditor;

/** 档案馆点击委托：选中条目、打开编辑、重试读取、节点跳转都只认固定动作名与已有编号。 */
function onPlanActionClick(event) {
  const target = event.target.closest?.('[data-plan-action]');
  if (!target) return;
  const planId = target.dataset.planId || '';
  const action = target.dataset.planAction;
  if (action === 'select') selectPlan(planId);
  else if (action === 'retry') retryPlanContent(planId);
  else if (action === 'restore') void restorePlanFromBackup(planId);
  else if (action === 'edit') openPlanEditorModal(planId, target.dataset.planMode);
  else if (action === 'node') {
    closeModal();
    navigateTo('node-detail', { nodeId: target.dataset.nodeId });
  }
}
document.addEventListener('click', onPlanActionClick);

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
function wrapOrInsertInline(editorEl, tagName, fallbackText) {
  editorEl.focus();
  const sel = window.getSelection();
  const el = document.createElement(tagName);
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
    p.textContent = '在此写引用内容';
    bq.appendChild(p);
    editorEl.appendChild(bq);
  } else if (cmd === 'code-block') {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = '在此写命令或代码';
    pre.appendChild(code);
    editorEl.appendChild(pre);
  } else if (cmd === 'table') {
    const wrap = document.createElement('div');
    wrap.className = 'table-responsive';
    wrap.innerHTML = '<table class="data-table"><thead><tr><th>列一</th><th>列二</th><th>列三</th></tr></thead><tbody><tr><td></td><td></td><td></td></tr></tbody></table>';
    editorEl.appendChild(wrap);
  }
}

/** 执行行内富文本工具栏格式化。 */
function applyInlineCommand(cmd, editorEl) {
  if (cmd === 'bold') wrapOrInsertInline(editorEl, 'strong', '重点内容');
  else if (cmd === 'italic') wrapOrInsertInline(editorEl, 'em', '补充说明');
  else if (cmd === 'inline-code') wrapOrInsertInline(editorEl, 'code', '行内代码');
  else if (cmd === 'link') wrapOrInsertInline(editorEl, 'a', '链接文字');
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
