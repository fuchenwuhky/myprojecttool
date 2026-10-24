/**
 * C02 渲染层数据引导：从本地服务读取真实项目后加载页面脚本；
 * 没有项目显示空态，服务不可达显示未连接，不回退任何示例数据。
 */

/** 当前项目代次；切换或重载时递增，用于丢弃旧项目的迟到响应。 */
function c02Generation() {
  return window.__c02Generation || 0;
}

/** 开始新一代：递增代次并清空按项目缓存的筛选与列表。 */
function c02BeginGeneration() {
  window.__c02Generation = c02Generation() + 1;
  window.__c02PageState = null;
  window.__c02RecordState = null;
  return window.__c02Generation;
}

/** 响应是否已过期；过期时调用方不得写入数据或重绘。 */
function c02Stale(gen) {
  return gen !== c02Generation();
}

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

/** 把一条真实项目写成页面需要的形状；未知字段留空，页面按空态或未提供显示。 */
function c02ToProjectRow(project, extras) {
  const scan = extras.compliance[project.id] || null;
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
    collectorStatus: { connected: null, lastHeartbeat: null },
    directoryCompliance: c02ComplianceFromScan(scan),
    cycles: [],
    stages: [],
    nodes: [],
    graphLines: [],
    plans: [],
    artifacts: [],
    rawRecords: [],
    gitCommits: [],
    members: { activeRoles: [], history: [] },
    settings: c02SettingsOf(project, scan)
  };
}

/** 设置页所需的项目、采集与目录字段；没有来源的字段留空或写未提供。 */
function c02SettingsOf(project, scan) {
  return {
    project: {
      name: project.name,
      cycleStructure: '未登记周期',
      currentCycle: '未登记周期',
      directory: project.rootPath || '',
      gitRepo: ''
    },
    collector: {
      dshPlugin: '未提供', port: 0, serverPid: 0, mode: '未提供', autoRetry: '未提供'
    },
    directoryTemplate: {
      standardTree: c02DirectoryRows(scan),
      configurableNote: '按 .c01 目录规范登记'
    }
  };
}

/** 扫描结果转目录检查摘要；尚未扫描时不把未知写成正常。 */
function c02ComplianceFromScan(scan) {
  if (!scan) return { status: 'unknown', pendingPaths: 0, noticeMessage: '尚未扫描' };
  const issues = scan.issues || [];
  const message = issues.length === 0
    ? `已扫描 ${scan.root}：未发现问题`
    : `已扫描 ${scan.root}：${issues.length} 项待核对`;
  return { status: issues.length === 0 ? 'valid' : 'pending', pendingPaths: issues.length, noticeMessage: message };
}

/** 规范目录清单：状态取扫描问题，不预先写成正常。 */
function c02DirectoryRows(scan) {
  const spec = [
    { path: '.c01/project.json', desc: '项目定义' },
    { path: '.c01/roles.json', desc: '角色与任职' },
    { path: '.c01/nodes.json', desc: '工序节点' },
    { path: 'evidence/', desc: '证据文件' }
  ];
  const issues = (scan && scan.issues) || [];
  return spec.map(/** 按扫描问题给单行定状态。 */ (row) => {
    const hit = issues.filter(/** 找出与该路径相关的问题。 */ (issue) => issue.indexOf(row.path) !== -1);
    return { path: row.path, desc: row.desc, status: scan ? (hit.length === 0 ? 'valid' : 'pending') : 'unknown', notice: hit[0] || '' };
  });
}

/** 项目 id 排序：当前项目放第一位，其余保持原顺序；空列表返回空。 */
function c02OrderIds(items) {
  if (items.length === 0) return [];
  const current = items.find(/** 找当前项目。 */ (item) => item.isCurrent === true) || items[0];
  const rest = items.filter(/** 排除当前项目。 */ (item) => item.id !== current.id)
    .map(/** 取 id。 */ (item) => item.id);
  return [current.id].concat(rest);
}

/** 用真实项目重建视图存储；不再保留任何示例项目或别名。 */
function c02ApplyProjects(projects, extras) {
  c02ResetProjectStore();
  for (const project of projects) c02PutProject(c02ToProjectRow(project, extras), project.isCurrent === true);
}

/** 逐项目读取扫描结果；单个失败不影响其他项目。 */
async function c02ReadCompliance(bridge, items) {
  const compliance = {};
  for (const item of items) {
    try {
      const scanned = await bridge.scanProject({ projectId: item.id });
      compliance[item.id] = (scanned && scanned.data) || null;
    } catch {
      compliance[item.id] = null;
    }
  }
  return compliance;
}

/** 等一段时间再试；用于服务主进程尚未就绪的窗口期。 */
function c02Wait(ms) {
  return new Promise(/** 定时结算。 */ (resolve) => setTimeout(resolve, ms));
}

