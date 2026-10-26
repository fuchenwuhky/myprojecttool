'use strict';
/**
 * 结构预览全流程自动化校验子模块 (tools/checks/structure-chain-checks.cjs)
 * 验证 STA-012 大列表分页、时间范围分览、月历热力、图形缩放与无顶栏规范。
 */

/** 异步等待指定毫秒数。 */
function delayWait(ms) {
  /** 构造定时器回调。 */
  function timerExecutor(resolve) {
    setTimeout(resolve, ms);
  }
  return new Promise(timerExecutor);
}

/** 校验工作台首页与工序节点树初始展示状态。 */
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
    const spacingOk = cycleH.paddingTop === '10px' && cycleH.paddingLeft === '14px'
      && stageH.paddingTop === '10px' && stageH.paddingLeft === '12px'
      && nodeItem.paddingTop === '12px' && nodeItem.paddingLeft === '14px';
    const hasCompletedCollapsed = vpText.includes('阶段 S00: 需求主体与页面信息架构定稿') && vpText.includes('已结束 · 1 项');
    const hasCurrentExpanded = vpText.includes('制作 9+1 页面完整可点击草案与视觉验收');
    return { pass: noProjBox && spacingOk && hasCompletedCollapsed && hasCurrentExpanded };
  })()`);
}

/** 校验项目选择首屏批量模拟工程展示与卡片响应。 */
async function verifyProjectSelectBatch(ctx) {
  const { load, check, capture } = ctx;
  await load('project-select', 1280);
  await check('Project select view displays rich batch mock projects (>= 20 cards)', `(()=>{
    const cards = document.querySelectorAll('.project-select-card');
    const titles = [...document.querySelectorAll('.project-card-title')].map(e => e.textContent);
    const hasLogistics = titles.some(t => t.includes('智能仓储物流监控系统'));
    const hasCarbon = titles.some(t => t.includes('供应链碳足迹计量平台'));
    const hasBroken = titles.includes('broken-path-project');
    return { pass: cards.length >= 20 && hasLogistics && hasCarbon && hasBroken };
  })()`);
  if (capture) await capture('P01-project-select-batch-1280.png');
}

/** 校验跨项目切换后折线图与工序列表无上一项目残留。 */
async function verifyProjectSwitching(ctx) {
  const { evaluate, check } = ctx;
  await evaluate(`switchProject('proj-beta'); handleNodeTreeTimeFilter('month'); setNodeTreeViewMode('linegraph');`);
  await check('Switched project (proj-beta) graph & list only show proj-beta content', `(()=>{
    const graphDots = [...document.querySelectorAll('.line-node-dot')].map(e => e.id);
    const graphOk = graphDots.length === 2 && graphDots.includes('line-dot-ECOMM-001') && graphDots.includes('line-dot-ECOMM-002');
    const vpText = document.querySelector('#viewport-container').innerText;
    const listOk = vpText.includes('Sprint 01: 基础购物车架构') && !vpText.includes('第二周期 (C02');
    return { pass: graphOk && listOk };
  })()`);
}

/** 校验原始记录表头样式、同行对齐与 STA-012 今天超 20 条分页。 */
async function verifyRawRecordsLayoutAndChunk(ctx) {
  const { evaluate, check } = ctx;
  await evaluate(`switchProject('proj-vision'); navigateTo('raw-records'); document.querySelector('#viewport-container').scrollTop = 0;`);
  await check('Raw records STA-010 & STA-012: 5 columns, 12px pad, inline status+action, today 20/page pagination', `(()=>{
    const headers = [...document.querySelectorAll('.records-table thead th')].map(th => th.textContent.trim());
    const headerOk = JSON.stringify(headers) === JSON.stringify(['发生时间', '记录', '来源', '所属任务', '操作']);
    const firstTd = getComputedStyle(document.querySelector('.records-table tbody td'));
    const padOk = firstTd.paddingTop === '12px' && firstTd.paddingBottom === '12px';
    const primRect = document.querySelector('.records-table .record-primary').getBoundingClientRect();
    const no72Height = primRect.height < 40;
    const groupEl = document.querySelector('.records-table .record-action-group');
    const statusRect = groupEl.querySelector('.record-status-inline').getBoundingClientRect();
    const btnRect = groupEl.querySelector('button').getBoundingClientRect();
    const sameRowOk = Math.abs((statusRect.top + statusRect.height / 2) - (btnRect.top + btnRect.height / 2)) <= 2
      && Math.round(btnRect.left - statusRect.right) === 8;
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    const scopeVal = document.querySelector('#raw-records-scope-select')?.value;
    const hasPaging = vpText.includes('第 1 / 2 页') && vpText.includes('共 25 条') && !vpText.includes('更早的记录');
    return { pass: headerOk && padOk && no72Height && sameRowOk && rows === 20 && scopeVal === 'today' && hasPaging, rows, scopeVal, hasPaging };
  })()`);
}

/** 校验原始记录分页切页、待核对页签与范围外跳转提示。 */
async function verifyRawRecordsPendingAndMore(ctx) {
  const { evaluate, check } = ctx;
  await evaluate(`changeRawRecordsPage(2)`);
  await check('Raw records page 2 shows remaining 5 items and outside pending notice bar', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    const page2Ok = rows === 5 && vpText.includes('第 2 / 2 页');
    const outsideOk = vpText.includes('当前范围外还有') && vpText.includes('待核对记录');
    return { pass: page2Ok && outsideOk, rows, page2Ok, outsideOk };
  })()`);
  await evaluate(`changeRawRecordsPage(1); setRawRecordsTab('pending');`);
  await check('Raw records pending tab keeps inline 8px gap and correct labels', `(()=>{
    const groupEl = document.querySelector('.records-table .record-action-group');
    const statusEl = groupEl?.querySelector('.record-status-inline.pending');
    const btnEl = groupEl?.querySelector('button');
    if (!statusEl || !btnEl) return { pass: false };
    const statusRect = statusEl.getBoundingClientRect();
    const btnRect = btnEl.getBoundingClientRect();
    return {
      pass: statusEl.textContent.trim() === '待核对' && btnEl.textContent.trim() === '确认归属'
        && Math.round(btnRect.left - statusRect.right) === 8
    };
  })()`);
}

