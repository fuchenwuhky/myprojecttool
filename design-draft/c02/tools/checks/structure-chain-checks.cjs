'use strict';
/**
 * 结构预览全流程自动化校验子模块 (tools/checks/structure-chain-checks.cjs)
 * 验证无顶栏、工序节点树、项目切换、原始记录行对齐与长列表收起。
 */

/**
 * 校验工作台首页与工序节点树初始展示状态。
 * @param {object} ctx - 测试上下文
 */
async function verifyWorkbenchAndNodeTree(ctx) {
  const { load, evaluate, check } = ctx;
  await load('workbench', 1280);
  await check('No header.app-topbar and page title preserved', `(()=>{
    const topbar = document.querySelector('header.app-topbar');
    const clock = document.querySelector('#system-clock');
    const pill = document.querySelector('#collector-status-pill');
    const h1 = document.querySelector('#viewport-container h1.page-title')?.textContent.trim();
    return { pass: !topbar && !clock && !pill && h1 === '首页', h1 };
  })()`);
  await load('nodetree', 1280);
  await evaluate(`setNodeTreeViewMode('list')`);
  await check('Nodetree list: no project box, loosened spacing, completed stage & earlier cycles collapsed', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const noProjBox = !document.querySelector('.tree-project-root') && !document.querySelector('.tree-project-header') && !vpText.includes('活跃工程');
    const cycleH = getComputedStyle(document.querySelector('.tree-cycle-header'));
    const stageH = getComputedStyle(document.querySelector('.tree-stage-header'));
    const nodeItem = getComputedStyle(document.querySelector('.tree-node-item'));
    const stageNodes = getComputedStyle(document.querySelector('.tree-stage-nodes'));
    const spacingOk = cycleH.paddingTop === '10px' && cycleH.paddingLeft === '14px'
      && stageH.paddingTop === '10px' && stageH.paddingLeft === '12px'
      && nodeItem.paddingTop === '12px' && nodeItem.paddingLeft === '14px'
      && stageNodes.rowGap === '10px';
    const hasCompletedCollapsed = vpText.includes('阶段 S00: 需求主体与页面信息架构定稿') && vpText.includes('已结束 · 1 项') && !vpText.includes('编制 C02 需求与逐页信息架构');
    const hasCurrentExpanded = vpText.includes('制作 9+1 页面完整可点击草案与视觉验收');
    const hasEarlierCyclesBar = vpText.includes('更早的周期 · 2 个');
    return { pass: noProjBox && spacingOk && hasCompletedCollapsed && hasCurrentExpanded && hasEarlierCyclesBar, noProjBox, spacingOk, hasCompletedCollapsed, hasCurrentExpanded, hasEarlierCyclesBar };
  })()`);
}

/**
 * 校验跨项目切换后折线图与工序列表无上一项目残留。
 * @param {object} ctx - 测试上下文
 */
async function verifyProjectSwitching(ctx) {
  const { evaluate, check } = ctx;
  await evaluate(`switchProject('proj-beta'); setNodeTreeViewMode('linegraph');`);
  await check('Switched project (proj-beta) graph & list only show proj-beta content', `(()=>{
    const graphDots = [...document.querySelectorAll('.line-node-dot')].map(e => e.id);
    const graphOk = graphDots.length === 2 && graphDots.includes('line-dot-ECOMM-001') && graphDots.includes('line-dot-ECOMM-002');
    return { pass: graphOk, graphDots };
  })()`);
  await evaluate(`setNodeTreeViewMode('list')`);
  await check('Switched project (proj-beta) tree list clean', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const listOk = vpText.includes('Sprint 01: 基础购物车架构') && vpText.includes('设计购物车数据模型与接口规范') && !vpText.includes('第二周期 (C02') && !vpText.includes('制作 9+1 页面');
    return { pass: listOk };
  })()`);
}

/**
 * 校验原始记录表头样式与同行垂直居中靠右间距 8px。
 * @param {object} ctx - 测试上下文
 */
