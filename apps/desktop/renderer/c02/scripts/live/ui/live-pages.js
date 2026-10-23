/**
 * C02 页面级真实数据：记录页表格与节点页区块（在草案页面内就地替换/插入）。
 */

/** 生成页内记录表格；真实记录为空时给出空态。 */
function c02RecordsPageHtml(items) {
  var rows = items.map(/** 渲染一行。 */ function row(item) {
    var time = item.occurredAt ? new Date(item.occurredAt).toLocaleString() : '未提供';
    var mark = item.pendingReview ? '待核对' : '已归属';
    return '<tr><td>' + time + '</td><td>' + item.kind + '</td><td>' + (item.summary || '') + '</td><td>' + mark + '</td></tr>';
  }).join('');
  var table = '<table class="data-table">'
    + '<thead><tr style="text-align:left;color:#6b7280"><th>发生时间</th><th>类型</th><th>摘要</th><th>状态</th></tr></thead>'
    + '<tbody>' + rows + '</tbody></table>';
  return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">'
    + '<strong>真实记录 · 最近 ' + items.length + ' 条</strong>'
    + '<button data-c02-page-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">刷新</button></div>'
    + (items.length > 0 ? table : '<div style="color:#6b7280">还没有记录</div>');
}

/** 把真实记录写进草案记录页的空态卡片；页面不在记录页时跳过。 */
async function c02RenderRecordsPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var card = document.querySelector('.empty-state-card');
  if (!card) return;
  try {
    var items = c02ItemsOf(await bridge.listObservations({ projectId: projectId, limit: 50 }));
    card.innerHTML = c02RecordsPageHtml(items);
    var refresh = card.querySelector('[data-c02-page-refresh]');
    if (refresh) refresh.onclick = /** 重新拉取记录。 */ function refreshClick() { void c02RenderRecordsPage(); };
  } catch { /* 记录读取失败保留原空态 */ }
}

/** 监听页签切换：进入记录页后把空态替换为真实记录。 */
function c02WatchRoute() {
  var last = '';
  setInterval(/** 轮询页签变化。 */ function tick() {
    if (location.hash === last) return;
    last = location.hash;
    if (last === '#raw-records') setTimeout(/** 等草案渲染完成。 */ function later() { void c02RenderRecordsPage(); }, 300);
  }, 500);
}


/** 包住草案的 navigateTo：进入记录页后替换空态为真实记录。 */
function c02HookNavigate() {
  if (typeof window.navigateTo !== 'function' || window.navigateTo.__c02Wrapped) return;
  var original = window.navigateTo;
  var wrapped = /** 先走原导航，再按页补充真实数据。 */ function navigate(page) {
    original(page);
    if (page === 'nodetree') setTimeout(/** 等渲染完成。 */ function later() { void c02RenderNodesPage(); }, 300);
    if (page === 'raw-records') setTimeout(/** 等渲染完成。 */ function later() { void c02RenderRecordsPage(); }, 300);
  };
  wrapped.__c02Wrapped = true;
  window.navigateTo = wrapped;
}


/** 生成节点页内真实区块；无节点时说明草案示例与真实空态。 */
function c02NodesPageHtml(nodes) {
  var rows = nodes.map(/** 渲染一行节点。 */ function row(node) {
    var evidence = node.hasEvidence ? '已有证据' : '缺证据';
    return '<tr><td>' + node.id + '</td><td>' + node.name + '</td><td>' + node.status + '</td><td>' + evidence + '</td></tr>';
  }).join('');
  var table = nodes.length > 0
    ? '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
      + '<th>编号</th><th>名称</th><th>状态</th><th>证据</th></tr></thead><tbody>' + rows + '</tbody></table>'
    : '<div style="color:#6b7280">该项目还没有登记节点（.c01/nodes.json 为空或不存在），可点上方按钮从计划生成</div>';
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实节点 · ' + nodes.length + ' 个</strong>'
    + '<button data-c02-nodes-page-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button>'
    + '<button data-c02-nodes-seed style="margin-left:6px;border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">从计划生成节点</button></div>' + table + '</div>';
}

/** 节点页锚点：节点树布局容器优先，其次折线图空态标题；都没有返回 null。 */
function c02NodeAnchor() {
  var layout = document.querySelector('.nodetree-layout');
  if (layout) return layout;
  return [...document.querySelectorAll('h2')].find(/** 找折线图标题。 */ function find(element) {
    return element.textContent.trim().startsWith('工序折线图');
  }) || null;
}