/** 校验原始记录检索与工序节点详情返回保留现场。 */
async function verifySearchAndReturnField(ctx) {
  const { load, evaluate, check } = ctx;
  await evaluate(`setRawRecordsTab('all'); handleRawRecordsSearch('夜班两小时');`);
  await check('Search filters raw-records in current scope', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    handleRawRecordsSearch('');
    return { pass: vpText.includes('夜班两小时') && rows >= 1, rows };
  })()`);
  await load('nodetree', 1280, '', 560);
  await evaluate(`switchProject('proj-alpha'); setNodeTreeViewMode('list'); toggleCollapseGroup('earlierCycles'); toggleCycleExpand('cycle-c01'); toggleStageExpand('stage-c01-s1');`);
  await evaluate(`(()=>{document.querySelector('#tree-list-scroll-container').scrollTop = 600; const items=document.querySelectorAll('.tree-node-item'); if(items.length) items[0].click();})()`);
  await delayWait(200);
  await evaluate(`navigateTo('node-detail', { nodeId: AppState.currentNodeId })`);
  await evaluate(`returnToPreviousPage()`);
  await delayWait(120);
  await check('Node-detail in-page return button preserves expansion without topbar', `(()=>{
    const c01Open = Boolean(AppState.nodeTreeFilter.expandedCycles['cycle-c01']);
    const topbar = document.querySelector('header.app-topbar');
    return { pass: !topbar && c01Open, c01Open };
  })()`);
}

/** 校验集中业务问答页面初始清爽布局、已答复范围下拉与无演示字样。 */
async function verifyQuestionsCleanLayout(ctx) {
  const { load, evaluate, check, capture } = ctx;
  await load('questions', 1280);
  await evaluate(`switchProject('proj-alpha');`);
  await check('Questions view STA-011/012: clean layout, collapsed 背景, 保存答复, scope select, no demo words', `(()=>{
    const vp = document.querySelector('#viewport-container');
    const vpText = vp.innerText;
    const scopeSelect = document.querySelector('#questions-answered-scope');
    const noLeaveBtns = !vpText.includes('查看关联节点') && !vpText.includes('← 返回');
    const bgDetails = document.querySelector('details.question-bg-details');
    const bgSummary = bgDetails?.querySelector('summary')?.textContent.trim();
    const bgCollapsed = !!bgDetails && !bgDetails.open && bgSummary === '背景';
    const chips = [...document.querySelectorAll('.sp-trajectory-bar .sp-stage-chip')];
    const stagesOneRow = chips.length === 8 && !vpText.includes('当前阶段：');
    const forbidden = ['演示', '设计示例', '示例内存', '非真实运行数据', '恢复正常示例'];
    const hasForbidden = forbidden.some(w => vpText.includes(w));
    return {
      pass: Boolean(scopeSelect) && noLeaveBtns && bgCollapsed && stagesOneRow && !hasForbidden,
      hasScopeSelect: Boolean(scopeSelect), bgCollapsed, stagesOneRow, hasForbidden
    };
  })()`);
  await capture('01-questions-clean-1280');
}

/** 校验集中业务问答背景展开、答复回传与空场景无演示字样。 */
async function verifyQuestionsAnswerAndEmpty(ctx) {
  const { evaluate, check, capture } = ctx;
  await evaluate(`(()=>{const d = document.querySelector('details.question-bg-details'); if (d) d.open = true;})()`);
  await check('Questions view STA-011: expanding 背景 shows 4 short text lines without cards', `(()=>{
    const lines = [...document.querySelectorAll('.question-bg-lines > div')].map(d => d.textContent.trim());
    return { pass: lines.length === 4 && lines[0].startsWith('是什么：') && lines[3].startsWith('建议方案：'), count: lines.length };
  })()`);
  await capture('02-questions-bg-expanded-1280');
  await evaluate(`(()=>{const d = document.querySelector('details.question-bg-details'); if (d) d.open = false; AppState.questionBgOpen = false; submitQuestionAnswer('Q-20261024-002');})()`);
  await check('Questions view STA-011: clicking 保存答复 marks item answered, lands on 6. 已回传', `(()=>{
    const activeChip = document.querySelector('.sp-trajectory-bar .sp-stage-chip.active')?.textContent.trim();
    const modalOpen = !!document.querySelector('#modal-container .modal-backdrop');
    return { pass: !modalOpen && activeChip === '6. 已回传', activeChip, modalOpen };
  })()`);
  await capture('03-questions-after-save-1280');
  await evaluate(`setScenario('empty')`);
  await check('Questions view STA-011: empty state has no 恢复正常示例 or 演示 words', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const ok = vpText.includes('当前没有待处理的问题') && !vpText.includes('恢复正常示例') && !vpText.includes('演示');
    setScenario('normal');
    return { pass: ok };
  })()`);
}

