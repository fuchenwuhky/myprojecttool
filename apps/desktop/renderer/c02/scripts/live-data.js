/**
 * C02 渲染层数据引导：存在 Electron 桥时用真实数据替换示例数据，再加载页面脚本；
 * 桥不可用或读取失败时保留示例数据，并在窗口顶部显示"示例数据"提示。
 */

/** 依次加载脚本，保证页面脚本在数据就绪后执行。 */
function c02LoadScripts(list) {
  return list.reduce(/** 串联脚本加载。 */ function chain(previous, src) {
    return previous.then(/** 继续下一个脚本。 */ function next() {
      return new Promise(function run(resolve) {
        var script = document.createElement('script');
        script.src = src;
        script.onload = /** 加载成功后继续。 */ function done() { resolve(); };
        script.onerror = /** 加载失败也继续，避免卡死。 */ function failed() { resolve(); };
        document.body.appendChild(script);
      });
    });
  }, Promise.resolve());
}

/** 用真实项目替换示例项目；字段缺失给空值，页面按空态呈现。 */
function c02ApplyProjects(projects, extras) {
  Object.keys(MOCK_PROJECTS).forEach(/** 清空示例项目。 */ function clear(key) { delete MOCK_PROJECTS[key]; });
  projects.forEach(/** 写入一个真实项目。 */ function add(project) {
    MOCK_PROJECTS[project.id] = {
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
  });
}

/** 读取真实数据；任何一步失败都回退示例数据并返回原因。 */
async function c02Boot() {
  var bridge = window.myprojecttool;
  if (!bridge) return { live: false, error: 'NO_BRIDGE' };
  try {
    var list = await bridge.listProjects();
    var items = (list && list.data && list.data.items) || [];
    var status = await bridge.getStatus();
    var compliance = {};
    for (var i = 0; i < items.length; i += 1) {
      var scanned = await bridge.scanProject({ projectId: items[i].id });
      compliance[items[i].id] = (scanned && scanned.data) || null;
    }
    c02ApplyProjects(items, { collector: (status && status.data) || null, compliance: compliance });
    return { live: true, projects: items.length };
  } catch (error) {
    return { live: false, error: String(error && error.message ? error.message : error) };
  }
}

/** 示例数据时在窗口顶部标注，避免被当成真实数据。 */
function c02MockBanner() {
  var bar = document.createElement('div');
  bar.setAttribute('data-c02-banner', 'mock');
  bar.textContent = '当前为示例数据（未连接服务）';
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#fef3c7;color:#92400e;padding:4px 12px;font-size:12px;text-align:center';
  document.body.appendChild(bar);
}

/** 引导入口：数据就绪后挂载页面脚本。 */
function c02Bootstrap() {
  c02Boot().then(/** 数据就绪后挂载页面。 */ function mount(result) {
    window.__c02Data = result;
    return c02LoadScripts(['scripts/app.js', 'scripts/markdown.js', 'scripts/content-view.js', 'scripts/git-view.js']);
  }).then(/** 示例数据时显示提示条。 */ function banner() {
    if (!window.__c02Data || !window.__c02Data.live) c02MockBanner();
  });
}

c02Bootstrap();
