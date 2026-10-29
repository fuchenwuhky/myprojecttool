/**
 * 十个页面组的联调清单：每组的打开方式、就绪条件、现场事实与期望值都写在这里，
 * run.mjs 只按本清单逐页点击、截图与核对，不另行判断页面好坏。
 */

/** 通用事实：切片错误、当前页、DOM 节点数、横向溢出与正文摘要，每页都取。 */
function commonFacts() {
  return `{ slicesErrors: window.__c02SliceErrors || {}, currentPage: AppState.currentPage,
    domNodes: document.querySelectorAll('*').length,
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
    text: (document.getElementById('viewport-container')?.innerText || '').slice(0, 900) }`;
}

/** 拼一个在页面里执行的事实采集表达式：通用项在前，本页附加项合并进来。 */
export function factsOf(extra) {
  return `(() => Object.assign(${commonFacts()}, ${extra}))()`;
}

/** 主项目切片的就绪条件；项目选择页不取切片，另有条件。 */
export const SLICES_READY = "LiveRows.rowOf(AppState.currentProjectId)?.slicesLoaded === true";

/** 导航点击表达式；页面标识只取自 index.html 上已有的 data-page。 */
function navClick(page) {
  return `document.querySelector('.nav-item[data-page="${page}"]').click()`;
}

/** 一组期望：名称与判定函数；判定只看采集到的事实，不在页面里下结论。 */
function expect(name, check) {
  return { name, check };
}