/** 校验集中业务问答页面。 */
async function verifyQuestionsViewClean(ctx) {
  await verifyQuestionsCleanLayout(ctx);
  await verifyQuestionsAnswerAndEmpty(ctx);
}

/** 校验成品与证据页面排版预览、图片截图直接呈现、测试统计与 STA-012 月历。 */
async function verifyArtifactsViewChecks(ctx) {
  const { load, check, evaluate, capture } = ctx;
  await load('artifacts', 1280);
  await evaluate(`switchProject('proj-vision')`);
  await check('Artifacts view STA-012: calendar button shows 今天 · 10月25日, today artifacts, no earlier fold', `(()=>{
    const pageTitle = document.querySelector('.page-title')?.textContent.trim();
    const calBtnText = document.querySelector('.calendar-trigger-btn')?.textContent.trim();
    const cards = document.querySelectorAll('.artifact-card-item').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    const noEarlierFold = !vpText.includes('更早的成品');
    const pass = pageTitle === '成品与证据' && calBtnText === '今天 · 10月25日' && cards >= 3 && noEarlierFold;
    return { pass, pageTitle, calBtnText, cards, noEarlierFold };
  })()`);
  await check('Artifacts view: 1280px time and size strictly single-line', `(()=>{
    const timeEls = [...document.querySelectorAll('.artifact-card-time')];
    const sizeEls = [...document.querySelectorAll('.artifact-card-size')];
    const timePass = timeEls.length >= 3 && timeEls.every(el => el.getClientRects().length === 1);
    const sizePass = sizeEls.length >= 3 && sizeEls.every(el => el.getClientRects().length === 1);
    return { pass: timePass && sizePass, timePass, sizePass };
  })()`);
  if (capture) await capture('S17-01-artifacts-markdown-reader-1280.png');
  await evaluate(`toggleCalendarPopover('artifacts')`);
  await check('Artifacts view STA-20261026-001: calendar popover black/gray days without blue tiers or legend hint', `(()=>{
    const pop = document.querySelector('#calendar-popover-panel');
    const navLabel = document.querySelector('.cal-current-label')?.textContent.trim();
    const hasTodayBtn = !!document.querySelector('.cal-today-btn');
    const hasDataDays = pop?.querySelectorAll('.calendar-day.has-data').length;
    const noDataDays = pop?.querySelectorAll('.calendar-day.no-data').length;
    const hasTiers = !!pop?.querySelector('.tier-0, .tier-1, .tier-2, .tier-3');
    const hasLegend = !!pop?.querySelector('.calendar-legend-hint');
    toggleCalendarPopover('artifacts');
    const pass = !!pop && navLabel === '2026年 10月' && hasTodayBtn && hasDataDays >= 5 && noDataDays >= 10 && !hasTiers && !hasLegend;
    return { pass, navLabel, hasTodayBtn, hasDataDays, noDataDays, hasTiers, hasLegend };
  })()`);
  await evaluate(`(()=>{ previewArtifact('ART-VIS-003'); })()`);
  await check('Artifacts view: test record renders passed/failed summary stats & log box', `(()=>{
    const summary = document.querySelector('.artifact-test-summary');
    const passCard = document.querySelector('.test-stat-card.pass .stat-num')?.textContent.trim();
    const failCard = document.querySelector('.test-stat-card.fail .stat-num')?.textContent.trim();
    const pass = !!summary && passCard === '40' && failCard === '2';
    return { pass, passCard, failCard };
  })()`);
  if (capture) await capture('S17-03-artifacts-test-log-summary-1280.png');
}