/** 绑定节点区块里的刷新与生成按钮。 */
function c02WireNodeBlock(block) {
  if (!block) return;
  var refresh = block.querySelector('[data-c02-nodes-page-refresh]');
  if (refresh) refresh.onclick = /** 重新拉取节点。 */ function refreshClick() { void c02RenderNodesPage(); };
  var seed = block.querySelector('[data-c02-nodes-seed]');
  if (seed) seed.onclick = /** 从计划生成节点。 */ function seedClick() { void c02SeedAndSync(); };
}

/** 把真实节点区块插到节点页；页面不在节点页时跳过。 */
async function c02RenderNodesPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  var anchor = c02NodeAnchor();
  if (!bridge || projectId === null || anchor === null) return;
  var html = '<div style="color:#6b7280">节点读取失败</div>';
  try {
    var data = (await bridge.nodeTree({ projectId: projectId })).data || {};
    html = c02NodesPageHtml(data.nodes || []);
  } catch { /* 节点读取失败保留提示 */ }
  c02WireNodeBlock(c02InsertBlock('c02-nodes-page', anchor, html));
}


/** 当前页标题是否匹配；用于按 DOM 判断停在哪个页面。 */
function c02PageTitleIs(title) {
  return [...document.querySelectorAll('h1')].some(/** 逐标题比较。 */ function compare(element) {
    return element.textContent.trim() === title;
  });
}

/** 当前是否有指定标题的二级标题。 */
function c02HasH2(prefix) {
  return [...document.querySelectorAll('h2')].some(/** 逐标题比较。 */ function compare(element) {
    return element.textContent.trim().startsWith(prefix);
  });
}

/** 记录页：空态卡片存在且未处理时替换为真实表格。 */
function c02EnsureRecords() {
  if (!c02PageTitleIs('原始事实记录')) return;
  var card = document.querySelector('.empty-state-card');
  if (!card || card.id === 'c02-records-page-done') return;
  card.id = 'c02-records-page-done';
  void c02RenderRecordsPage();
}

/** 节点页：出现折线图区块时补真实节点。 */
function c02EnsureNodes() {
  var onNodes = document.querySelector('.nodetree-layout') !== null || c02HasH2('工序折线图');
  if (onNodes && !document.getElementById('c02-nodes-page')) void c02RenderNodesPage();
}

/** 成员页：出现在岗人员标题时补真实成员。 */
function c02EnsureTeam() {
  if (typeof c02RenderTeamPage !== 'function') return;
  if (c02HasH2('当前在岗人员') && !document.getElementById('c02-team-page')) void c02RenderTeamPage();
}

/** 证据页与 Git 页：按标题补齐各自区块。 */
function c02EnsureArtifactsGit() {
  if (c02HasH2('成品与证据') && !document.getElementById('c02-artifacts-page')) void c02RenderArtifactsPage();
  if (c02HasH2('暂无 Git 提交记录') && !document.getElementById('c02-git-page')) void c02RenderGitPage();
}

/** 项目选择页：出现标题时补真实项目列表。 */
function c02EnsureProjectSelect() {
  if (c02PageTitleIs('项目选择') && !document.getElementById('c02-project-select')) void c02RenderProjectSelect();
}

/** 计划页：出现空态标题时补真实计划。 */
function c02EnsurePlan() {
  if (c02HasH2('尚未产生计划书') && !document.getElementById('c02-plan-page')) void c02RenderPlanPage();
}

/** 工作台：出现空态标题时补真实汇总。 */
function c02EnsureWorkbench() {
  var viewport = document.querySelector('.app-content-viewport');
  var onWorkbench = viewport !== null && viewport.innerText.indexOf('工作台看板') >= 0;
  if (onWorkbench && !document.getElementById('c02-workbench-page')) void c02RenderWorkbenchPage();
}

/** 轮询当前页面并补齐真实数据区块。 */
function c02WatchDom() {
  setInterval(/** 每 800ms 检查一次页面。 */ function tick() {
    c02EnsureRecords();
    c02EnsureNodes();
    c02EnsureTeam();
    c02EnsureArtifactsGit();
    c02EnsureWorkbench();
  c02EnsureSettings();
    c02EnsurePlan();
    c02EnsureProjectSelect();
  }, 2000);
}


