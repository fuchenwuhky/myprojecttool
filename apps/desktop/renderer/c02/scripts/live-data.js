/**
 * C02 渲染层数据引导：有 Electron 桥时用真实数据替换示例数据，再加载页面脚本；
 * 服务尚未就绪时短暂重试，始终失败才回退示例并标注。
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
  // 草案默认当前项目为 proj-alpha，这里给它一个真实项目别名，避免首屏落到示例数据。
  if (projects.length > 0) MOCK_PROJECTS['proj-alpha'] = MOCK_PROJECTS[projects[0].id];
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

/** 等一段时间再试；用于服务主进程尚未就绪的窗口期。 */
function c02Wait(ms) {
  return new Promise(/** 定时结算。 */ (resolve) => setTimeout(resolve, ms));
}

/** 单次尝试读取真实项目；服务未就绪时返回空列表。 */
async function c02ListOnce(bridge) {
  const list = await bridge.listProjects();
  return (list && list.data && list.data.items) || [];
}

/** 读真实数据：最多重试约 6 秒，仍未拿到项目则回退示例。 */
async function c02Boot() {
  const bridge = window.myprojecttool;
  if (!bridge) return { live: false, error: 'NO_BRIDGE' };
  let lastError = '';
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      const items = await c02ListOnce(bridge);
      if (items.length > 0) {
        const status = await bridge.getStatus();
        const compliance = await c02ReadCompliance(bridge, items);
        c02ApplyProjects(items, { collector: (status && status.data) || null, compliance });
        return { live: true, projects: items.length };
      }
    } catch (error) {
      lastError = String(error && error.message ? error.message : error);
    }
    await c02Wait(500);
  }
  return { live: false, error: lastError || 'NO_PROJECT' };
}

/** 示例数据时在顶部标注。 */
function c02MockBanner() {
  const bar = document.createElement('div');
  bar.setAttribute('data-c02-banner', 'mock');
  bar.textContent = '当前为示例数据（未连接服务或没有项目）';
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#fef3c7;color:#92400e;padding:4px 12px;font-size:12px;text-align:center';
  document.body.appendChild(bar);
}


/** 把页面上“示例数据”字样改成“真实数据”；仅文本节点，不动结构。 */
function c02RelabelLive() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
  const hits = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeValue && node.nodeValue.includes('示例数据')) hits.push(node);
  }
  for (const node of hits) node.nodeValue = node.nodeValue.replace(/示例数据/g, '真实数据');
}

/** 引导入口：数据就绪后挂载页面脚本。 */
async function c02Bootstrap() {
  const result = await c02Boot();
  window.__c02Data = result;
  await c02LoadScripts(['scripts/app.js', 'scripts/markdown.js', 'scripts/content-view.js', 'scripts/git-view.js']);
  if (result.live) c02RelabelLive();
  if (!result.live) c02MockBanner();
}

void c02Bootstrap();
