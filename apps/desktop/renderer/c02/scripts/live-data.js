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
        return { live: true, projects: items.length, ids: items.map(/** 取项目 id。 */ (item) => item.id) };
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
  panel.innerHTML = '<div style="font-weight:600;margin-bottom:6px">真实数据</div>'
    + rows.map(/** 渲染一行。 */ function line(row) {
      return '<div style="display:flex;justify-content:space-between;gap:12px"><span>' + row[0] + '</span><span>'
        + String(row[1]) + '</span></div>';
    }).join('')
    + '<button id="c02-live-refresh" style="margin-top:8px;width:100%;padding:4px;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">刷新</button>'
    + '<button id="c02-live-records" style="margin-top:6px;width:100%;padding:4px;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">真实记录</button>'
    + '<button id="c02-live-nodes" style="margin-top:6px;width:100%;padding:4px;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">真实节点</button>'
    + '<button id="c02-live-members" style="margin-top:6px;width:100%;padding:4px;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">真实成员</button>'
    + '<button id="c02-live-evidence" style="margin-top:6px;width:100%;padding:4px;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">真实证据</button>'
    + '<button id="c02-live-git" style="margin-top:6px;width:100%;padding:4px;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">真实提交</button>'
    + '<button id="c02-live-new-assignment" style="margin-top:6px;width:100%;padding:4px;border:1px solid #e5e7eb;'
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">新建任职</button>';
  document.body.appendChild(panel);
  var assignmentButton = panel.querySelector('#c02-live-new-assignment');
  if (assignmentButton) assignmentButton.onclick = /** 打开新建任职面板。 */ function openAssignment() { void c02OpenNewAssignment(); };
  var evidenceButton = panel.querySelector('#c02-live-evidence');
  if (evidenceButton) evidenceButton.onclick = /** 打开证据面板。 */ function openEvidence() { void c02LoadEvidence(); };
  var gitButton = panel.querySelector('#c02-live-git');
  if (gitButton) gitButton.onclick = /** 打开提交面板。 */ function openGit() { void c02LoadGit(); };
  var membersButton = panel.querySelector('#c02-live-members');
  if (membersButton) membersButton.onclick = /** 打开真实成员面板。 */ function openMembers() { void c02LoadMembers(); };
  var nodesButton = panel.querySelector('#c02-live-nodes');
  if (nodesButton) nodesButton.onclick = /** 打开真实节点面板。 */ function openNodes() { void c02LoadNodes(); };
  var recordsButton = panel.querySelector('#c02-live-records');
  if (recordsButton) recordsButton.onclick = /** 打开真实记录面板。 */ function openRecords() { void c02LoadRecords(); };
  var button = panel.querySelector('#c02-live-refresh');
  if (button) button.onclick = /** 重新拉取看板数字。 */ function refreshClick() { c02LoadStats(); };
}

/** 读取当前项目看板并刷新小卡；失败不弹错，保留旧数字。 */
async function c02LoadStats() {
  var bridge = window.myprojecttool;
  var ids = window.__c02Data && window.__c02Data.ids;
  if (!bridge || !ids || ids.length === 0) return;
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
  var params = { projectId: projectId, limit: 50 };
  if (mode === 'pending') params.pendingOnly = true;
  if (mode === 'today') params.since = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  return params;
}

/** 过滤模式的中文名；未知模式按全部处理。 */
function c02ModeLabel(mode) {
  var labels = { all: '全部', pending: '只看待核对', today: '今天' };
  return labels[mode] || '全部';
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
  if (result.live) void c02LoadStats();
  if (!result.live) c02MockBanner();
}

void c02Bootstrap();