/** 生成证据页真实区块；无证据时给出空态。 */
function c02ArtifactsPageHtml(data) {
  var items = (data && data.items) || [];
  var rows = items.map(/** 渲染一行证据。 */ function row(item) {
    var short = (item.sha256 || '').slice(0, 12);
    return '<tr><td>' + item.path + '</td><td>' + item.bytes + '</td><td>' + (short || '未计算') + '</td></tr>';
  }).join('');
  var table = items.length > 0
    ? '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
      + '<th>路径</th><th>字节</th><th>SHA-256</th></tr></thead><tbody>' + rows + '</tbody></table>'
    : '<div style="color:#6b7280">该项目还没有证据文件（evidence/ 为空或不存在）</div>';
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实证据 · ' + items.length + ' 个文件' + (data && data.truncated ? '（已截断）' : '') + '</strong>'
    + '<button data-c02-artifacts-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>' + table + '</div>';
}

/** 生成 Git 页真实区块；非仓库或空提交给空态。 */
function c02GitPageHtml(data) {
  if (!data || data.isRepo !== true) {
    return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
      + '<strong>真实提交</strong><div style="color:#6b7280">该项目根不是 Git 仓库</div></div>';
  }
  var commits = (data.commits || []).slice(0, 10).map(/** 渲染一条提交。 */ function row(commit) {
    return '<tr><td>' + (commit.hash || '').slice(0, 8) + '</td><td>' + commit.subject + '</td><td>' + commit.author
      + '</td><td>' + commit.committedAt + '</td></tr>';
  }).join('');
  var table = commits.length > 0
    ? '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
      + '<th>提交</th><th>标题</th><th>作者</th><th>时间</th></tr></thead><tbody>' + commits + '</tbody></table>'
    : '<div style="color:#6b7280">该分支还没有提交</div>';
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实提交 · ' + data.current + '</strong>'
    + '<select data-c02-git-branch style="margin-left:8px;border:1px solid #e5e7eb;border-radius:6px;padding:2px 4px">'
    + (data.branches || []).map(/** 分支选项。 */ function option(name) {
      return '<option value="' + name + '"' + (name === data.current ? ' selected' : '') + '>' + name + '</option>';
    }).join('') + '</select>'
    + '<button data-c02-git-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>' + table + '</div>';
}


/** 把区块插到指定锚点之前；锚点不存在则跳过。 */
function c02InsertBlock(id, anchor, html) {
  var existing = document.getElementById(id);
  if (existing) existing.remove();
  if (!anchor || !anchor.parentElement) return null;
  var block = document.createElement('div');
  block.id = id;
  block.innerHTML = html;
  anchor.parentElement.insertBefore(block, anchor);
  c02HideDraftEmpty(block);
  return block;
}

/** 读取证据并插入证据页。 */
async function c02RenderArtifactsPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var anchor = [...document.querySelectorAll('h2')].find(/** 找证据页锚点。 */ function find(element) {
    return element.textContent.trim().startsWith('成品与证据');
  });
  if (!anchor) return;
  try {
    var evidence = (await bridge.listEvidence({ projectId: projectId })).data;
    var items = (evidence && evidence.items) || [];
    var html = items.length > 0 ? c02ArtifactsPageHtml(evidence)
      : c02DocListHtml('仓库交付产物', c02ItemsOf(await bridge.listDeliveryFiles({ projectId: projectId })));
    var block = c02InsertBlock('c02-artifacts-page', anchor, html);
    var refresh = block && block.querySelector('[data-c02-artifacts-refresh]');
    if (refresh) refresh.onclick = /** 重新拉取证据。 */ function refreshClick() { void c02RenderArtifactsPage(); };
  } catch { /* 证据读取失败保留原页面 */ }
}

/** 读取仓库并插入 Git 页。 */
async function c02RenderGitPage(branchName) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var anchor = [...document.querySelectorAll('h2')].find(/** 找 Git 页锚点。 */ function find(element) {
    return element.textContent.trim().startsWith('暂无 Git 提交记录');
  });
  if (!anchor) return;
  try {
    var target = branchName ? { projectId: projectId, branch: branchName } : { projectId: projectId };
  var block = c02InsertBlock('c02-git-page', anchor, c02GitPageHtml((await bridge.readGit(target)).data));
    var refresh = block && block.querySelector('[data-c02-git-refresh]');
    if (refresh) refresh.onclick = /** 重新拉取仓库。 */ function refreshClick() { void c02RenderGitPage(); };
  } catch { /* 仓库读取失败保留原页面 */ }
}


