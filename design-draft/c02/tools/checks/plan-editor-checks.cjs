'use strict';

/**
 * 校验计划书阅读预览页与顶部操作按钮。
 * @param {object} ctx - 测试上下文
 */
async function checkPlansReaderPage(ctx) {
  const { load, check, capture } = ctx;
  await load('plans', 1280);
  await check('Plans view STA-012: reading page shows formatted preview without textarea, top buttons 编辑 & 返回工作台, and 更早版本 · 2 份 collapsed', `(()=>{
    const vp = document.querySelector('#viewport-container');
    const vpText = vp.innerText;
    const sidebarItems = document.querySelectorAll('.plans-sidebar .plan-list-item').length;
    const hasEarlierBar = vpText.includes('更早版本 · 2 份');
    const readerEl = document.querySelector('#plan-reader-content.markdown-rendered-view');
    const hasFormattedHeading = !!readerEl && readerEl.querySelectorAll('h2').length >= 3;
    const noRawMarkers = !!readerEl && !readerEl.innerText.includes('## ');
    const noTextarea = document.querySelectorAll('.plans-reader-pane textarea').length === 0 && !document.querySelector('.sp-editor-split');
    const topBtns = [...document.querySelectorAll('.plans-reader-pane > div:first-child button')].map(b => b.textContent.trim());
    return {
      pass: sidebarItems === 1 && hasEarlierBar && hasFormattedHeading && noRawMarkers && noTextarea && JSON.stringify(topBtns) === JSON.stringify(['编辑', '返回工作台']),
      sidebarItems,
      hasEarlierBar,
      hasFormattedHeading,
      noRawMarkers,
      noTextarea,
      topBtns
    };
  })()`);
  await capture('S12-01-plans-reader-1280.png', true);
}

/**
 * 校验点击编辑打开排版富文本编辑大弹窗与工具栏。
 * @param {object} ctx - 测试上下文
 */
async function checkPlanEditorModal(ctx) {
  const { evaluate, check, capture } = ctx;
  await evaluate(`openPlanEditorModal('PLN-20261021-001', 'edit')`);
  await check('Plans view STA-012: clicking 编辑 opens near-full-page WYSIWYG modal with formatted headings (no ## source) and 10 toolbar buttons', `(()=>{
    const modal = document.querySelector('#plan-editor-modal');
    const editor = document.querySelector('#plan-wysiwyg-editor[contenteditable="true"]');
    if (!modal || !editor) return { pass: false };
    const modalRect = modal.getBoundingClientRect();
    const editorRect = editor.getBoundingClientRect();
    const isLargeModal = modalRect.width >= 1100 && modalRect.height >= 650 && editorRect.width >= 880;
    const h2Texts = [...editor.querySelectorAll('h2')].map(h => h.textContent.trim());
    const hasFormattedBlocks = h2Texts.includes('1. 周期目标') && editor.querySelectorAll('table').length === 1 && editor.querySelectorAll('ul').length >= 2;
    const noRawHash = !editor.innerText.includes('## ') && !editor.querySelector('textarea');
    const toolbarBtns = [...document.querySelectorAll('#plan-editor-toolbar .plan-toolbar-btn')].map(b => b.textContent.trim());
    const expectedToolbar = ['标题', '加粗', '斜体', '无序列表', '有序列表', '引用', '行内代码', '代码块', '链接', '表格'];
    const toolbarOk = JSON.stringify(toolbarBtns) === JSON.stringify(expectedToolbar);
    const actionBtns = [...document.querySelectorAll('.plan-editor-actions button')].map(b => b.textContent.trim());
    const actionsOk = actionBtns.includes('保存并退出') && actionBtns.includes('不保存退出');
    const conflictHiddenDefault = getComputedStyle(document.querySelector('#plan-editor-conflict-banner')).display === 'none';

    const firstP = editor.querySelector('p');
    if (firstP) {
      firstP.innerHTML = '本周期重点解决开发过程信息面板的完整可读性（<strong>排版内直接编辑已生效</strong> · <em>支持斜体回写</em>）：';
    }
    return {
      pass: isLargeModal && hasFormattedBlocks && noRawHash && toolbarOk && actionsOk && conflictHiddenDefault,
      modalWidth: Math.round(modalRect.width),
      modalHeight: Math.round(modalRect.height),
      editorWidth: Math.round(editorRect.width),
      conflictHiddenDefault,
      toolbarBtns,
      actionBtns
    };
  })()`);
  await capture('S12-02-plans-editor-modal-1280.png', true);
}