/** 单次尝试读取项目列表；服务未就绪时抛出异常由调用方重试。 */
async function c02ListOnce(bridge) {
  const list = await bridge.listProjects();
  return (list && list.data && list.data.items) || [];
}

/** 取错误消息文本，用于离线原因。 */
function c02Message(error) {
  return String(error && error.message ? error.message : error);
}

/** 单次读取：项目列表、服务状态与目录检查；服务未就绪时抛出由调用方重试。 */
async function c02LoadOnce(bridge, generation) {
  const items = await c02ListOnce(bridge);
  if (c02Stale(generation)) return { stale: true };
  if (items.length === 0) return { empty: true };
  const status = await bridge.getStatus();
  const compliance = await c02ReadCompliance(bridge, items);
  if (c02Stale(generation)) return { stale: true };
  return { items, status, compliance };
}

/** 把一次成功读取写进视图存储，返回启动状态。 */
function c02BootReady(loaded) {
  c02ApplyProjects(loaded.items, { collector: (loaded.status && loaded.status.data) || null, compliance: loaded.compliance });
  return { live: true, projects: loaded.items.length, ids: c02OrderIds(loaded.items) };
}

/** 读真实数据：服务未连接时返回 offline，没有项目时返回 empty，均不回退示例。 */
async function c02Boot() {
  const bridge = window.myprojecttool;
  const generation = c02Generation();
  if (!bridge) return { live: false, offline: true, reason: 'NO_BRIDGE', ids: [] };
  let lastError = '';
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      const loaded = await c02LoadOnce(bridge, generation);
      if (loaded.stale) return { live: false, stale: true, ids: [] };
      if (loaded.empty) return { live: true, empty: true, projects: 0, ids: [] };
      return c02BootReady(loaded);
    } catch (error) {
      lastError = c02Message(error);
    }
    await c02Wait(500);
    if (c02Stale(generation)) return { live: false, stale: true, ids: [] };
  }
  return { live: false, offline: true, reason: lastError || 'SERVICE_UNAVAILABLE', ids: [] };
}

/** 渲染真实数据小卡：记录、待核对、来源、今日与最近一条。 */
function c02RenderStats(summary) {
  const existed = document.getElementById('c02-live-stats');
  if (existed) existed.remove();
  const panel = document.createElement('div');
  panel.id = 'c02-live-stats';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;background:#fff;border:1px solid #e5e7eb;'
    + 'border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;box-shadow:0 4px 16px rgba(0,0,0,.08);min-width:180px';
  const rows = [
    ['记录总数', summary.records],
    ['待核对', summary.pending],
    ['启用来源', summary.sourcesEnabled],
    ['今日记录', summary.todayRecords],
    ['最近一条', summary.lastRecordAt || '暂无']
  ];
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<span style="font-weight:600">真实数据</span>'
    + '<button id="c02-stats-close" style="border:none;background:transparent;cursor:pointer;color:#6b7280">×</button></div>'
    + rows.map(/** 渲染一行。 */ (row) => '<div style="display:flex;justify-content:space-between;gap:12px"><span>' + row[0]
      + '</span><span>' + String(row[1]) + '</span></div>').join('')
    + c02StatsButtonsHtml();
  document.body.appendChild(panel);
  const closeStats = panel.querySelector('#c02-stats-close');
  if (closeStats) closeStats.onclick = /** 收起小卡并留一个恢复标签。 */ () => {
    window.__c02StatsOpen = false;
    panel.remove();
    c02ShowStatsTab();
  };
  c02WireStatsButtons(panel);
}

/** 小卡上的按钮组；两列紧凑排布，事件在 c02WireStatsButtons 里绑定。 */
function c02StatsButtonsHtml() {
  const items = [
    ['c02-live-refresh', '刷新'], ['c02-live-records', '真实记录'], ['c02-live-nodes', '真实节点'],
    ['c02-live-members', '真实成员'], ['c02-live-evidence', '真实证据'], ['c02-live-git', '真实提交'],
    ['c02-live-new-assignment', '新建任职'], ['c02-live-projects', '项目切换'], ['c02-live-register', '登记项目'],
    ['c02-live-newproject', '新建项目'], ['c02-live-autoconnect', '接入智能体'], ['c02-live-plan', '真实计划'],
    ['c02-live-gallery', '文档馆'], ['c02-live-notify', '消息中心'], ['c02-live-sign', '智能体签名']
  ];
  return '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px">'
    + items.map(/** 生成一个按钮。 */ (item) => '<button id="' + item[0] + '" style="padding:4px 6px;border:1px solid #e5e7eb;'
      + 'border-radius:6px;background:#f9fafb;cursor:pointer;font-size:12px">' + item[1] + '</button>').join('') + '</div>';
}