async function verifyRawRecordsLayoutAndChunk(ctx) {
  const { evaluate, check } = ctx;
  await evaluate(`switchProject('proj-alpha'); navigateTo('raw-records'); document.querySelector('#viewport-container').scrollTop = 0;`);
  await check('Raw records STA-010: header is 记录, 12px row padding, no 72px height, 4px sub-gap, right status+action inline 8px', `(()=>{
    const headers = [...document.querySelectorAll('.records-table thead th')].map(th => th.textContent.trim());
    const headerOk = JSON.stringify(headers) === JSON.stringify(['发生时间', '记录', '来源', '所属任务', '操作']);
    const firstTd = getComputedStyle(document.querySelector('.records-table tbody td'));
    const padOk = firstTd.paddingTop === '12px' && firstTd.paddingBottom === '12px';
    const primRect = document.querySelector('.records-table .record-primary').getBoundingClientRect();
    const no72Height = primRect.height < 40;
    const secStyle = getComputedStyle(document.querySelector('.records-table td.record-time .record-secondary'));
    const detStyle = getComputedStyle(document.querySelector('.records-table .record-details'));
    const subGapOk = secStyle.marginTop === '4px' && detStyle.marginTop === '4px';
    const groupEl = document.querySelector('.records-table .record-action-group');
    const groupStyle = getComputedStyle(groupEl);
    const statusRect = groupEl.querySelector('.record-status-inline').getBoundingClientRect();
    const btnRect = groupEl.querySelector('button').getBoundingClientRect();
    const sameRowOk = groupStyle.display === 'flex'
      && groupStyle.alignItems === 'center'
      && groupStyle.justifyContent === 'flex-end'
      && groupStyle.columnGap === '8px'
      && Math.abs((statusRect.top + statusRect.height / 2) - (btnRect.top + btnRect.height / 2)) <= 2
      && Math.round(btnRect.left - statusRect.right) === 8;
    const assignSec = document.querySelector('.records-table .record-assignment .record-secondary');
    return {
      pass: headerOk && padOk && no72Height && subGapOk && sameRowOk && !assignSec,
      headers,
      padTop: firstTd.paddingTop,
      padBottom: firstTd.paddingBottom,
      primaryHeight: Math.round(primRect.height),
      subMarginTop: secStyle.marginTop,
      inlineGap: Math.round(btnRect.left - statusRect.right),
      sameRowOk
    };
  })()`);
  await check('Raw records: 20 items shown first + 还有 5 项 + 更早的记录 · 6 条', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    const hasMore5 = vpText.includes('还有 5 项');
    const hasEarlier6 = vpText.includes('更早的记录 · 6 条');
    return { pass: rows === 20 && hasMore5 && hasEarlier6, rows, hasMore5, hasEarlier6 };
  })()`);
}

/**
 * 校验原始记录待核对页签与分段加载更多交互。
 * @param {object} ctx - 测试上下文
 */
async function verifyRawRecordsPendingAndMore(ctx) {
  const { evaluate, check } = ctx;
  await evaluate(`setRawRecordsTab('pending')`);
  await check('Raw records pending tab keeps 待核对 and 确认归属 inline with 8px gap', `(()=>{
    const groupEl = document.querySelector('.records-table .record-action-group');
    const statusEl = groupEl?.querySelector('.record-status-inline.pending');
    const btnEl = groupEl?.querySelector('button');
    if (!statusEl || !btnEl) return { pass: false };
    const statusRect = statusEl.getBoundingClientRect();
    const btnRect = btnEl.getBoundingClientRect();
    return {
      pass: statusEl.textContent.trim() === '待核对'
        && btnEl.textContent.trim() === '确认归属'
        && Math.abs((statusRect.top + statusRect.height / 2) - (btnRect.top + btnRect.height / 2)) <= 2
        && Math.round(btnRect.left - statusRect.right) === 8,
      inlineGap: Math.round(btnRect.left - statusRect.right)
    };
  })()`);
  await evaluate(`setRawRecordsTab('all'); loadMoreListChunk('raw-current');`);
  await check('Raw records after clicking 还有 5 项 shows all 25 current records', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    return { pass: rows === 25 && !vpText.includes('还有 5 项') && vpText.includes('更早的记录 · 6 条'), rows };
  })()`);
}

