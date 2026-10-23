/**
 * C02 渲染层数据引导：有 Electron 桥时用真实数据替换示例数据，再加载页面脚本；
 * 无桥或读取失败时保留示例数据，并在顶部标注，避免示例当真实。
 */

/** 依次加载脚本，保证页面脚本在数据就绪后执行。 */
async function c02LoadScripts(list) {
  for (const src of list) {
    await c02LoadOne(src);
  }
}

/** 插入单个脚本标签；加载失败也继续，避免整页卡死。 */
function c02LoadOne(src) {
  return new Promise(/** 创建脚本并在完成或失败时结算。 */ (resolve) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = /** 成功结算。 */ () => resolve();
    script.onerror = /** 失败也结算。 */ () => resolve();
    document.body.appendChild(script);
  });
}

/** 清空示例项目。 */
function c02ClearMock() {
  for (const key of Object.keys(MOCK_PROJECTS)) delete MOCK_PROJECTS[key];
}

/** 把一条真实项目写成页面需要的形状；未知字段给空值，页面按空态显示。 */
function c02ToProjectRow(project, extras) {
  return {
    id: project.id,
    name: project.name,
    shortName: project.name,
    rootPath: project.rootPath || '',
    repository: '',
    defaultBranch: '',
    currentCycle: '',
    cycleStructure: '',
    currentStage: '',
    lastOpened: project.createdAt || '',
    status: project.isCurrent ? 'active' : 'idle',
    collectorStatus: extras.collector,
    directoryCompliance: extras.compliance[project.id]
      || { status: 'unknown', scannedPaths: 0, validPaths: 0, pendingPaths: 0, noticeMessage: '尚未扫描' },
    cycles: [],
    stages: [],
    nodes: [],
    records: [],
    artifacts: [],
    git: { branches: [], commits: [] }
  };
}

/** 用真实项目替换示例项目。 */
function c02ApplyProjects(projects, extras) {
  c02ClearMock();
  for (const project of projects) MOCK_PROJECTS[project.id] = c02ToProjectRow(project, extras);
}

/** 逐项目读取扫描结果；单个失败不影响其他项目。 */
async function c02ReadCompliance(bridge, items) {
  const compliance = {};
  for (const item of items) {
    const scanned = await bridge.scanProject({ projectId: item.id });
    compliance[item.id] = (scanned && scanned.data) || null;
  }
  return compliance;
}

/** 读真实数据；失败返回原因，由调用方决定回退。 */
async function c02Boot() {
  const bridge = window.myprojecttool;
  if (!bridge) return { live: false, error: 'NO_BRIDGE' };
  try {
    const list = await bridge.listProjects();
    const items = (list && list.data && list.data.items) || [];
    const status = await bridge.getStatus();
    const compliance = await c02ReadCompliance(bridge, items);
    c02ApplyProjects(items, { collector: (status && status.data) || null, compliance });
    return { live: true, projects: items.length };
  } catch (error) {
    return { live: false, error: String(error && error.message ? error.message : error) };
  }
}

/** 示例数据时在顶部标注。 */
function c02MockBanner() {
  const bar = document.createElement('div');
  bar.setAttribute('data-c02-banner', 'mock');
  bar.textContent = '当前为示例数据（未连接服务）';
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#fef3c7;color:#92400e;padding:4px 12px;font-size:12px;text-align:center';
  document.body.appendChild(bar);
}

/** 引导入口：数据就绪后挂载页面脚本。 */
async function c02Bootstrap() {
  const result = await c02Boot();
  window.__c02Data = result;
  await c02LoadScripts(['scripts/app.js', 'scripts/markdown.js', 'scripts/content-view.js', 'scripts/git-view.js']);
  if (!result.live) c02MockBanner();
}

void c02Bootstrap();
