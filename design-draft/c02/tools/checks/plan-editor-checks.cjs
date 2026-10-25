'use strict';

/**
 * 校验档案馆侧栏导航、20 种协作约定分类与 PLN 默认展开状态。
 * @param {object} ctx - 测试上下文
 */
async function checkArchiveNavigationAndCategories(ctx) {
  const { load, check, capture } = ctx;
  await load('plans', 1280);
  await check('Archive view STA-016: sidebar shows 档案馆, page title 档案馆, 20 GOV categories with PLN expanded by default', `(()=>{
    const vp = document.querySelector('#viewport-container');
    const navText = document.querySelector('.nav-item[data-page="plans"]')?.textContent.trim();
    const pageTitle = document.querySelector('.page-title')?.textContent.trim();
    const catHeaders = document.querySelectorAll('.archive-cat-header');
    const plnCat = document.querySelector('.archive-cat-header.expanded');
    const plnPrefix = plnCat?.querySelector('.archive-cat-prefix')?.textContent.trim();
    const plnItems = document.querySelectorAll('.archive-cat-body .plan-list-item').length;
    const readerEl = document.querySelector('#plan-reader-content.markdown-rendered-view');
    const hasFormattedHeading = !!readerEl && readerEl.querySelectorAll('h2').length >= 3;
    const noRawMarkers = !!readerEl && !readerEl.innerText.includes('## ');
    const noTextarea = document.querySelectorAll('.plans-reader-pane textarea').length === 0 && !document.querySelector('.sp-editor-split');
    const topBtns = [...document.querySelectorAll('.plans-reader-pane > div:first-child button')].map(b => b.textContent.trim());

    return {
      pass: navText === '档案馆'
        && pageTitle === '档案馆'
        && catHeaders.length === 20
        && plnPrefix === 'PLN'
        && plnItems >= 2
        && hasFormattedHeading
        && noRawMarkers
        && noTextarea
        && JSON.stringify(topBtns) === JSON.stringify(['编辑', '返回工作台']),
      navText,
      pageTitle,
      catCount: catHeaders.length,
      plnPrefix,
      plnItems,
      topBtns
    };
  })()`);
  await capture('S16-01-archive-categories-pln-expanded.png', true);
}

/**
 * 校验点击编辑打开排版富文本编辑大弹窗与工具栏。
 * @param {object} ctx - 测试上下文
 */
async function checkPlanEditorModal(ctx) {
  const { evaluate, check, capture } = ctx;
  await evaluate(`openPlanEditorModal('PLN-20261021-001', 'edit')`);
  await check('Archive view STA-016: clicking 编辑 opens near-full-page WYSIWYG modal with formatted headings and 10 toolbar buttons', `(()=>{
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
  await check('Archive view STA-016: clicking 保存并退出 converts formatted DOM to Markdown, closes modal, and updates reading preview', `(()=>{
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
 * 校验跨分类（BRD 业务需求）文档选择、阅读与同一编辑大弹窗修订链路。
 * @param {object} ctx - 测试上下文
 */
async function checkCrossCategoryEditing(ctx) {
  const { evaluate, check, capture } = ctx;
  await evaluate(`
    selectPlan('BRD-0001');
    openPlanEditorModal('BRD-0001', 'newDraft');
  `);
  await capture('S16-02-archive-brd-editor-modal.png', true);
  await check('Archive view STA-016: cross-category document (BRD-0001) opens the same WYSIWYG modal with 修订并另存 and creates new draft without overwriting', `(()=>{
    const proj = getProject();
    const origBrd = proj.plans.find(p => p.id === 'BRD-0001');
    if (!origBrd) return { pass: false, reason: 'BRD-0001 missing' };
    const origMd = origBrd.contentMarkdown;
    const origCount = proj.plans.length;

    const modal = document.querySelector('#plan-editor-modal');
    const badge = modal?.querySelector('.plan-editor-title-group .badge')?.textContent.trim();
    const editor = document.querySelector('#plan-wysiwyg-editor');
    if (!modal || !editor) return { pass: false, reason: 'modal not open' };

    const p = document.createElement('p');
    p.textContent = '基于已批准 BRD 业务需求修订的新草案段落。';
    editor.appendChild(p);
    saveAndExitPlanEditor();

    const newDraft = proj.plans[0];
    const pass = proj.plans.length === origCount + 1
      && newDraft.status === 'draft'
      && newDraft.prefix === 'BRD'
      && newDraft.id.startsWith('BRD-0001-DRAFT-')
      && newDraft.contentMarkdown.includes('基于已批准 BRD 业务需求修订的新草案段落。')
      && origBrd.contentMarkdown === origMd;

    // 清理本次新增草案并恢复默认 PLN 选中状态
    proj.plans.shift();
    selectPlan('PLN-20261021-001');
    return { pass, badge, newDraftId: newDraft.id, origPreserved: origBrd.contentMarkdown === origMd };
  })()`);
}

/**
 * STA-20261024-016 档案馆分类与大弹窗排版编辑自动化核验入口。
 * @param {object} ctx - 测试上下文
 */
async function runPlanEditorChecks(ctx) {
  await checkArchiveNavigationAndCategories(ctx);
  await checkPlanEditorModal(ctx);
  await checkPlanSaveAndRoundtrip(ctx);
  await checkCrossCategoryEditing(ctx);
}

module.exports = { runPlanEditorChecks };