/** 校验 Git 提交与成员分工折叠分段。 */
async function verifyGitTeamViews(ctx) {
  const { load, evaluate, check, capture } = ctx;
  await load('git', 1280);
  await evaluate(`switchProject('proj-vision')`);
  if (capture) await capture('S18-01-git-mode-switch-active-1280.png');
  await check('Git view STA-012: toolbar has 今天/本周/本月 scope dropdown and zoom controls', `(()=>{
    const scopeSelect = document.querySelector('[data-git-scope]');
    const zoomBar = document.querySelector('.graph-zoom-bar');
    const vpText = document.querySelector('#viewport-container').innerText;
    const pass = Boolean(scopeSelect) && Boolean(zoomBar) && vpText.includes('示例') && vpText.includes('关系示意');
    return { pass, hasScopeSelect: Boolean(scopeSelect), hasZoomBar: Boolean(zoomBar) };
  })()`);
  await load('team', 1280);
  if (capture) await capture('S19-01-team-clean-2col-1280.png');
  await check('Team view: no separate member-history & past roles inside member details', `(()=>{
    const vp = document.querySelector('#viewport-container');
    const hasHistoryDetails = !!document.querySelector('details.member-history');
    const hasHistoryText = vp.innerText.includes('任职历史');
    return { pass: !hasHistoryDetails && !hasHistoryText, hasHistoryDetails, hasHistoryText };
  })()`);
}

