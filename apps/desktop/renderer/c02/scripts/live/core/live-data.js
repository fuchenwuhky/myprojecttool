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
    members: { activeRoles: [], history: [] },
    plans: [],
    rawRecords: [],
    settings: {
      project: {
        name: project.name,
        cycleStructure: '当前周期',
        currentCycle: '当前周期',
        directory: project.rootPath || '',
        gitRepo: ''
      },
      collector: {
        dshPlugin: '未安装', port: 0, serverPid: 0, mode: '未配置', autoRetry: '否'
      },
      directoryTemplate: {
        standardTree: [
          { path: '.c01/project.json', desc: '项目定义', status: 'valid' },
          { path: '.c01/roles.json', desc: '角色与任职', status: 'valid' },
          { path: '.c01/nodes.json', desc: '工序节点', status: 'valid' },
          { path: 'evidence/', desc: '证据文件', status: 'valid' }
        ],
        configurableNote: '按 .c01 目录规范登记'
      }
    },
    stages: [],
    nodes: [],
    records: [],
    artifacts: [],
    git: { branches: [], commits: [] }
  };
}

/** 项目 id 排序：当前项目放第一位，其余保持原顺序。 */
function c02OrderIds(items) {
  var current = items.find(/** 找当前项目。 */ function find(item) { return item.isCurrent === true; }) || items[0];
  var rest = items.filter(/** 排除当前项目。 */ function other(item) { return item.id !== current.id; })
    .map(/** 取 id。 */ function id(item) { return item.id; });
  return [current.id].concat(rest);
}

/** 用真实项目替换示例项目；先把草案示例节点留作“无真实数据”时的展示回退。 */
function c02ApplyProjects(projects, extras) {
  var sample = MOCK_PROJECTS['proj-alpha'];
  window.__c02SampleNodes = sample && sample.nodes ? sample.nodes : [];
  window.__c02SampleLines = sample && sample.graphLines ? sample.graphLines : [];
  c02ClearMock();
  for (const project of projects) MOCK_PROJECTS[project.id] = c02ToProjectRow(project, extras);
  // 草案默认当前项目为 proj-alpha，把别名指向“当前项目”，避免首屏显示旧项目。
  var current = projects.find(/** 找当前项目。 */ function find(item) { return item.isCurrent === true; }) || projects[0];
  if (current) MOCK_PROJECTS['proj-alpha'] = MOCK_PROJECTS[current.id];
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
        return { live: true, projects: items.length, ids: c02OrderIds(items) };
      }
    } catch (error) {
      lastError = String(error && error.message ? error.message : error);
    }
    await c02Wait(500);
  }
  return { live: false, error: lastError || 'NO_PROJECT' };
}

/** 渲染真实数据小卡：记录、待核对、来源、今日与最近一条。 */
function c02RenderStats(summary) {
  var existed = document.getElementById('c02-live-stats');
  if (existed) existed.remove();
  var panel = document.createElement('div');
  panel.id = 'c02-live-stats';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;background:#fff;border:1px solid #e5e7eb;'
    + 'border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;box-shadow:0 4px 16px rgba(0,0,0,.08);min-width:180px';
  var rows = [
    ['记录总数', summary.records],
    ['待核对', summary.pending],
    ['启用来源', summary.sourcesEnabled],
    ['今日记录', summary.todayRecords],
    ['最近一条', summary.lastRecordAt || '暂无']
  ];
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<span style="font-weight:600">真实数据</span>'
    + '<button id="c02-stats-close" style="border:none;background:transparent;cursor:pointer;color:#6b7280">×</button></div>'
    + rows.map(/** 渲染一行。 */ function line(row) {
      return '<div style="display:flex;justify-content:space-between;gap:12px"><span>' + row[0] + '</span><span>'
        + String(row[1]) + '</span></div>';
    }).join('')
    + c02StatsButtonsHtml();
  document.body.appendChild(panel);
  var closeStats = panel.querySelector('#c02-stats-close');
  if (closeStats) closeStats.onclick = /** 收起小卡并留一个恢复标签。 */ function closePanel() {
    window.__c02StatsOpen = false;
    panel.remove();
    c02ShowStatsTab();
  };
  c02WireStatsButtons(panel);
}

/** 小卡上的按钮组；两列紧凑排布，事件在 c02WireStatsButtons 里绑定。 */
function c02StatsButtonsHtml() {
  var items = [
    ['c02-live-refresh', '刷新'], ['c02-live-records', '真实记录'], ['c02-live-nodes', '真实节点'],
    ['c02-live-members', '真实成员'], ['c02-live-evidence', '真实证据'], ['c02-live-git', '真实提交'],
    ['c02-live-new-assignment', '新建任职'], ['c02-live-projects', '项目切换'], ['c02-live-register', '登记项目'], ['c02-live-newproject', '新建项目'], ['c02-live-autoconnect', '接入智能体'], ['c02-live-plan', '真实计划'], ['c02-live-gallery', '文档馆'], ['c02-live-notify', '消息中心'], ['c02-live-sign', '智能体签名']
  ];
  return '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px">'
    + items.map(/** 生成一个按钮。 */ function button(item) {
      return '<button id="' + item[0] + '" style="padding:4px 6px;border:1px solid #e5e7eb;'
        + 'border-radius:6px;background:#f9fafb;cursor:pointer;font-size:12px">' + item[1] + '</button>';
    }).join('') + '</div>';
}

/** 给按钮绑定点击；元素不存在时跳过。 */
function c02Bind(panel, selector, action) {
  var element = panel.querySelector(selector);
  if (element) element.onclick = /** 触发对应面板。 */ function click() { void action(); };
}

