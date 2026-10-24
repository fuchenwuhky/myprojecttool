/**
 * C02 应用启动：读取地址参数、初始化页面状态并完成首屏渲染。
 */

/** 读取地址栏项目、节点与页面参数；只接受字符串，不启用演示场景。 */
function readBootOptions() {
  const params = new URLSearchParams(window.location.search);
  const options = {
    page: window.location.hash ? window.location.hash.replace('#', '') : 'project-select',
    projectId: params.get('project') || '',
    nodeId: params.get('nodeId') || ''
  };
  return options;
}

/** 应用启动参数：当前项目必须已在存储中，未知项目保持未选择。 */
function applyBootOptions(options) {
  if (options.projectId && C02_PROJECTS[options.projectId]) {
    AppState.currentProjectId = options.projectId;
    resetProjectState(C02_PROJECTS[options.projectId]);
  }
  if (options.nodeId) {
    AppState.currentNodeId = options.nodeId;
    if (options.page === 'nodetree') AppState.nodeTreeSelectedId = options.nodeId;
  }
  AppState.currentPage = PAGE_TITLES[options.page] ? options.page : 'project-select';
}

/** 首屏渲染：先同步侧栏与顶栏，再写回页面内容。 */
function startC02App() {
  applyBootOptions(readBootOptions());
  updateSidebarProjectCard();
  updateSidebarSelection();
  updateTopBar();
  renderCurrentView();
}

/** 文档就绪后启动；动态加载脚本时由 live-data 显式调用 startC02App。 */
window.addEventListener('DOMContentLoaded', /** 数据已由 live-data 提供时补一次首屏渲染。 */ () => {
  if (typeof window.__c02Data === 'undefined') return;
  startC02App();
});
