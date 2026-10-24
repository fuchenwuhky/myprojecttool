/**
 * 工作计划书阅读预览与大弹窗排版直接编辑控制器 (scripts/plans/plan-editor.js)
 * 遵循 STA-20261024-012 要求：
 * 1. 阅读页右侧保持排版预览，不出现 Markdown 源文 <textarea> 与左右双栏切换；
 * 2. 顶部按钮为「编辑」（草稿可用，只读权限禁用）、「修订并另存」（已批准定稿用，保存成新草稿不覆盖原件）与「返回工作台」；
 * 3. 点击「编辑」或「修订并另存」打开近整页编辑大弹窗，直接在排版后的正文上改字，顶部白底灰边文字工具栏支持 Markdown 子集全部操作；
 * 4. 点击「保存并退出」后通过 htmlToMarkdown 转回 Markdown 并立即关闭弹窗刷新阅读页，不弹二次确认框。
 * 单文件严格控制在 500 行以内。
 */
(function initPlanWysiwygEditor() {
  'use strict';

  function injectPlanEditorStyles() {
    if (document.getElementById('plan-wysiwyg-editor-styles')) return;
    const styleEl = document.createElement('style');
    styleEl.id = 'plan-wysiwyg-editor-styles';
    styleEl.textContent = `
      .plan-editor-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.45);
        z-index: 1200;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 18px;
      }
      .plan-editor-dialog {
        width: min(1180px, 95vw);
        height: min(90vh, 860px);
        background: #FFFFFF;
        border: 1px solid var(--border-main);
        border-radius: 8px;
        box-shadow: 0 16px 40px rgba(15, 23, 42, 0.18);
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .plan-editor-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        padding: 12px 18px;
        border-bottom: 1px solid var(--border-light);
        background: #FAFAFA;
      }
      .plan-editor-title-group {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .plan-editor-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
      }
      .plan-editor-toolbar {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        padding: 8px 18px;
        border-bottom: 1px solid var(--border-light);
        background: #FFFFFF;
      }
      .plan-toolbar-btn {
        background: #FFFFFF;
        color: var(--text-main);
        border: 1px solid var(--border-main);
        border-radius: 4px;
        padding: 4px 10px;
        font-size: 12px;
        line-height: 1.4;
        cursor: pointer;
      }
      .plan-toolbar-btn:hover {
        background: var(--bg-hover);
      }
      .plan-editor-conflict-banner {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 12px;
        padding: 10px 18px;
        background: var(--status-pending-bg);
        border-bottom: 1px solid var(--status-pending-border);
        color: var(--text-main);
        font-size: 13px;
      }
      .plan-editor-conflict-banner[hidden] {
        display: none;
      }
      .plan-editor-body {
        flex: 1;
        overflow-y: auto;
        padding: 20px 28px;
        background: #F8FAFC;
      }
      .plan-wysiwyg-surface {
        max-width: 960px;
        min-height: 100%;
        margin: 0 auto;
        padding: 24px 32px;
        background: #FFFFFF;
        border: 1px solid var(--border-light);
        border-radius: 6px;
        outline: none;
        cursor: text;
      }
      .plan-wysiwyg-surface:focus {
        border-color: var(--border-focus, #94A3B8);
      }
    `;
    document.head.appendChild(styleEl);
  }

  let activeModalState = null;

  const origRenderPlansView = window.renderPlansView;
  window.renderPlansView = function() {
    injectPlanEditorStyles();
    const proj = getProject();
    if (AppState.scenario === 'empty' || proj.plans.length === 0) {
      return origRenderPlansView();
    }
    const q = (AppState.planSearch || '').toLowerCase().trim();
    const filteredPlans = proj.plans.filter(p =>
      !q || p.title.toLowerCase().includes(q) || p.number.toLowerCase().includes(q) || p.contentMarkdown.toLowerCase().includes(q)
    );
    const selectedPlan = filteredPlans.find(p => p.id === AppState.selectedPlanId) || filteredPlans[0] || proj.plans[0];
    const isApproved = selectedPlan.status === 'approved' || selectedPlan.status === 'active';
    const isReadonlyPerm = AppState.scenario === 'no_permission';
    const markdownSource = selectedPlan.contentMarkdown;

    const currentPlans = filteredPlans.filter(p => !p.isEarlierVersion);
    const earlierPlans = filteredPlans.filter(p => p.isEarlierVersion);
    const showEarlierPlans = Boolean(q && earlierPlans.length > 0)
      || Boolean(AppState.collapseState?.plansEarlier)
      || earlierPlans.some(p => p.id === selectedPlan.id);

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
    const currentPlansHtml = window.sliceListWithMore
      ? window.sliceListWithMore(currentPlans, 'plans-current', renderPlanItem)
      : currentPlans.map(renderPlanItem).join('');
    const earlierPlansHtml = window.sliceListWithMore
      ? window.sliceListWithMore(earlierPlans, 'plans-earlier', renderPlanItem)
      : earlierPlans.map(renderPlanItem).join('');

    return `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="page-title-row"><h1 class="page-title">工作计划书</h1></div>
        <div class="plans-layout">
          <div class="plans-sidebar">
            <div style="font-weight:600; font-size:13px; color:var(--text-main); margin-bottom:4px;">
              当前在用 (${currentPlans.length})
            </div>
            <input type="search" id="plans-search-input" aria-label="检索计划或文档" placeholder="检索文档标题、编号或正文..."
              value="${escapeHtml(AppState.planSearch || '')}" oninput="handlePlanSearchInput(this.value)" style="width:100%; margin-bottom:6px;">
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
                    ${isApproved ? '✓ 已批准定稿 (禁止直接覆盖)' : '▶ 编制中草案'}
                  </span>
                  <h1 style="font-size:18px; font-weight:600; color:var(--text-main); margin-top:8px;">${escapeHtml(selectedPlan.title)}</h1>
                </div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  ${isApproved
                    ? `<button type="button" class="btn-primary" id="btn-plan-revise" onclick="openPlanEditorModal('${selectedPlan.id}', 'newDraft')" ${isReadonlyPerm ? 'disabled' : ''}>修订并另存</button>`
                    : `<button type="button" class="btn-primary" id="btn-plan-edit" onclick="openPlanEditorModal('${selectedPlan.id}', 'edit')" ${isReadonlyPerm ? 'disabled' : ''}>编辑</button>`}
                  <button type="button" class="btn-secondary" id="btn-plan-return-workbench" onclick="navigateTo('workbench')">返回工作台</button>
                </div>
              </div>
              <div style="display:flex; gap:16px; flex-wrap:wrap; font-size:12px; color:var(--text-muted); margin-top:8px;">
                <span>制定人: ${escapeHtml(selectedPlan.author)}</span>
                <span>日期: ${escapeHtml(selectedPlan.date)}</span>
                <span>状态: ${escapeHtml(selectedPlan.statusLabel)}</span>
                <span>覆盖工序: ${escapeHtml(selectedPlan.nodeCount)} 个节点</span>
              </div>
            </div>

            <div class="markdown-rendered-view" id="plan-reader-content">
              ${renderMarkdownToHtml(markdownSource)}
            </div>

            <div style="margin-top:24px; padding-top:16px; border-top:1px solid var(--border-light);">
              <div style="font-weight:600; font-size:13px; margin-bottom:8px;">快捷跳转至本计划关联工序:</div>
              <div style="display:flex; gap:10px; flex-wrap:wrap;">
                ${proj.nodes.slice(0, 3).map(n => `<button type="button" class="btn-secondary" onclick="navigateTo('node-detail', { nodeId: '${n.id}' })">[${escapeHtml(n.id)}] ${escapeHtml(n.title)} →</button>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>`;
  };

  window.handlePlanSearchInput = function(val) {
    AppState.planSearch = val;
    renderCurrentView();
  };

  window.openPlanEditorModal = function(planId, mode) {
    if (AppState.scenario === 'no_permission') return;
    injectPlanEditorStyles();
    const proj = getProject();
    const plan = proj.plans.find(p => p.id === planId) || proj.plans[0];
    if (!plan) return;
    const isApproved = plan.status === 'approved' || plan.status === 'active';
    const effectiveMode = mode || (isApproved ? 'newDraft' : 'edit');
    activeModalState = { planId: plan.id, mode: effectiveMode };

    const container = document.getElementById('modal-container');
    if (!container) return;
    container.innerHTML = `
      <div class="plan-editor-backdrop" id="plan-editor-modal-backdrop" role="dialog" aria-modal="true" aria-label="编辑工作计划书">
        <div class="plan-editor-dialog" id="plan-editor-modal">
          <div class="plan-editor-header">
            <div class="plan-editor-title-group">
              <span class="badge badge-role-planner">${escapeHtml(plan.number)}</span>
              <strong style="font-size:15px; color:var(--text-main);">${escapeHtml(plan.title)}</strong>
              <span class="badge ${effectiveMode === 'newDraft' ? 'badge-status-past' : 'badge-status-present'}">
                ${effectiveMode === 'newDraft' ? '修订并另存为新草稿（不覆盖已批准原件）' : '在排版正文上直接编辑'}
              </span>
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
            <div>
              <strong>检测到基线版本变化：</strong>原文件在打开后已被更新，系统已阻止直接覆盖。您在下方编辑区输入的全部内容已完整保留在弹窗内。
            </div>
            <button type="button" class="btn-secondary" id="btn-plan-conflict-save-new" onclick="saveAndExitPlanEditor('newDraft')">另存为新草稿并退出</button>
          </div>
          <div class="plan-editor-body">
            <div id="plan-wysiwyg-editor" class="markdown-rendered-view plan-wysiwyg-surface" contenteditable="true" spellcheck="false">${renderMarkdownToHtml(plan.contentMarkdown)}</div>
          </div>
        </div>
      </div>`;

    const editorEl = document.getElementById('plan-wysiwyg-editor');
    if (editorEl) {
      editorEl.addEventListener('click', ev => {
        if (ev.target.closest('a')) {
          ev.preventDefault();
          ev.stopPropagation();
        }
      }, true);
      editorEl.focus();
    }
  };

  window.triggerPlanEditorConflict = function() {
    const banner = document.getElementById('plan-editor-conflict-banner');
    if (banner) banner.hidden = false;
  };

  window.closePlanEditorModal = function() {
    activeModalState = null;
    const container = document.getElementById('modal-container');
    if (container) container.innerHTML = '';
  };

  window.saveAndExitPlanEditor = function(forceMode) {
    if (!activeModalState) return;
    const editorEl = document.getElementById('plan-wysiwyg-editor');
    if (!editorEl) return;
    const newMarkdown = htmlToMarkdown(editorEl);
    const proj = getProject();
    const plan = proj.plans.find(p => p.id === activeModalState.planId);
    if (!plan) {
      window.closePlanEditorModal();
      return;
    }
    const mode = forceMode || activeModalState.mode;
    if (mode === 'newDraft' || plan.status === 'approved' || plan.status === 'active') {
      const nextNum = proj.plans.length + 1;
      const newId = `${plan.id}-DRAFT-${String(nextNum)}`;
      proj.plans.unshift({
        id: newId,
        number: `${plan.number}-DRAFT`,
        title: `${plan.title} (修订草稿)`,
        version: 'v0.2 草案',
        date: '2026-10-24',
        status: 'draft',
        statusLabel: '编制中',
        coveredStages: plan.coveredStages,
        nodeCount: plan.nodeCount,
        author: plan.author,
        isEarlierVersion: false,
        contentMarkdown: newMarkdown
      });
      AppState.selectedPlanId = newId;
      AppState.planDraftBuffers[newId] = newMarkdown;
    } else {
      plan.contentMarkdown = newMarkdown;
      AppState.planDraftBuffers[plan.id] = newMarkdown;
    }
    window.closePlanEditorModal();
    renderCurrentView();
  };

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

  function wrapOrInsertInline(editorEl, tagName, fallbackText, attrs = {}) {
    editorEl.focus();
    const sel = window.getSelection();
    const el = document.createElement(tagName);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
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

  window.applyPlanEditorCommand = function(cmd) {
    const editorEl = document.getElementById('plan-wysiwyg-editor');
    if (!editorEl) return;
    editorEl.focus();
    const block = getActiveBlockInEditor(editorEl);
    if (cmd === 'heading') {
      if (block && /^(P|H[1-6])$/.test(block.tagName) && block.parentNode === editorEl) {
        const nextTag = block.tagName === 'H2' ? 'H3' : (block.tagName === 'H3' ? 'P' : 'H2');
        const replacement = document.createElement(nextTag);
        replacement.innerHTML = block.innerHTML;
        editorEl.replaceChild(replacement, block);
      } else {
        const h2 = document.createElement('h2');
        h2.textContent = '新增计划小节';
        editorEl.appendChild(h2);
      }
    } else if (cmd === 'bold') {
      wrapOrInsertInline(editorEl, 'strong', '重点内容');
    } else if (cmd === 'italic') {
      wrapOrInsertInline(editorEl, 'em', '补充说明');
    } else if (cmd === 'inline-code') {
      wrapOrInsertInline(editorEl, 'code', 'C02-UI-001');
    } else if (cmd === 'link') {
      wrapOrInsertInline(editorEl, 'a', '关联计划说明', { href: 'docs/README.md' });
    } else if (cmd === 'ul' || cmd === 'ol') {
      const list = document.createElement(cmd);
      const li = document.createElement('li');
      const p = document.createElement('p');
      p.textContent = cmd === 'ul' ? '新增无序列表项' : '新增有序列表项';
      li.appendChild(p);
      list.appendChild(li);
      editorEl.appendChild(list);
    } else if (cmd === 'quote') {
      const bq = document.createElement('blockquote');
      const p = document.createElement('p');
      p.textContent = '引用阶段约束与核对要求';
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
      wrap.innerHTML = '<table class="data-table"><thead><tr><th>阶段</th><th>任务说明</th><th>状态</th></tr></thead><tbody><tr><td>S02</td><td>排版编辑验收核对</td><td>进行中</td></tr></tbody></table>';
      editorEl.appendChild(wrap);
    }
  };
})();
