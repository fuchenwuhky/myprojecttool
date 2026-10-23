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
  var table = '<table style="width:100%;border-collapse:collapse;font-size:12px">'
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
    ? '<table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="text-align:left;color:#6b7280">'
      + '<th>编号</th><th>名称</th><th>状态</th><th>证据</th></tr></thead><tbody>' + rows + '</tbody></table>'
    : '<div style="color:#6b7280">该项目还没有登记节点（.c01/nodes.json 为空或不存在）；上方示意图为草案示例</div>';
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实节点 · ' + nodes.length + ' 个</strong>'
    + '<button data-c02-nodes-page-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>' + table + '</div>';
}

/** 把真实节点区块插到节点页标题下方；页面不在节点页时跳过。 */
async function c02RenderNodesPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var anchor = [...document.querySelectorAll('h2')].find(/** 找节点页锚点。 */ function find(element) {
    return element.textContent.trim().startsWith('工序折线图');
  });
  if (!anchor || !anchor.parentElement) return;
  var existing = document.getElementById('c02-nodes-page');
  if (existing) existing.remove();
  var block = document.createElement('div');
  block.id = 'c02-nodes-page';
  try {
    var data = (await bridge.nodeTree({ projectId: projectId })).data || {};
    block.innerHTML = c02NodesPageHtml(data.nodes || []);
  } catch { /* 节点读取失败保留原页面 */ }
  anchor.parentElement.insertBefore(block, anchor);
  var refresh = block.querySelector('[data-c02-nodes-page-refresh]');
  if (refresh) refresh.onclick = /** 重新拉取节点。 */ function refreshClick() { void c02RenderNodesPage(); };
}


/** 当前页标题是否匹配；用于按 DOM 判断停在哪个页面。 */
function c02PageTitleIs(title) {
  return [...document.querySelectorAll('h1')].some(/** 逐标题比较。 */ function compare(element) {
    return element.textContent.trim() === title;
  });
}

/** 轮询当前页面并补齐真实数据区块；页面不在目标页时什么都不做。 */
function c02WatchDom() {
  setInterval(/** 每 800ms 检查一次页面。 */ function tick() {
    if (c02PageTitleIs('原始事实记录') && !document.getElementById('c02-records-page-done')) {
      var card = document.querySelector('.empty-state-card');
      if (card) { card.id = 'c02-records-page-done'; void c02RenderRecordsPage(); }
    }
    var onNodes = [...document.querySelectorAll('h2')].some(/** 判断是否在节点页。 */ function has(element) {
      return element.textContent.trim().startsWith('工序折线图');
    });
    if (onNodes && !document.getElementById('c02-nodes-page')) void c02RenderNodesPage();
    var onTeam = [...document.querySelectorAll('h2')].some(/** 判断是否在成员页。 */ function has(element) {
      return element.textContent.trim().startsWith('当前在岗人员');
    });
    if (onTeam && !document.getElementById('c02-team-page')) void c02RenderTeamPage();
  }, 800);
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
    ? '<table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="text-align:left;color:#6b7280">'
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