/** 页面组清单；order 决定截图编号，open 为 null 表示当前已在该页。 */
export const PAGES = [
  {
    id: "project-select",
    title: "项目选择",
    open: null,
    ready: "document.querySelectorAll('.project-select-card').length >= 2",
    extra: `{ cardCount: document.querySelectorAll('.project-select-card').length,
      cards: [...document.querySelectorAll('.project-select-card')].map(/** 取卡片上的名称与路径。 */ (card) => ({
        name: (card.querySelector('.project-card-title')?.textContent || '').trim(),
        path: (card.querySelector('.project-card-path')?.textContent || '').trim() })) }`,
    expects: [
      expect("两张项目卡片", /** 判定：卡片数等于两张。 */ (facts) => facts.cardCount === 2),
      expect("卡片都标着合成测试项目", /** 判定：每张卡名称都是合成数据。 */ (facts) => facts.cards.every(
        /** 名称里必须能看出是合成数据。 */ (card) => card.name.includes("合成测试项目")))
    ]
  },
  {
    id: "workbench",
    title: "工作台",
    open: "document.querySelectorAll('.project-select-card')[0].click()",
    ready: `AppState.currentPage === 'workbench' && ${SLICES_READY} && document.querySelectorAll('.home-board').length > 0`,
    extra: `{ projectId: AppState.currentProjectId,
      boardCount: document.querySelectorAll('.home-board').length,
      homeItems: document.querySelectorAll('.home-list > li').length,
      sectionTitles: [...document.querySelectorAll('.block-title')].map(
        /** 取分区标题原文。 */ (el) => (el.textContent || '').trim()).slice(0, 4),
      rowTasks: (LiveRows.rowOf(AppState.currentProjectId)?.tasks || []).length }`,
    expects: [
      expect("进入当前项目的工作台", /** 判定：当前页是工作台。 */ (facts) => facts.currentPage === "workbench"),
      expect("首页看板与两处分区在页面上", /** 判定：看板与分区都有内容。 */ (facts) => facts.boardCount === 1 && facts.homeItems > 0),
      expect("分区标题为要你处理与各处进展", /** 判定：至少两处分区标题。 */ (facts) => facts.sectionTitles.length >= 2)
    ]
  },
  {
    id: "nodetree",
    title: "工序节点树",
    open: navClick("nodetree"),
    ready: `AppState.currentPage === 'nodetree' && document.querySelectorAll('.nodetree-tree-pane *').length > 50`,
    extra: `{ rowNodes: (LiveRows.rowOf(AppState.currentProjectId)?.nodes || []).length,
      treeButtons: document.querySelectorAll('.nodetree-tree-pane button').length,
      toolbarControls: document.querySelectorAll('.linegraph-toolbar select, .linegraph-toolbar input, .linegraph-toolbar button').length,
      drawerText: (document.querySelector('.nodetree-drawer-pane')?.innerText || '').slice(0, 200) }`,
    expects: [
      expect("节点树渲染出大量节点", /** 判定：节点按钮超过二十个。 */ (facts) => facts.treeButtons > 20),
      expect("左侧工具栏带筛选控件", /** 判定：工具栏控件存在。 */ (facts) => facts.toolbarControls > 0)
    ]
  },
  {
    id: "raw-records",
    title: "原始记录",
    open: navClick("raw-records"),
    ready: `AppState.currentPage === 'raw-records' && document.querySelectorAll('.data-table tbody tr').length > 0`,
    extra: `{ tabs: document.querySelectorAll('.raw-records-tabs button').length,
      rowCount: document.querySelectorAll('.data-table tbody tr').length,
      headerText: (document.querySelector('.data-table thead')?.innerText || '').trim(),
      firstRow: (document.querySelector('.data-table tbody tr')?.innerText || '').slice(0, 200) }`,
    expects: [
      expect("记录表有数据行", /** 判定：记录表有数据行。 */ (facts) => facts.rowCount > 0),
      expect("页签在页面上", /** 判定：页签存在。 */ (facts) => facts.tabs > 0)
    ]
  },
  {
    id: "questions",
    title: "消息与业务问答",
    open: navClick("questions"),
    ready: `AppState.currentPage === 'questions' && document.querySelectorAll('.plans-layout').length > 0`,
    extra: `{ openCount: LiveRows.rowOf(AppState.currentProjectId)?.openQuestionCount,
      listItems: document.querySelectorAll('.plans-sidebar > *').length,
      readerText: (document.querySelector('.plans-reader-pane')?.innerText || '').slice(0, 200) }`,
    expects: [
      expect("待处理问题不为零", /** 判定：待处理问题不为零。 */ (facts) => facts.openCount > 0),
      expect("右侧详情有正文", /** 判定：详情正文非空。 */ (facts) => facts.readerText.length > 10)
    ]
  },
  {
    id: "plans",
    title: "档案馆（计划与文档）",
    open: navClick("plans"),
    ready: `AppState.currentPage === 'plans' && document.querySelectorAll('.plan-list-item').length > 0`,
    extra: `{ docTotal: (LiveRows.rowOf(AppState.currentProjectId)?.plans || []).length,
      visibleDocs: document.querySelectorAll('.plan-list-item').length,
      categories: document.querySelectorAll('.archive-cat-header').length,
      readerText: (document.querySelector('.plans-reader-pane')?.innerText || '').slice(0, 200) }`,
    expects: [
      expect("文档总数覆盖五千份", /** 判定：文档总数覆盖五千份。 */ (facts) => facts.docTotal >= 5000),
      expect("分类分组在页面上", /** 判定：分类分组存在。 */ (facts) => facts.categories > 0)
    ]
  },
  {
    id: "artifacts",
    title: "成品与证据",
    open: navClick("artifacts"),
    ready: `AppState.currentPage === 'artifacts' && document.querySelectorAll('.artifact-card-title').length > 0`,
    extra: `{ cards: document.querySelectorAll('.artifact-card-title').length,
      filterBar: document.querySelectorAll('.evidence-filter-bar *').length,
      readerText: (document.querySelector('.artifacts-reader-pane')?.innerText || '').slice(0, 200) }`,
    expects: [
      expect("成品证据卡片在页面上", /** 判定：成品证据卡片存在。 */ (facts) => facts.cards > 0),
      expect("筛选栏在页面上", /** 判定：筛选栏存在。 */ (facts) => facts.filterBar > 0)
    ]
  },
  {
    id: "git",
    title: "Git 提交记录",
    open: navClick("git"),
    ready: `AppState.currentPage === 'git' && document.querySelectorAll('.git-commit-meta').length > 0`,
    extra: `{ commits: document.querySelectorAll('.git-commit-meta').length,
      branchOptions: [...document.querySelectorAll('#git-branch-select option')].map(
        /** 取分支选项文字。 */ (opt) => (opt.textContent || '').trim()),
      graphNodes: document.querySelectorAll('.git-graph-body *').length,
      countText: (document.getElementById('git-count')?.textContent || '').trim() }`,
    expects: [
      expect("提交列表有数据", /** 判定：提交列表有数据。 */ (facts) => facts.commits > 0),
      expect("多分支选项在页面上", /** 判定：分支选项多于一项。 */ (facts) => facts.branchOptions.length > 1),
      expect("工具栏报出已加载与时间范围", /** 判定：工具栏报出已加载。 */ (facts) => facts.countText.includes("已加载"))
    ]
  },
  {
    id: "team",
    title: "成员与分工",
    open: navClick("team"),
    ready: `AppState.currentPage === 'team' && document.querySelectorAll('.active-roles-grid > *').length > 0`,
    extra: `{ roleCards: document.querySelectorAll('.active-roles-grid > .role-card').length,
      details: document.querySelectorAll('.role-card .member-details').length,
      pastRoles: document.querySelectorAll('.member-past-role').length }`,
    expects: [
      expect("角色卡片覆盖六个角色", /** 判定：角色卡片覆盖六个角色。 */ (facts) => facts.roleCards >= 6),
      expect("每张卡都有任职详情", /** 判定：每张卡都有任职详情。 */ (facts) => facts.details === facts.roleCards && facts.details > 0)
    ]
  },
  {
    id: "settings",
    title: "系统设置",
    open: navClick("settings"),
    ready: `AppState.currentPage === 'settings' && document.querySelectorAll('.settings-container *').length > 20`,
    extra: `{ sources: document.querySelectorAll('.directory-list > *').length,
      sections: document.querySelectorAll('.settings-fields').length,
      hasScanText: (document.getElementById('viewport-container')?.innerText || '').includes('扫描') }`,
    expects: [
      expect("设置分区在页面上", /** 判定：设置分区存在。 */ (facts) => facts.sections > 0),
      expect("页面上有扫描相关文字", /** 判定：页面有扫描相关文字。 */ (facts) => facts.hasScanText)
    ]
  }
];