/** 生成工作台真实汇总区块。 */
function c02WorkbenchPageHtml(summary) {
  var rows = [
    ['记录总数', summary.records],
    ['待核对', summary.pending],
    ['启用来源', summary.sourcesEnabled],
    ['今日记录', summary.todayRecords],
    ['最近一条', summary.lastRecordAt || '暂无']
  ].map(/** 渲染一行。 */ function row(item) {
    return '<tr><td>' + item[0] + '</td><td>' + String(item[1]) + '</td></tr>';
  }).join('');
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实汇总</strong>'
    + '<button data-c02-workbench-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>'
    + '<table class="data-table"><tbody>' + rows + '</tbody></table>'
    + '<div style="margin-top:6px;color:#92400e">说明：下方角色色看板与时间分区仍为草案示例，真实数字以本表为准</div></div>';
}

/** 工作台锚点：优先标题行，其次页面内容区首位。 */
function c02WorkbenchAnchor() {
  var strip = document.querySelector('.workbench-header-strip') || document.querySelector('.workbench-bottom-grid');
  if (strip) return strip;
  var viewport = document.querySelector('.app-content-viewport');
  if (!viewport) return null;
  return viewport.firstElementChild || viewport;
}

/** 把真实汇总插到工作台空态标题之前；页面不在工作台时跳过。 */
async function c02RenderWorkbenchPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var anchor = c02WorkbenchAnchor();
  if (anchor === null) return;
  try {
    var data = (await bridge.workbenchSummary({ projectId: projectId })).data;
    var block = c02InsertBlock('c02-workbench-page', anchor, c02WorkbenchPageHtml(data));
    var refresh = block && block.querySelector('[data-c02-workbench-refresh]');
    if (refresh) refresh.onclick = /** 重新拉取汇总。 */ function refreshClick() { void c02RenderWorkbenchPage(); };
  } catch { /* 汇总读取失败保留原页面 */ }
}


/** 生成成员页真实区块：角色、启用状态与在职情况。 */
function c02TeamPageHtml(roles, active) {
  var rows = roles.map(/** 渲染一行角色。 */ function row(role) {
    var state = active[role.id] ? '在职' : '未任职';
    var enabled = role.enabled ? '启用' : '停用';
    return '<tr><td>' + role.name + '</td><td>' + enabled + '</td><td>' + state + '</td><td>'
      + (role.description || '') + '</td></tr>';
  }).join('');
  var table = roles.length > 0
    ? '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
      + '<th>角色</th><th>启用</th><th>任职</th><th>说明</th></tr></thead><tbody>' + rows + '</tbody></table>'
    : '<div style="color:#6b7280">该项目还没有登记角色</div>';
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实成员 · ' + roles.length + ' 个角色</strong>'
    + '<button data-c02-team-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>' + table + '</div>';
}

/** 把真实成员区块插到成员页“当前在岗人员”之前；页面不在成员页时跳过。 */
async function c02RenderTeamPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var anchor = [...document.querySelectorAll('h2')].find(/** 找成员页锚点。 */ function find(element) {
    return element.textContent.trim().startsWith('当前在岗人员');
  });
  if (!anchor || !anchor.parentElement) return;
  var existing = document.getElementById('c02-team-page');
  if (existing) existing.remove();
  var block = document.createElement('div');
  block.id = 'c02-team-page';
  try {
    var roles = c02ItemsOf(await bridge.listRoles({ projectId: projectId }));
    var assignments = c02ItemsOf(await bridge.listAssignments({ projectId: projectId }));
    block.innerHTML = c02TeamPageHtml(roles, c02ActiveRoleIds(assignments));
  } catch { /* 成员读取失败保留原页面 */ }
  anchor.parentElement.insertBefore(block, anchor);
  var refresh = block.querySelector('[data-c02-team-refresh]');
  if (refresh) refresh.onclick = /** 重新拉取成员。 */ function refreshClick() { void c02RenderTeamPage(); };
}


/** 生成计划页真实区块：版本、阶段与 Markdown 正文。 */
function c02PlanPageHtml(plan) {
  if (!plan || !plan.id) {
    return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
      + '<strong>真实计划</strong><div style="color:#6b7280">该项目还没有计划版本</div></div>';
  }
  var stages = (plan.stages || []).map(/** 渲染一个阶段。 */ function row(stage) {
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6">' + stage.name + '</div>';
  }).join('');
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实计划 · ' + (plan.versionLabel || plan.id) + ' · ' + (plan.stages || []).length + ' 个阶段</strong>'
    + '<button data-c02-plan-page-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>' + stages
    + '<div style="margin-top:8px">' + c02Markdown(plan.content || '') + '</div></div>';
}