/**
 * 校验检索自动展开历史组与工序节点详情返回保留现场。
 * @param {object} ctx - 测试上下文
 */
async function verifySearchAndReturnField(ctx) {
  const { load, evaluate, check } = ctx;
  await evaluate(`handleRawRecordsSearch('第一周期 C01 历史验证记录 #01')`);
  await check('Search auto-expands matched earlier group in raw-records', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    handleRawRecordsSearch('');
    return { pass: vpText.includes('第一周期 C01 历史验证记录 #01') && rows >= 1, rows };
  })()`);
  await load('nodetree', 1280, '', 560);
  await evaluate(`(()=>{setNodeTreeViewMode('list'); toggleCollapseGroup('earlierCycles'); toggleCycleExpand('cycle-c01'); toggleStageExpand('stage-c01-s1');})()`);
  await check('Nodetree earlier cycle C01 stage has 20 items + 还有 5 项, and click expands to 25', `(()=>{
    const beforeItems = document.querySelectorAll('.tree-node-item').length;
    const hasMore = document.querySelector('#viewport-container').innerText.includes('还有 5 项');
    loadMoreListChunk('stage-stage-c01-s1');
    const afterItems = document.querySelectorAll('.tree-node-item').length;
    return { pass: beforeItems === 22 && hasMore && afterItems === 27, beforeItems, afterItems };
  })()`);
  await evaluate(`(()=>{document.querySelector('#tree-list-scroll-container').scrollTop = 1450; const items=document.querySelectorAll('.tree-node-item'); items[items.length-1].click();})()`);
  await new Promise(/** 延时等待滚动稳定 */ r => setTimeout(r, 300));
  await evaluate(`navigateTo('node-detail', { nodeId: AppState.currentNodeId })`);
  await evaluate(`returnToPreviousPage()`);
  await new Promise(/** 延时等待返回完成 */ r => setTimeout(r, 120));
  await check('Node-detail in-page return button preserves expansion and scroll without topbar', `(()=>{
    const after = document.querySelector('#tree-list-scroll-container');
    const c01Open = Boolean(AppState.nodeTreeFilter.expandedCycles['cycle-c01']);
    const s1Open = Boolean(AppState.nodeTreeFilter.expandedStages['stage-c01-s1']);
    const topbar = document.querySelector('header.app-topbar');
    return { pass: !topbar && c01Open && s1Open && after && after.scrollTop >= 1200, scrollTop: after?.scrollTop, c01Open, s1Open };
  })()`);
}

/**
 * 校验集中业务问答页面初始清爽布局与无演示字样。
 * @param {object} ctx - 测试上下文
 */
async function verifyQuestionsCleanLayout(ctx) {
  const { load, check, capture } = ctx;
  await load('questions', 1280);
  await check('Questions view STA-011: clean layout, collapsed 背景, 保存答复 button, 8 stages on 1 row, no demo words', `(()=>{
    const vp = document.querySelector('#viewport-container');
    const vpText = vp.innerText;
    const items = document.querySelectorAll('.plans-sidebar .plan-list-item').length;
    const titleBtns = document.querySelectorAll('.page-title-row button').length;
    const noLeaveBtns = titleBtns === 0 && !vpText.includes('查看关联节点') && !vpText.includes('在工序节点图中定位') && !vpText.includes('← 返回');
    const metaLine = document.querySelector('.question-meta-line')?.textContent.trim();
    const noChannelBadge = !vpText.includes('自动回传未验证');
    const bgDetails = document.querySelector('details.question-bg-details');
    const bgSummary = bgDetails?.querySelector('summary')?.textContent.trim();
    const bgCollapsedDefault = !!bgDetails && !bgDetails.open && bgSummary === '背景' && !document.querySelector('.sp-q-box');
    const secTitles = [...document.querySelectorAll('.plans-reader-pane .detail-section-title')].map(el => el.innerText.trim());
    const primaryBtns = [...document.querySelectorAll('.plans-reader-pane .btn-primary')].map(b => b.textContent.trim());
    const chips = [...document.querySelectorAll('.sp-trajectory-bar .sp-stage-chip')];
    const chipTops = new Set(chips.map(c => Math.round(c.getBoundingClientRect().top)));
    const stagesOneRow = chips.length === 8 && chipTops.size === 1 && !vpText.includes('当前阶段：');
    const forbidden = ['演示', '设计示例', '示例内存', '非真实运行数据', '恢复正常示例'];
    const hasForbidden = forbidden.some(w => vpText.includes(w));
    return {
      pass: items === 2 && vpText.includes('已答复 · 2 条') && noLeaveBtns && metaLine === '后端施工 · dsh · 节点 C01-BE-LINK-002' && noChannelBadge && bgCollapsedDefault && JSON.stringify(secTitles) === JSON.stringify(['答复', '进展']) && JSON.stringify(primaryBtns) === JSON.stringify(['保存答复']) && stagesOneRow && !hasForbidden,
      items,
      noLeaveBtns,
      metaLine,
      bgCollapsedDefault,
      secTitles,
      primaryBtns,
      stagesOneRow,
      hasForbidden
    };
  })()`);
  await capture('01-questions-clean-1280');
}

/**
 * 校验集中业务问答背景展开、答复回传与空场景无演示字样。
 * @param {object} ctx - 测试上下文
 */
async function verifyQuestionsAnswerAndEmpty(ctx) {
  const { evaluate, check, capture } = ctx;
  await evaluate(`(()=>{const d = document.querySelector('details.question-bg-details'); if (d) d.open = true;})()`);
  await check('Questions view STA-011: expanding 背景 shows 4 short text lines without cards', `(()=>{
    const lines = [...document.querySelectorAll('.question-bg-lines > div')].map(d => d.textContent.trim());
    const noCards = document.querySelectorAll('.sp-q-box').length === 0;
    return { pass: lines.length === 4 && noCards && lines[0].startsWith('是什么：') && lines[3].startsWith('建议方案：'), count: lines.length, noCards };
  })()`);
  await capture('02-questions-bg-expanded-1280');
  await evaluate(`(()=>{const d = document.querySelector('details.question-bg-details'); if (d) d.open = false; AppState.questionBgOpen = false; submitQuestionAnswer('Q-20261024-002');})()`);
  await check('Questions view STA-011: clicking 保存答复 marks item answered, lands on 6. 已回传, and pops no modal', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const modalOpen = !!document.querySelector('#modal-container .modal-backdrop');
    const activeChip = document.querySelector('.sp-trajectory-bar .sp-stage-chip.active')?.textContent.trim();
    const pendingItems = document.querySelectorAll('.plans-sidebar .plan-list-item').length;
    return {
      pass: !modalOpen && activeChip === '6. 已回传' && pendingItems === 1 && vpText.includes('已答复 · 3 条') && !vpText.includes('演示'),
      modalOpen,
      activeChip,
      pendingItems
    };
  })()`);
  await capture('03-questions-after-save-1280');
  await evaluate(`setScenario('empty')`);
  await check('Questions view STA-011: empty state has no 恢复正常示例 or 演示 words', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const ok = vpText.includes('当前没有待处理的问题') && vpText.includes('返回工作台') && !vpText.includes('恢复正常示例') && !vpText.includes('演示');
    setScenario('normal');
    return { pass: ok };
  })()`);
}

/**
 * 校验集中业务问答页面清爽布局与无演示字样。
 * @param {object} ctx - 测试上下文
 */
async function verifyQuestionsViewClean(ctx) {
  await verifyQuestionsCleanLayout(ctx);
  await verifyQuestionsAnswerAndEmpty(ctx);
}

/**
 * 校验成品与证据页面排版预览、图片截图直接呈现与测试统计指标。
 * @param {object} ctx - 测试上下文
 */
async function verifyArtifactsViewChecks(ctx) {
  const { load, check, evaluate, capture } = ctx;
  await load('artifacts', 1280);
  await check('Artifacts view: Markdown rendered, title matches doc, real date without 未提供', `(()=>{
    const pageTitle = document.querySelector('.page-title')?.textContent.trim();
    const readerTitle = document.querySelector('.artifact-reader-title')?.textContent.trim();
    const hasMdArticle = !!document.querySelector('.artifact-markdown-view h1, .artifact-markdown-view h2');
    const hasTableInMd = !!document.querySelector('.artifact-markdown-view table');
    const hasMetaBar = !!document.querySelector('.artifact-meta-bar');
    const cards = document.querySelectorAll('.artifact-card-item').length;
    const pass = pageTitle === '成品与证据' && !pageTitle.includes('文件') && readerTitle.includes('DES-20261021-001') && hasMdArticle && hasTableInMd && hasMetaBar && cards >= 4;
    return { pass, pageTitle, readerTitle, hasMdArticle, hasTableInMd, cards };
  })()`);
  await check('Artifacts view: 1280px time, size and table short cells strictly single-line', `(()=>{
    const timeEls = [...document.querySelectorAll('.artifact-card-time')];
    const sizeEls = [...document.querySelectorAll('.artifact-card-size')];
    const trs = [...document.querySelectorAll('.artifact-markdown-view tbody tr')];
    const timePass = timeEls.length >= 4 && timeEls.every(function(el) { return el.getClientRects().length === 1; });
    const sizePass = sizeEls.length >= 4 && sizeEls.every(function(el) { return el.getClientRects().length === 1; });
    const tableCellsPass = trs.length >= 5 && trs.every(function(tr) {
      const nameRects = tr.children[1]?.getClientRects()?.length || 0;
      const routeRects = tr.children[2]?.getClientRects()?.length || 0;
      return nameRects === 1 && routeRects === 1;
    });
    return { pass: timePass && sizePass && tableCellsPass, timePass, sizePass, tableCellsPass };
  })()`);
  if (capture) await capture('S17-01-artifacts-markdown-reader-1280.png');
  await evaluate(`(()=>{ previewArtifact('ART-002'); })()`);
  await check('Artifacts view: screenshot artifact renders img directly with sample badge', `(()=>{
    const img = document.querySelector('.artifact-preview-img');
    const badge = document.querySelector('.artifact-sample-badge')?.textContent || '';
    const readerTitle = document.querySelector('.artifact-reader-title')?.textContent.trim();
    const pass = !!img && !!img.getAttribute('src') && badge.includes('示例图片') && readerTitle.includes('ui-structure-preview');
    return { pass, src: img?.getAttribute('src'), badge, readerTitle };
  })()`);
  if (capture) await capture('S17-02-artifacts-image-preview-1280.png');
  await evaluate(`(()=>{ previewArtifact('ART-003'); })()`);
  await check('Artifacts view: test record renders passed/failed summary stats & log box', `(()=>{
    const summary = document.querySelector('.artifact-test-summary');
    const passCard = document.querySelector('.test-stat-card.pass .stat-num')?.textContent.trim();
    const failCard = document.querySelector('.test-stat-card .stat-num')?.textContent.trim();
    const preLog = document.querySelector('.artifact-log-pre')?.textContent || '';
    const pass = !!summary && passCard === '26' && preLog.includes('INFO [runner]');
    return { pass, passCard, hasLog: preLog.includes('INFO [runner]') };
  })()`);
  if (capture) await capture('S17-03-artifacts-test-log-summary-1280.png');
}

/**
 * 校验 Git 提交与成员分工折叠分段。
 * @param {object} ctx - 测试上下文
 */
async function verifyGitTeamViews(ctx) {
  const { load, check, capture } = ctx;
  await load('git', 1280);
  if (capture) await capture('S18-01-git-mode-switch-active-1280.png');
  await check('Git view: shows recent commits first & 还有 3 条 button', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    return { pass: vpText.includes('还有 3 条') };
  })()`);
  await load('team', 1280);
  if (capture) await capture('S19-01-team-clean-2col-1280.png');
  await check('Team view: no separate member-history & past roles inside member details', `(()=>{
    const vp = document.querySelector('#viewport-container');
    const hasHistoryDetails = !!document.querySelector('details.member-history');
    const hasHistoryText = vp.innerText.includes('任职历史');
    const cards = [...document.querySelectorAll('.role-card')];
    const fgzCard = cards.find(c => c.querySelector('.role-assignee')?.textContent.includes('反重力'));
    const dshCard = cards.find(c => c.querySelector('.role-assignee')?.textContent.includes('dsh'));
    const fgzHasPeriod = !!fgzCard && fgzCard.textContent.includes('2026-10-13');
    const dshHasPeriod = !!dshCard && dshCard.textContent.includes('2026-10-11');
    const pass = !hasHistoryDetails && !hasHistoryText && fgzHasPeriod && dshHasPeriod;
    return { pass, hasHistoryDetails, hasHistoryText, fgzHasPeriod, dshHasPeriod };
  })()`);
}