/** 给按钮绑定点击；元素不存在时跳过。 */
function c02Bind(panel, selector, action) {
  const element = panel.querySelector(selector);
  if (element) element.onclick = /** 触发对应面板。 */ () => { void action(); };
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
  const bridge = window.myprojecttool;
  const projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  if (window.__c02StatsOpen !== true) {
    c02ShowStatsTab();
    return;
  }
  const generation = c02Generation();
  try {
    const result = await bridge.workbenchSummary({ projectId });
    if (result && result.data && !c02Stale(generation)) c02RenderStats(result.data);
  } catch { /* 看板读取失败保留旧数字 */ }
}

/** 取当前项目 id；无桥或无项目返回 null。 */
function c02ProjectId() {
  if (typeof AppState !== 'undefined' && AppState.currentProjectId) return AppState.currentProjectId;
  const data = window.__c02Data;
  if (!data || !data.ids || data.ids.length === 0) return null;
  return data.ids[0];
}

/** 生成记录查询参数；pending 只看待核对，today 只看今天。 */
function c02RecordParams(projectId, mode) {
  const pageSize = (window.__c02RecordState && window.__c02RecordState.pageSize) || 100;
  const params = { projectId, limit: pageSize };
  if (mode === 'pending') params.pendingOnly = true;
  if (mode === 'today') params.since = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  const kind = window.__c02RecordState && window.__c02RecordState.kind;
  if (kind) params.kind = kind;
  const sessionRef = window.__c02RecordState && window.__c02RecordState.sessionRef;
  if (sessionRef) params.sessionRef = sessionRef;
  return params;
}

/** 过滤模式的中文名；未知模式按全部处理。 */
function c02ModeLabel(mode) {
  const labels = { all: '全部', pending: '只看待核对', today: '今天' };
  return labels[mode] || '全部';
}

/** 更新侧栏周期文案：没有周期数据时显示“未登记周期”，不留示例文字。 */
function c02UpdateHeader() {
  const element = document.getElementById('sidebar-project-cycle');
  const row = c02StoreCurrentId() ? c02StoredProject(c02StoreCurrentId()) : null;
  if (element) element.textContent = (row && row.currentCycle) || '未登记周期';
}

/** 服务未连接时把页面切到离线态；提示由页面统一渲染，不伪造项目。 */
function c02MarkOffline() {
  if (typeof AppState !== 'undefined') AppState.scenario = 'offline';
}

/** 脚本是动态加载的，不会触发草案的 DOMContentLoaded；这里补一次首屏渲染。 */
function c02FirstRender(result) {
  if (typeof startC02App !== 'function') return;
  if (typeof AppState !== 'undefined' && c02StoreCurrentId()) AppState.currentProjectId = c02StoreCurrentId();
  if (result && result.offline) c02MarkOffline();
  try {
    startC02App();
  } catch { /* 首屏渲染失败时保持空壳，等待后续导航重绘 */ }
}

/** 引导入口：数据就绪后挂载页面脚本，再按服务状态渲染空态或离线态。 */
async function c02Bootstrap() {
  const result = await c02Boot();
  if (result.stale) return;
  window.__c02Data = result;
  await c02LoadScripts([
    'scripts/app/core/state.js', 'scripts/app/core/navigation.js',
    'scripts/app/pages/setup/project-select.js', 'scripts/app/pages/monitor/workbench.js',
    'scripts/app/pages/monitor/node-tree.js', 'scripts/app/pages/monitor/node-detail.js',
    'scripts/app/pages/records/plans.js', 'scripts/app/pages/records/artifacts.js',
    'scripts/app/pages/records/raw-records.js', 'scripts/app/pages/team/team.js',
    'scripts/app/pages/team/settings.js', 'scripts/app/core/boot.js',
    'scripts/markdown.js', 'scripts/content-view.js', 'scripts/git-view.js'
  ]);
  c02FirstRender(result);
  if (!result.live) return;
  c02UpdateHeader();
  await c02SyncDraftNodes();
  await c02SyncDraftGit();
  await c02SyncDraftPlan();
  await c02SyncDraftMembers();
  await c02SyncDraftRecords();
  if (typeof renderCurrentView === 'function') {
    try { renderCurrentView(); } catch { /* 重绘失败不影响后续注入 */ }
  }
  void c02LoadStats();
  c02WatchRoute();
  c02HookNavigate();
  c02WatchDom();
}

void c02Bootstrap();

/** 收起后的小标签；点一下恢复小卡。 */
function c02ShowStatsTab() {
  if (document.getElementById('c02-stats-tab')) return;
  const tab = document.createElement('button');
  tab.id = 'c02-stats-tab';
  tab.textContent = '真实数据';
  tab.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;border:1px solid #e5e7eb;border-radius:999px;'
    + 'background:#fff;padding:6px 12px;font-size:12px;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.08)';
  tab.onclick = /** 恢复小卡。 */ () => {
    tab.remove();
    window.__c02StatsOpen = true;
    void c02LoadStats();
  };
  document.body.appendChild(tab);
}