/** 绑定小卡上的所有面板按钮。 */
function c02WireStatsButtons(panel) {
  c02Bind(panel, '#c02-live-refresh', c02LoadStats);
  c02Bind(panel, '#c02-live-records', c02LoadRecords);
  c02Bind(panel, '#c02-live-nodes', c02LoadNodes);
  c02Bind(panel, '#c02-live-members', c02LoadMembers);
  c02Bind(panel, '#c02-live-evidence', c02LoadEvidence);
  c02Bind(panel, '#c02-live-git', c02LoadGit);
  c02Bind(panel, '#c02-live-new-assignment', c02OpenNewAssignment);
  c02Bind(panel, '#c02-live-plan', c02LoadPlan);
  c02Bind(panel, '#c02-live-projects', c02OpenProjectPanel);
  c02Bind(panel, '#c02-live-register', c02OpenRegisterProject);
  c02Bind(panel, '#c02-live-newproject', c02OpenNewProject);
  c02Bind(panel, '#c02-live-autoconnect', c02OpenAutoConnect);
  c02Bind(panel, '#c02-live-gallery', c02OpenGallery);
  c02Bind(panel, '#c02-live-notify', c02OpenNotifications);
  c02Bind(panel, '#c02-live-sign', c02OpenSignatures);
}

/** 读取当前项目看板并刷新小卡；默认收起为小标签，点开后才拉取。 */
async function c02LoadStats() {
  var bridge = window.myprojecttool;
  var ids = window.__c02Data && window.__c02Data.ids;
  if (!bridge || !ids || ids.length === 0) return;
  if (window.__c02StatsOpen !== true) {
    c02ShowStatsTab();
    return;
  }
  try {
    var result = await bridge.workbenchSummary({ projectId: ids[0] });
    if (result && result.data) c02RenderStats(result.data);
  } catch { /* 看板读取失败保留旧数字 */ }
}

/** 取当前项目 id；无桥或无项目返回 null。 */
function c02ProjectId() {
  var data = window.__c02Data;
  if (!data || !data.ids || data.ids.length === 0) return null;
  return data.ids[0];
}

/** 生成记录查询参数；pending 只看待核对，today 只看今天。 */
function c02RecordParams(projectId, mode) {
  var pageSize = (window.__c02RecordState && window.__c02RecordState.pageSize) || 100;
  var params = { projectId: projectId, limit: pageSize };
  if (mode === 'pending') params.pendingOnly = true;
  if (mode === 'today') params.since = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  var kind = window.__c02RecordState && window.__c02RecordState.kind;
  if (kind) params.kind = kind;
  var sessionRef = window.__c02RecordState && window.__c02RecordState.sessionRef;
  if (sessionRef) params.sessionRef = sessionRef;
  return params;
}

/** 过滤模式的中文名；未知模式按全部处理。 */
function c02ModeLabel(mode) {
  var labels = { all: '全部', pending: '只看待核对', today: '今天' };
  return labels[mode] || '全部';
}

/** 更新侧栏周期文案：没有周期数据时显示“未登记周期”，不留示例文字。 */
function c02UpdateHeader() {
  var element = document.getElementById('sidebar-project-cycle');
  var row = MOCK_PROJECTS['proj-alpha'];
  var label = row && row.currentCycle ? row.currentCycle : '未登记周期';
  if (element) element.textContent = label;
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

/** 脚本是动态加载的，不会触发草案的 DOMContentLoaded；这里补一次首屏渲染。 */
function c02FirstRender() {
  if (typeof renderCurrentView !== 'function' || typeof AppState === 'undefined') return;
  try {
    if (typeof updateSidebarProjectCard === 'function') updateSidebarProjectCard();
    if (typeof updateSidebarSelection === 'function') updateSidebarSelection();
    if (typeof updateTopBar === 'function') updateTopBar();
    AppState.currentPage = window.location.hash ? window.location.hash.slice(1) : 'project-select';
    renderCurrentView();
  } catch { /* 首屏渲染失败时保持空壳，等待后续导航重绘 */ }
}

/** 引导入口：数据就绪后挂载页面脚本。 */
async function c02Bootstrap() {
  const result = await c02Boot();
  window.__c02Data = result;
  await c02LoadScripts(['scripts/app.js', 'scripts/markdown.js', 'scripts/content-view.js', 'scripts/git-view.js']);
  if (result.live) c02RelabelLive();
  c02FirstRender();
  if (result.live) {
    c02UpdateHeader();
    await c02SyncDraftNodes();
    await c02SyncDraftPlan();
  await c02SyncDraftMembers();
    if (typeof renderCurrentView === 'function') {
      try { renderCurrentView(); } catch { /* 重绘失败不影响后续注入 */ }
    }
    void c02LoadStats();
    c02WatchRoute();
    c02HookNavigate();
    c02WatchDom();
  }
  if (!result.live) c02MockBanner();
}

void c02Bootstrap();


/** 收起后的小标签；点一下恢复小卡。 */
function c02ShowStatsTab() {
  if (document.getElementById('c02-stats-tab')) return;
  var tab = document.createElement('button');
  tab.id = 'c02-stats-tab';
  tab.textContent = '真实数据';
  tab.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;border:1px solid #e5e7eb;border-radius:999px;'
    + 'background:#fff;padding:6px 12px;font-size:12px;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.08)';
  tab.onclick = /** 恢复小卡。 */ function reopen() {
    tab.remove();
    window.__c02StatsOpen = true;
    void c02LoadStats();
  };
  document.body.appendChild(tab);
}