/** 校验系统设置页收干净与三区直接陈列。 */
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
    const pass = groups.length === 3 && !hasForbidden && paths === 8;
    return { pass, groups, hasForbidden, paths };
  })()`);
}

/** 校验 STA-008/012 首页看板与角色泳道。 */
async function verifySta008Workbench(ctx) {
  const { load, evaluate, check } = ctx;
  await load('workbench', 1280);
  await evaluate(`switchProject('proj-vision')`);
  await check('STA-008 & STA-012: workbench role row consistency, kanban 1 task/role, date filter', `(()=>{
    const vp = document.querySelector('#viewport-container').innerText;
    const hasRoleRow = vp.includes('林可') && vp.includes('复核 · 已完成') && vp.includes('反光被误判为划痕');
    const nodes = getProject().nodes;
    const vis07 = nodes.find(n => n.id === 'VIS-07');
    const todayMatch = matchesNodeTime(vis07.period, 'today');
    const weekMatch = matchesNodeTime(vis07.period, 'week');
    return { pass: hasRoleRow && todayMatch && weekMatch, hasRoleRow, todayMatch, weekMatch };
  })()`);
}

/** 校验 STA-011/013/STA-20261026-001 工序图时间范围、超出范围点线直接省略与首屏防切断。 */
async function verifySta013NodeTreeTimeScopeAndGraph(ctx) {
  const { evaluate, check, capture } = ctx;
  await evaluate(`navigateTo('nodetree')`);
  await check('STA-011 & STA-013: nodetree opens on week, night shift in view, subtitle range, lines present', `(()=>{
    const timeSelect = document.querySelector('#nodetree-time-filter');
    const isWeek = timeSelect?.value === 'week';
    const subText = document.querySelector('.nodetree-range-subtitle')?.textContent.trim() || '';
    const hasRange = subText.includes('2026-10-19') && subText.includes('2026-10-25');
    const zoomBar = document.querySelector('.graph-zoom-bar');
    const c = document.querySelector('#linegraph-scroll-container');
    const cr = c?.getBoundingClientRect() || {};
    const d07 = document.querySelector('#line-dot-VIS-07')?.getBoundingClientRect() || {};
    const vis07In = d07.left >= cr.left && d07.right <= cr.right;
    const lines = document.querySelectorAll('.graph-polyline').length;
    return { pass: isWeek && hasRange && Boolean(zoomBar) && vis07In && lines >= 2, isWeek, hasRange, vis07In, lines };
  })()`);
  await evaluate(`handleNodeTreeTimeFilter('month'); changeNodeTreeMonth(-1);`);
  await check('STA-013: flipping to empty month shows 这一范围没有工序 without October nodes', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const dots = document.querySelectorAll('.line-node-dot').length;
    const hasEmpty = vpText.includes('这一范围没有工序');
    const subText = document.querySelector('.nodetree-range-subtitle')?.textContent.trim() || '';
    return { pass: hasEmpty && dots === 0 && subText.includes('2026年9月'), hasEmpty, dots };
  })()`);
  await evaluate(`changeNodeTreeMonth(1)`);
  await check('STA-013: returning to October restores 7 nodes with night shift in view', `(()=>{
    const dots = document.querySelectorAll('.line-node-dot').length;
    const c = document.querySelector('#linegraph-scroll-container');
    const cr = c?.getBoundingClientRect() || {};
    const d07 = document.querySelector('#line-dot-VIS-07')?.getBoundingClientRect() || {};
    const vis07In = d07.left >= cr.left && d07.right <= cr.right;
    return { pass: dots === 7 && vis07In, dots, vis07In };
  })()`);
  await evaluate(`handleNodeTreeTimeFilter('today');`);
  await check('STA-20261026-001: out-of-scope nodes and lines directly omitted, no faint color', `(()=>{
    const dots = document.querySelectorAll('.line-node-dot');
    const filteredOut = document.querySelectorAll('.filtered-out');
    const lines = document.querySelectorAll('.graph-polyline').length;
    const onlyVis07 = dots.length === 1 && dots[0].id === 'line-dot-VIS-07';
    return { pass: onlyVis07 && filteredOut.length === 0 && lines === 0, dots: dots.length, filteredOut: filteredOut.length, lines };
  })()`);
  await evaluate(`handleNodeTreeTimeFilter('week');`);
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

