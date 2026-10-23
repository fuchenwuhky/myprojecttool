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
    + 'border-radius:6px;background:#f9fafb;cursor:pointer">真实提交</button>';
  document.body.appendChild(panel);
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

/** 生成记录过滤按钮组；当前模式高亮。 */
function c02FilterButtons(mode) {
  return '<div style="display:flex;gap:6px;margin-bottom:6px">'
    + ['all', 'pending', 'today'].map(/** 生成一个过滤按钮。 */ function button(key) {
      var bg = key === mode ? '#e0e7ff' : '#f9fafb';
      return '<button data-c02-records-filter="' + key + '" style="border:1px solid #e5e7eb;border-radius:6px;'
        + 'background:' + bg + ';cursor:pointer">' + c02ModeLabel(key) + '</button>';
    }).join('') + '</div>';
}

/** 生成记录行；空列表给出空态。 */
function c02RecordRows(items) {
  var rows = items.map(/** 渲染一行记录。 */ function row(item) {
    var time = item.occurredAt ? new Date(item.occurredAt).toLocaleString() : '未提供';
    var mark = item.pendingReview ? ' · 待核对' : '';
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6">'
      + '<span style="color:#6b7280">' + time + '</span> · ' + item.kind + mark
      + '<div style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (item.summary || '') + '</div></div>';
  }).join('');
  return rows || '<div style="padding:8px 0;color:#6b7280">还没有记录</div>';
}

/** 绑定过滤按钮点击；切换后重新查询。 */
function c02WireRecordFilters(panel) {
  var buttons = panel.querySelectorAll('[data-c02-records-filter]');
  for (var i = 0; i < buttons.length; i += 1) {
    buttons[i].onclick = /** 切换过滤条件。 */ function switchFilter(event) {
      void c02LoadRecords(event.currentTarget.getAttribute('data-c02-records-filter'));
    };
  }
}

/** 渲染记录面板。 */
function c02RenderRecords(items, mode) {
  var existed = document.getElementById('c02-live-records-panel');
  if (existed) existed.remove();
  var panel = document.createElement('div');
  panel.id = 'c02-live-records-panel';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;width:520px;max-height:60vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实记录 · ' + c02ModeLabel(mode) + ' · ' + items.length + ' 条</strong>'
    + '<button id="c02-records-close" style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">关闭</button></div>'
    + c02FilterButtons(mode) + c02RecordRows(items);
  document.body.appendChild(panel);
  var close = panel.querySelector('#c02-records-close');
  if (close) close.onclick = /** 关闭面板。 */ function closePanel() { panel.remove(); };
  c02WireRecordFilters(panel);
}

/** 读取真实记录并渲染。 */
async function c02LoadRecords(mode) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  try {
    var result = await bridge.listObservations(c02RecordParams(projectId, mode));
    c02RenderRecords(c02ItemsOf(result), mode || 'all');
  } catch { /* 记录读取失败不打扰用户 */ }
}


/** 渲染节点面板；无节点时给出空态说明。 */
function c02RenderNodes(nodes, issues) {
  var existed = document.getElementById('c02-live-nodes-panel');
  if (existed) existed.remove();
  var panel = document.createElement('div');
  panel.id = 'c02-live-nodes-panel';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;width:420px;max-height:50vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  var header = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实节点 · ' + nodes.length + ' 个</strong>'
    + '<button id="c02-nodes-close" style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">关闭</button></div>';
  var rows = nodes.map(/** 渲染一个节点。 */ function row(node) {
    var evidence = node.hasEvidence ? '已有证据' : '缺证据';
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6">'
      + '<strong>' + node.id + '</strong> · ' + node.name + ' · ' + node.status + ' · ' + evidence + '</div>';
  }).join('');
  var issueText = issues.length > 0
    ? '<div style="margin-top:6px;color:#b45309">' + issues.join('；') + '</div>'
    : '';
  var empty = nodes.length === 0
    ? '<div style="padding:8px 0;color:#6b7280">该项目还没有登记节点（.c01/nodes.json 为空或不存在）</div>'
    : '';
  panel.innerHTML = header + rows + empty + issueText;
  document.body.appendChild(panel);
  var close = panel.querySelector('#c02-nodes-close');
  if (close) close.onclick = /** 关闭节点面板。 */ function closePanel() { panel.remove(); };
}

/** 读取真实节点树并渲染。 */
async function c02LoadNodes() {
  var bridge = window.myprojecttool;
  var ids = window.__c02Data && window.__c02Data.ids;
  if (!bridge || !ids || ids.length === 0) return;
  try {
    var result = await bridge.nodeTree({ projectId: ids[0] });
    var data = (result && result.data) || {};
    c02RenderNodes(data.nodes || [], data.issues || []);
  } catch { /* 节点读取失败不打扰用户 */ }
}

/** 统计在职角色 id；结束时间非空视为已离任。 */
function c02ActiveRoleIds(assignments) {
  var ids = {};
  for (var i = 0; i < assignments.length; i += 1) {
    var item = assignments[i];
    if (item.endedAt === null) ids[item.roleId] = true;
  }
  return ids;
}