/** 读取当前任务计划并插入计划页；无任务时显示空态。 */
async function c02RenderPlanPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var anchor = [...document.querySelectorAll('h2')].find(/** 找计划页锚点。 */ function find(element) {
    return element.textContent.trim().startsWith('尚未产生计划书');
  });
  if (!anchor) return;
  var html;
  try {
    var taskId = await c02FirstTask(bridge, projectId);
    if (taskId === null) {
      var docs = c02ItemsOf(await bridge.listPlanDocs({ projectId: projectId }));
      html = docs.length > 0 ? c02DocListHtml('仓库计划书', docs) : c02PlanPageHtml(null);
    } else {
      html = c02PlanPageHtml((await bridge.readPlan({ taskId: taskId })).data);
    }
  } catch {
    html = c02PlanPageHtml(null);
  }
  var block = c02InsertBlock('c02-plan-page', anchor, html);
  var refresh = block && block.querySelector('[data-c02-plan-page-refresh]');
  if (refresh) refresh.onclick = /** 重新拉取计划。 */ function refreshClick() { void c02RenderPlanPage(); };
}


/** 项目列表 HTML：名称、根目录、是否当前，带切换按钮。 */


/** 把真实节点映射成草案节点形状，供折线图/节点树渲染；字段缺失用中性默认值。 */
function c02DraftNodes(nodes) {
  return nodes.map(/** 逐节点映射。 */ function map(node, index) {
    var period = node.updatedAt ? node.updatedAt.slice(0, 10) : '';
    return {
      id: node.id,
      title: node.name,
      graphPos: c02NodePos(index),
      period: period,
      stageId: node.id,
      stageName: node.name,
      role: 'backend',
      roleName: '后端施工',
      roleColor: 'backend',
      assignee: 'dsh',
      model: 'deepseekv4.1flash',
      appointmentId: '',
      timeline: { planStart: period, planEnd: period, actualStart: period, actualEnd: period, progressPercent: 0 },
      status: index === 0 ? 'in_progress' : 'pending',
      statusLabel: index === 0 ? '进行中' : '未开始',
      timeBucket: index === 0 ? 'current' : 'future',
      isCurrent: index === 0,
      summary: { received: '（未登记）', delivered: '（未登记）', evidenceHash: '' },
      inputs: [],
      outputs: [],
      relatedRecords: [],
      relatedPlanId: ''
    };
  });
}

/** 拉取真实节点并写入草案项目（当前项目 id 与别名各写一份），使节点页能正常渲染。 */
async function c02SyncDraftNodes() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return 0;
  var rows = [MOCK_PROJECTS[projectId], MOCK_PROJECTS['proj-alpha']].filter(/** 去重去空。 */ function pick(row, index, list) {
    return row && list.indexOf(row) === index;
  });
  if (rows.length === 0) return 0;
  try {
    var data = (await bridge.nodeTree({ projectId: projectId })).data || {};
    var real = data.nodes || [];
    var mapped = real.length > 0 ? c02DraftNodes(real) : [];
    var lines = real.length > 0 ? c02NodeLines(mapped) : [];
    rows.forEach(/** 写入每一份草案项目。 */ function write(row) {
      row.nodes = mapped;
      row.graphLines = lines;
      row.nodesSample = false;
    });
    return mapped.length;
  } catch {
    return 0;
  }
}

/** 从计划生成节点后同步到草案并重绘节点页。 */
async function c02SeedAndSync() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  try {
    await bridge.seedNodes({ projectId: projectId });
    var count = await c02SyncDraftNodes();
    navigateTo('workbench');
    navigateTo('nodetree');
    var block = document.getElementById('c02-nodes-page');
    if (block) block.remove();
    void c02RenderNodesPage();
    window.__c02NodeCount = count;
  } catch { /* 生成失败保留原页面 */ }
}


/** 通用文档清单表格：标题、路径、大小、更新时间。 */
function c02DocListHtml(title, items) {
  var rows = items.map(/** 渲染一行。 */ function row(item) {
    return '<tr><td>' + item.path + '</td><td>' + item.bytes + '</td><td style="color:#6b7280">' + item.updatedAt + '</td></tr>';
  }).join('');
  var table = rows.length > 0
    ? '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280"><th>路径</th><th>字节</th><th>更新时间</th></tr></thead><tbody>' + rows + '</tbody></table>'
    : '<div style="color:#6b7280">没有找到文档</div>';
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="margin-bottom:6px"><strong>' + title + ' · ' + items.length + ' 个文件</strong></div>' + table + '</div>';
}