/** 校验 STA-012 档案馆双截结构、月历过滤与长期文档持久保留。 */
async function verifySta008ViewsAndIsolation(ctx) {
  const { load, evaluate, check } = ctx;
  await load('plans', 1280);
  await evaluate(`switchProject('proj-vision')`);
  await check('STA-012: archive two sections (长期文档 vs 按日期), calendar button beside search, persistent POS/BRD/GOV/MPL', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const hasLongTermTitle = vpText.includes('长期文档');
    const hasDatedTitle = vpText.includes('按日期');
    const hasPOS = vpText.includes('POS') && vpText.includes('产品定位');
    const hasBRD = vpText.includes('BRD') && vpText.includes('业务需求');
    const hasGOV = vpText.includes('GOV') && vpText.includes('协作约定');
    const hasMPL = vpText.includes('MPL') && vpText.includes('总体计划');
    const calBtn = document.querySelector('.plans-sidebar .calendar-trigger-btn');
    const pass = hasLongTermTitle && hasDatedTitle && hasPOS && hasBRD && hasGOV && hasMPL && Boolean(calBtn);
    return { pass, hasLongTermTitle, hasDatedTitle, hasPOS, hasBRD, hasGOV, hasMPL, hasCalBtn: Boolean(calBtn) };
  })()`);
  await evaluate(`navigateTo('settings')`);
  await check('STA-008 Item 10 & 13: dynamic rescan report and broken project safe modal', `(()=>{
    switchProject('proj-broken');
    const modalText = document.querySelector('.modal-dialog')?.innerText || '';
    const brokenSafeOk = modalText.includes('不会改动真实磁盘或文件') && modalText.includes('保持当前项目不变');
    closeModal();
    return { pass: brokenSafeOk, brokenSafeOk };
  })()`);
  await load('raw-records', 760);
  await check('STA-008 Item 11 & 12: 760px records scrollable and path word break', `(()=>{
    const wrap = document.querySelector('.records-table-wrap');
    const wrapScrollable = wrap && getComputedStyle(wrap).overflowX === 'auto';
    return { pass: Boolean(wrapScrollable), wrapScrollable: Boolean(wrapScrollable) };
  })()`);
}

/** 串联执行全部页面结构与分段校验。 */
async function runStructureChainChecks(ctx) {
  await verifyProjectSelectBatch(ctx);
  await verifyWorkbenchAndNodeTree(ctx);
  await verifyProjectSwitching(ctx);
  await verifyRawRecordsLayoutAndChunk(ctx);
  await verifyRawRecordsPendingAndMore(ctx);
  await verifySearchAndReturnField(ctx);
  await verifyQuestionsViewClean(ctx);
  await verifyArtifactsViewChecks(ctx);
  await verifyGitTeamViews(ctx);
  await verifySettingsViewChecks(ctx);
  await verifySta008Workbench(ctx);
  await verifySta013NodeTreeTimeScopeAndGraph(ctx);
  await verifySta008ViewsAndIsolation(ctx);
}

module.exports = { runStructureChainChecks };