/** 渲染成员面板；每行给出角色、智能体、模型与在职状态。 */
function c02RenderMembers(roles, assignments) {
  var existed = document.getElementById('c02-live-members-panel');
  if (existed) existed.remove();
  var panel = document.createElement('div');
  panel.id = 'c02-live-members-panel';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;width:460px;max-height:50vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  var active = c02ActiveRoleIds(assignments);
  var header = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实成员 · ' + roles.length + ' 个角色 / ' + assignments.length + ' 条任职</strong>'
    + '<button id="c02-members-close" style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">关闭</button></div>';
  var rows = roles.map(/** 渲染一个角色。 */ function row(role) {
    var state = active[role.id] ? '在职' : '未任职';
    var enabled = role.enabled ? '启用' : '停用';
    var note = role.description ? (' · ' + role.description) : '';
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6"><strong>' + role.name + '</strong> · '
      + enabled + ' · ' + state + note + '</div>';
  }).join('');
  var empty = roles.length === 0 ? '<div style="padding:8px 0;color:#6b7280">该项目还没有登记角色</div>' : '';
  panel.innerHTML = header + rows + empty;
  document.body.appendChild(panel);
  var close = panel.querySelector('#c02-members-close');
  if (close) close.onclick = /** 关闭成员面板。 */ function closePanel() { panel.remove(); };
}


/** 从接口返回里取列表；缺失时返回空数组。 */
function c02ItemsOf(result) {
  return (result && result.data && result.data.items) || [];
}

/** 读取真实角色与任职并渲染。 */
async function c02LoadMembers() {
  var bridge = window.myprojecttool;
  var ids = window.__c02Data && window.__c02Data.ids;
  if (!bridge || !ids || ids.length === 0) return;
  try {
    var roles = c02ItemsOf(await bridge.listRoles({ projectId: ids[0] }));
    var assignments = c02ItemsOf(await bridge.listAssignments({ projectId: ids[0] }));
    c02RenderMembers(roles, assignments);
  } catch { /* 成员读取失败不打扰用户 */ }
}

/** 建一个通用浮层面板；重复打开会替换旧面板。 */
function c02Panel(id, title, body) {
  var old = document.getElementById(id);
  if (old) old.remove();
  var panel = document.createElement('div');
  panel.id = id;
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;width:560px;max-height:55vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>' + title + '</strong>'
    + '<button data-c02-panel-close="' + id + '" style="border:1px solid #e5e7eb;border-radius:6px;'
    + 'background:#f9fafb;cursor:pointer">关闭</button></div>' + body;
  document.body.appendChild(panel);
  var close = panel.querySelector('[data-c02-panel-close]');
  if (close) close.onclick = /** 关闭面板。 */ function closePanel() { panel.remove(); };
  return panel;
}

/** 渲染证据清单；给出数量、前 10 条路径与短哈希。 */
function c02RenderEvidence(data) {
  var items = (data && data.items) || [];
  var lines = items.slice(0, 10).map(/** 渲染一条证据。 */ function row(item) {
    var short = (item.sha256 || '').slice(0, 12);
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6">' + item.path + ' · ' + item.bytes + ' 字节'
      + (short ? (' · ' + short + '…') : ' · 未计算哈希') + '</div>';
  }).join('');
  var title = '真实证据 · ' + items.length + ' 个文件' + (data && data.truncated ? '（已截断）' : '');
  c02Panel('c02-live-evidence-panel', title, lines || '<div style="padding:8px 0;color:#6b7280">该项目还没有证据文件</div>');
}

/** 渲染仓库信息；给出当前分支与最近 10 条提交。 */
function c02RenderGit(data) {
  if (!data || data.isRepo !== true) {
    c02Panel('c02-live-git-panel', '真实提交', '<div style="padding:8px 0;color:#6b7280">该项目根不是 Git 仓库</div>');
    return;
  }
  var commits = data.commits || [];
  var lines = commits.slice(0, 10).map(/** 渲染一条提交。 */ function row(commit) {
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6"><span style="color:#6b7280">'
      + (commit.hash || '').slice(0, 8) + '</span> · ' + commit.subject
      + '<div style="color:#6b7280">' + commit.author + ' · ' + commit.committedAt + '</div></div>';
  }).join('');
  c02Panel('c02-live-git-panel', '真实提交 · ' + data.current + ' · ' + commits.length + ' 条',
    lines || '<div style="padding:8px 0;color:#6b7280">该分支还没有提交</div>');
}

/** 读取证据清单并渲染。 */
async function c02LoadEvidence() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  try {
    c02RenderEvidence(c02ItemsOf(await bridge.listEvidence({ projectId })));
  } catch { /* 证据读取失败不打扰用户 */ }
}

/** 读取仓库信息并渲染。 */
async function c02LoadGit() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  try {
    var result = await bridge.readGit({ projectId });
    c02RenderGit((result && result.data) || null);
  } catch { /* 仓库读取失败不打扰用户 */ }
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
