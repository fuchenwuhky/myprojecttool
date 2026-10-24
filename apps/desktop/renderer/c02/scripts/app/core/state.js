/**
 * C02 页面状态：全局页面状态、页面名称与来源现场快照；不含任何示例项目数据。
 */

/** 全局应用状态；数据来源只有 project-store.js 中的真实项目行。 */
const AppState = {
  currentProjectId: '',
  currentPage: 'project-select',
  previousPage: 'project-select',
  previousState: {},
  currentNodeId: null,
  scenario: 'normal',
  nodeTreeFilter: {
    role: 'all',
    status: 'all',
    search: '',
    time: 'all',
    viewMode: 'linegraph',
    expandedProjects: {},
    expandedCycles: {},
    expandedStages: {}
  },
  rawRecordsTab: 'all',
  rawRecordsSearch: '',
  selectedPlanId: null,
  selectedArtifactId: null,
  artifactFilter: { stage: 'all', type: 'all', node: 'all' },
  gitBranch: 'all',
  gitViewMode: 'graph',
  gitSelectedHash: null,
  gitLoadMoreCount: 0,
  nodeTreeSelectedId: null,
  hideFloating: false
};

/** 页面中文名称映射，用于面包屑与返回文案。 */
const PAGE_TITLES = {
  'project-select': '项目选择',
  workbench: '工作台看板',
  nodetree: '工序节点树',
  'node-detail': '节点详情',
  plans: '工作计划书',
  artifacts: '成品与证据',
  git: 'Git 记录',
  'raw-records': '原始事实记录',
  team: '成员与分工',
  settings: '系统设置'
};

/** 取当前项目视图；没有真实项目时返回空壳，页面按空态渲染。 */
function getProject() {
  const project = AppState.currentProjectId ? C02_PROJECTS[AppState.currentProjectId] : null;
  return project || c02EmptyProject();
}

/** 重置项目级局部状态与筛选，切换项目时避免旧项目现场残留。 */
function resetProjectState(project) {
  AppState.currentNodeId = project.nodes.length > 0 ? project.nodes[0].id : null;
  AppState.selectedPlanId = project.plans.length > 0 ? project.plans[0].id : null;
  AppState.selectedArtifactId = project.artifacts.length > 0 ? project.artifacts[0].id : null;
  AppState.nodeTreeFilter = {
    role: 'all',
    status: 'all',
    search: '',
    time: 'all',
    viewMode: 'linegraph',
    expandedProjects: {},
    expandedCycles: {},
    expandedStages: {}
  };
  AppState.rawRecordsTab = 'all';
  AppState.rawRecordsSearch = '';
  AppState.gitBranch = 'all';
  AppState.gitViewMode = 'graph';
  AppState.gitSelectedHash = null;
  AppState.gitLoadMoreCount = 0;
  AppState.nodeTreeSelectedId = null;
  AppState.artifactFilter = { stage: 'all', type: 'all', node: 'all' };
  AppState.previousState = {};
}

/** 读取元素滚动位置；元素不存在时按 0 处理。 */
function scrollTopOfId(elementId) {
  const element = document.getElementById(elementId);
  return element ? element.scrollTop : 0;
}

/** 读取选择器命中的首个元素滚动位置；不存在时按 0 处理。 */
function scrollTopOfSelector(selector) {
  const element = document.querySelector(selector);
  return element ? element.scrollTop : 0;
}

/** 记录进入节点详情前的来源页与全部滚动现场，供返回时恢复。 */
function captureSourceState() {
  if (AppState.currentPage === 'node-detail') return;
  AppState.previousPage = AppState.currentPage;
  AppState.previousState = {
    nodeTreeFilter: JSON.parse(JSON.stringify(AppState.nodeTreeFilter)),
    rawRecordsTab: AppState.rawRecordsTab,
    rawRecordsSearch: AppState.rawRecordsSearch,
    artifactFilter: { ...AppState.artifactFilter },
    scrollPosition: scrollTopOfId('viewport-container'),
    treeListScrollPosition: scrollTopOfId('tree-list-scroll-container'),
    drawerScrollPosition: scrollTopOfSelector('.nodetree-drawer-pane, .tree-detail-drawer'),
    plansReaderScrollPosition: scrollTopOfSelector('.plans-reader-pane'),
    planListScrollPosition: scrollTopOfSelector('.plans-list-pane')
  };
}