/**
 * 校验系统设置页收干净与三区直接陈列。
 * @param {object} ctx - 测试上下文
 */
async function verifySettingsViewChecks(ctx) {
  const { load, check, capture } = ctx;
  await load('settings', 1280);
  if (capture) await capture('S20-01-settings-clean-1280.png');
  await check('Settings view: 3 sections directly listed, no preview/sample/demo/collapse keywords', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const forbidden = ['结构预览', '设计示例', '连接详情', '全部目录', '演示'];
    const hasForbidden = forbidden.some(w => vpText.includes(w));
    const groups = [...document.querySelectorAll('.settings-section h2')].map(e => e.textContent.trim());
    const paths = document.querySelectorAll('.directory-list li').length;
    const pendingBtn = document.querySelector('.directory-list li .text-link');
    const pass = groups.length === 3 && !hasForbidden && paths === 8 && !!pendingBtn;
    return { pass, groups, hasForbidden, paths, hasPendingBtn: !!pendingBtn };
  })()`);
}

/**
 * 校验 STA-008 首页各处进展一致性、工序图与节点详情多态。
 * @param {object} ctx - 测试上下文
 */
async function verifySta008WorkbenchAndNodeTree(ctx) {
  const { load, evaluate, check, capture } = ctx;
  await load('workbench', 1280);
  await evaluate(`switchProject('proj-vision')`);
  await check('STA-008 Item 1 & 2: workbench role row consistency and dynamic date filter', `(()=>{
    const vp = document.querySelector('#viewport-container').innerText;
    const hasRoleRow = vp.includes('林可') && vp.includes('复核 · 已完成') && vp.includes('反光被误判为划痕');
    const nodes = getProject().nodes;
    const vis07 = nodes.find(n => n.id === 'VIS-07');
    const vis06 = nodes.find(n => n.id === 'VIS-06');
    const todayMatch = matchesNodeTime(vis07.period, 'today');
    const weekMatch = matchesNodeTime(vis06.period, 'week') && !matchesNodeTime(vis06.period, 'today');
    return { pass: hasRoleRow && todayMatch && weekMatch, hasRoleRow, todayMatch, weekMatch };
  })()`);
  await evaluate(`navigateTo('nodetree')`);
  await check('STA-011: line graph in-progress visible, no edge slicing in proj-vision and proj-alpha', `(()=>{
    const c = document.querySelector('#linegraph-scroll-container');
    const cr = c?.getBoundingClientRect() || {};
    const d07 = document.querySelector('#line-dot-VIS-07')?.getBoundingClientRect() || {};
    const c07 = document.querySelector('#line-card-VIS-07')?.getBoundingClientRect() || {};
    const vis07In = d07.left >= cr.left && d07.right <= cr.right;
    const zeroShift = Math.abs(c07.left + c07.width / 2 - (d07.left + d07.width / 2)) < 2;
    const lines = (document.querySelector('#line-card-VIS-07 .process-node-title')?.innerText || '').split(/\\r?\\n/).map(s => s.trim()).filter(Boolean);
    const noDangling = lines.length > 0 && !lines.some(l => l.length === 1);
    const vBoxes = [...document.querySelectorAll('.line-node-card'), ...document.querySelectorAll('.process-stage')].map(e => e.getBoundingClientRect());
    const vSliced = vBoxes.some(r => (r.left < cr.left - 1 && r.right > cr.left + 1) || (r.left < cr.right - 1 && r.right > cr.right + 1));
    switchProject('proj-alpha');
    navigateTo('nodetree');
    const ac = document.querySelector('#linegraph-scroll-container');
    const acr = ac?.getBoundingClientRect() || {};
    const aBoxes = [...document.querySelectorAll('.line-node-card'), ...document.querySelectorAll('.process-stage')].map(e => e.getBoundingClientRect());
    const aSliced = aBoxes.some(r => (r.left < acr.left - 1 && r.right > acr.left + 1) || (r.left < acr.right - 1 && r.right > acr.right + 1));
    const aUi01 = document.querySelector('#line-dot-C02-UI-001')?.getBoundingClientRect() || {};
    const alphaIn = aUi01.left >= acr.left && aUi01.right <= acr.right;
    switchProject('proj-vision');
    navigateTo('nodetree');
    return { pass: vis07In && zeroShift && noDangling && !vSliced && !aSliced && alphaIn, vis07In, zeroShift, noDangling, vSliced, aSliced, alphaIn };
  })()`);
  await evaluate(`switchProject('proj-alpha'); navigateTo('nodetree');`);
  if (capture) await capture('S21-02-nodetree-linegraph-alpha-1280.png');
  await evaluate(`switchProject('proj-vision'); navigateTo('nodetree');`);
  if (capture) await capture('S21-01-nodetree-linegraph-vis07-1280.png');
  await evaluate(`navigateTo('node-detail', { nodeId: 'VIS-03' })`);
  await check('STA-008 Item 5, 6 & 7: node detail appointment status, outputs, and chinese timeline', `(()=>{
    const vp = document.querySelector('#viewport-container').innerText;
    const hasReg = vp.includes('已登记');
    const hasOutput = vp.includes('缺陷类别与判定边界.md');
    const hasCnTimeline = vp.includes('工序时间') && !vp.includes('Timeline');
    return { pass: hasReg && hasOutput && hasCnTimeline, hasReg, hasOutput, hasCnTimeline };
  })()`);
}

/**
 * 校验 STA-008 问答草稿隔离、档案项目隔离、设置扫描与防裁切。
 * @param {object} ctx - 测试上下文
 */
async function verifySta008ViewsAndIsolation(ctx) {
  const { load, evaluate, check } = ctx;
  await load('questions', 1280);
  await evaluate(`switchProject('proj-vision')`);
  await check('STA-008 Item 8: question reply empty default, decision options, and isolated draft', `(()=>{
    const replyArea = document.querySelector('#question-reply-input');
    const decisionOpts = [...document.querySelectorAll('select option')].map(b => b.textContent.trim());
    const passOpts = decisionOpts.includes('批准') && decisionOpts.includes('拒绝并要求调整');
    updateQuestionDraft('Q-VIS-23', '临时草稿测试');
    const draftSaved = getQuestionReplyValue('Q-VIS-23') === '临时草稿测试' && getQuestionReplyValue('Q-VIS-24') === '';
    updateQuestionDraft('Q-VIS-23', '');
    return { pass: Boolean(replyArea) && replyArea.value === '' && passOpts && draftSaved, passOpts, draftSaved };
  })()`);
  await evaluate(`navigateTo('plans')`);
  await check('STA-008 Item 9 & STA-010 Item 2a: archive project isolation and draft wording cleanup', `(()=>{
    const vp = document.querySelector('#viewport-container').innerText;
    const hasVisionDoc = vp.includes('镜头巡检试运行周计划');
    const noAlphaDocs = !vp.includes('编制 C02 需求与逐页信息架构') && !vp.includes('MPL-0001');
    const noDraft = !vp.includes('草案示例数据');
    return { pass: hasVisionDoc && noAlphaDocs && noDraft, hasVisionDoc, noAlphaDocs, noDraft };
  })()`);
  await evaluate(`navigateTo('raw-records')`);
  await check('STA-010 Item 2b & 2c: records locate note and git modal draft wording cleanup', `(()=>{
    showMockFolderModal('test-file.md');
    const recModal = document.querySelector('.modal-dialog')?.innerText || '';
    const recClean = !recModal.includes('此为草案原型交互') && recModal.includes('未调用系统底层进程');
    closeModal();
    navigateTo('git');
    const commit = getGitViewData().visible[0];
    if (commit) handleGitAction('select', commit.hash);
    const gitDetails = document.querySelector('.git-details')?.innerText || '';
    const gitClean = !gitDetails.includes('草案原型') && gitDetails.includes('示例数据');
    const gitVp = document.querySelector('#viewport-container').innerText;
    return { pass: recClean && gitClean && gitVp.includes('示例') && gitVp.includes('关系示意'), recClean, gitClean };
  })()`);
  await evaluate(`navigateTo('settings')`);
  await check('STA-008 Item 10 & 13: dynamic rescan report and demo wording cleanup', `(()=>{
    const vp = document.querySelector('#viewport-container').innerText;
    const reportText = buildDirectoryScanReport();
    const hasBatch = reportText.includes('scratch-on-metal-panel-batch-17');
    const noC01 = !reportText.includes('.c01/');
    const noDemo = !vp.includes('演示') && !reportText.includes('草案原型');
    switchProject('proj-broken');
    const modalText = document.querySelector('.modal-dialog')?.innerText || '';
    const brokenSafeOk = modalText.includes('不会改动真实磁盘或文件') && modalText.includes('保持当前项目不变');
    closeModal();
    return { pass: hasBatch && noC01 && noDemo && brokenSafeOk, hasBatch, noC01, noDemo, brokenSafeOk };
  })()`);
  await load('raw-records', 760);
  await check('STA-008 Item 11 & 12: 760px records scrollable and path word break', `(()=>{
    const wrap = document.querySelector('.records-table-wrap');
    const wrapScrollable = wrap && getComputedStyle(wrap).overflowX === 'auto';
    const cardPath = document.querySelector('.project-card-path');
    const pathStyle = cardPath ? getComputedStyle(cardPath) : null;
    const breakOk = !pathStyle || pathStyle.wordBreak === 'normal';
    return { pass: Boolean(wrapScrollable) && breakOk, wrapScrollable: Boolean(wrapScrollable), breakOk };
  })()`);
}

/**
 * 串联执行全部页面结构与分段校验。
 * @param {object} ctx - 测试上下文
 */
async function runStructureChainChecks(ctx) {
  await verifyWorkbenchAndNodeTree(ctx);
  await verifyProjectSwitching(ctx);
  await verifyRawRecordsLayoutAndChunk(ctx);
  await verifyRawRecordsPendingAndMore(ctx);
  await verifySearchAndReturnField(ctx);
  await verifyQuestionsViewClean(ctx);
  await verifyArtifactsViewChecks(ctx);
  await verifyGitTeamViews(ctx);
  await verifySettingsViewChecks(ctx);
  await verifySta008WorkbenchAndNodeTree(ctx);
  await verifySta008ViewsAndIsolation(ctx);
}

module.exports = { runStructureChainChecks };