/**
 * 校验点击保存并退出关闭弹窗并反向序列化 Markdown。
 * @param {object} ctx - 测试上下文
 */
async function checkPlanSaveAndRoundtrip(ctx) {
  const { evaluate, check, capture } = ctx;
  await evaluate(`saveAndExitPlanEditor()`);
  await check('Plans view STA-012: clicking 保存并退出 converts formatted DOM to Markdown, closes modal without extra popup, and updates reading preview', `(()=>{
    const modalStillOpen = !!document.querySelector('#modal-container').innerHTML.trim();
    const readerEl = document.querySelector('#plan-reader-content.markdown-rendered-view');
    const readerText = readerEl ? readerEl.innerText : '';
    const hasStrong = !!readerEl?.querySelector('strong') && readerEl.querySelector('strong').textContent === '排版内直接编辑已生效';
    const hasEm = !!readerEl?.querySelector('em') && readerEl.querySelector('em').textContent === '支持斜体回写';
    const savedMd = getProject().plans.find(p => p.id === 'PLN-20261021-001')?.contentMarkdown || '';
    const mdRoundTripOk = savedMd.includes('## 1. 周期目标')
      && savedMd.includes('**排版内直接编辑已生效**')
      && savedMd.includes('*支持斜体回写*')
      && savedMd.includes('| 阶段 | 任务说明 | 负责角色 | 交付要求 | 状态 |')
      && savedMd.includes('[C02-UI-001]');
    return {
      pass: !modalStillOpen && hasStrong && hasEm && mdRoundTripOk && readerText.includes('排版内直接编辑已生效'),
      modalStillOpen,
      hasStrong,
      hasEm,
      mdRoundTripOk
    };
  })()`);
  await capture('S12-03-plans-after-save-1280.png', true);
}

/**
 * 校验已批准计划书的修订并另存草稿链路。
 * @param {object} ctx - 测试上下文
 */
async function checkPlanReviseAndDraft(ctx) {
  const { check } = ctx;
  await check('Plans view STA-012: approved plan uses 修订并另存 to create new draft without overwriting original', `(()=>{
    const proj = getProject();
    const approvedPlan = proj.plans.find(p => p.id === 'PLN-20261005-001');
    if (!approvedPlan) return { pass: false };
    const origMd = approvedPlan.contentMarkdown;
    const origCount = proj.plans.length;
    toggleCollapseGroup('plansEarlier');
    selectPlan('PLN-20261005-001');
    const reviseBtn = document.querySelector('#btn-plan-revise');
    const editBtn = document.querySelector('#btn-plan-edit');
    if (!reviseBtn || editBtn || reviseBtn.textContent.trim() !== '修订并另存') {
      return { pass: false, reason: 'missing revise button' };
    }
    openPlanEditorModal('PLN-20261005-001', 'newDraft');
    const editor = document.querySelector('#plan-wysiwyg-editor');
    const p = document.createElement('p');
    p.textContent = '基于已批准版本修订另存的新草稿段落。';
    editor.appendChild(p);
    saveAndExitPlanEditor();

    const newDraft = proj.plans[0];
    const pass = proj.plans.length === origCount + 1
      && newDraft.status === 'draft'
      && newDraft.id.startsWith('PLN-20261005-001-DRAFT-')
      && newDraft.contentMarkdown.includes('基于已批准版本修订另存的新草稿段落。')
      && approvedPlan.contentMarkdown === origMd;

    // 恢复初始计划列表供后续响应式检查使用
    proj.plans.shift();
    AppState.selectedPlanId = 'PLN-20261021-001';
    AppState.collapseState.plansEarlier = false;
    renderCurrentView();
    return { pass, newDraftId: newDraft.id, origPreserved: approvedPlan.contentMarkdown === origMd };
  })()`);
}

/**
 * STA-20261024-012 工作计划书阅读预览与大弹窗排版直接编辑专项自动核验入口。
 * @param {object} ctx - 测试上下文
 */
async function runPlanEditorChecks(ctx) {
  await checkPlansReaderPage(ctx);
  await checkPlanEditorModal(ctx);
  await checkPlanSaveAndRoundtrip(ctx);
  await checkPlanReviseAndDraft(ctx);
}

module.exports = { runPlanEditorChecks };
