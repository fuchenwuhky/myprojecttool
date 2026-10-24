/**
 * C02 设置页：用真实服务状态、项目总览、采集来源与采集根替换草案示例。
 * 连接、新鲜度、心跳与扫描进度分行显示；未验证的能力如实写“未验证”。
 */

/** 取状态字段；缺失时用兜底文案。 */
function c02StatusValue(status, key, fallback) {
  if (!status) return fallback;
  var value = status[key];
  return value ? value : fallback;
}

/** 拼 “a / b” 两个总览数字；无总览时返回 0 / 0。 */
function c02OverviewPair(overview, first, second) {
  if (!overview) return '0 / 0';
  return String(overview[first]) + ' / ' + String(overview[second]);
}

/** 时间文案：截到秒并换成空格分隔；缺失写未知，不按当前时间补位。 */
function c02SeenText(value) {
  return value ? String(value).slice(0, 19).replace('T', ' ') : '未知';
}

/** 环境信息表。 */
function c02EnvRowsHtml(status, overview) {
  var rows = [
    ['服务进程', c02StatusValue(status, 'servicePid', '未运行')],
    ['协议版本', c02StatusValue(status, 'protocolVersion', '未知')],
    ['运行环境', c02StatusValue(status, 'nodeVersion', '?') + ' / Electron ' + c02StatusValue(status, 'electronVersion', '?')],
    ['数据库', 'SQLite ' + c02StatusValue(status, 'sqliteVersion', '?') + ' / 模式 v' + c02StatusValue(status, 'schemaVersion', '?')],
    ['探针记录', c02StatusValue(status, 'savedProbeCount', 0)],
    ['项目记录数', c02StatusValue(overview, 'records', 0)],
    ['待核对', c02StatusValue(overview, 'pending', 0)],
    ['任务 / 阶段', c02OverviewPair(overview, 'tasks', 'stages')],
    ['角色 / 任职', c02OverviewPair(overview, 'roles', 'assignments')],
    ['来源（启用/总数）', c02OverviewPair(overview, 'sourcesEnabled', 'sources')]
  ].map(/** 渲染一行。 */ function row(item) {
    return '<tr><td style="color:#6b7280">' + item[0] + '</td><td>' + String(item[1]) + '</td></tr>';
  }).join('');
  return '<table class="data-table"><tbody>' + rows + '</tbody></table>';
}

/** 最近一次扫描的计数文案；没有批次时如实写暂无。 */
function c02BatchText(batch) {
  if (!batch) return '暂无扫描批次';
  return batch.agent + ' · ' + batch.status + ' · 发现 ' + batch.discovered + ' / 支持 ' + batch.supported
    + ' · 成功 ' + batch.succeeded + ' · 重复 ' + batch.duplicates + ' · 更新 ' + batch.updated
    + ' · 拒绝 ' + batch.rejected + ' · 失败 ' + batch.failed + ' · 缺失 ' + batch.missing
    + ' · 开始 ' + c02SeenText(batch.startedAt)
    + (batch.finishedAt ? ' · 结束 ' + c02SeenText(batch.finishedAt) : ' · 未结束');
}

/** 连接、新鲜度、心跳与扫描进度分行；发现周期单独说明，不当实时延迟。 */
function c02CollectionRowsHtml(status, sources, scan) {
  var fresh = (sources || []).map(/** 逐来源列最近成功时间。 */ function line(source) {
    return source.toolName + '：' + (source.lastSuccessAt ? c02SeenText(source.lastSuccessAt) : '未知');
  });
  var rows = [
    ['服务连接', status ? '已连接（本次读取成功）' : '未连接'],
    ['服务心跳', c02SeenText(status && status.receivedAt)],
    ['数据新鲜度（最近成功）', fresh.length > 0 ? fresh.join('；') : '暂无来源'],
    ['最近扫描进度', c02BatchText(scan && scan.batches ? scan.batches[0] : null)],
    ['日志发现周期', '最长每 120 秒检查一次；这不是实时延迟']
  ].map(/** 渲染一行。 */ function row(item) {
    return '<tr><td style="color:#6b7280;white-space:nowrap">' + item[0] + '</td><td>' + String(item[1]) + '</td></tr>';
  }).join('');
  return '<table class="data-table"><tbody>' + rows + '</tbody></table>';
}

/** 采集来源表：版本、格式、许可状态、连接状态、最近成功与允许根。 */
function c02SourcesHtml(sources) {
  if (!sources || sources.length === 0) return '<div style="color:#6b7280">该项目还没有采集来源</div>';
  var rows = sources.map(/** 渲染一行。 */ function row(source) {
    var license = source.licenseStatus === 'declared' ? '已声明' : '未知';
    return '<tr><td>' + source.toolName + '</td><td>' + (source.toolVersion || '未知') + '</td>'
      + '<td>' + source.format + '</td><td>' + license + '</td>'
      + '<td>' + (source.enabled ? '已启用' : '未启用') + ' / ' + source.connectionState + '</td>'
      + '<td>' + c02SeenText(source.lastSuccessAt) + '</td>'
      + '<td style="color:#6b7280">' + (source.allowedRoot || '未限定') + '</td></tr>';
  }).join('');
  return '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
    + '<th>来源</th><th>版本</th><th>格式</th><th>许可</th><th>状态/连接</th><th>最近成功</th><th>允许根</th>'
    + '</tr></thead><tbody>' + rows + '</tbody></table>';
}

/** 能力状态文案；未取证的项一律写未验证或未知，不写成已支持。 */
function c02CapabilityText(state) {
  var labels = { verified: '已验证', unverified: '未验证', unknown: '未知', unsupported: '不支持' };
  return labels[state] || '未知';
}

/** 能力登记表：事件身份、阶段识别、补采与字段摘要逐项显示。 */
function c02CapabilitiesHtml(sources) {
  if (!sources || sources.length === 0) return '';
  var rows = sources.map(/** 渲染一行能力。 */ function row(source) {
    var cap = source.capabilities || {};
    return '<tr><td>' + source.toolName + '</td><td>' + c02CapabilityText(cap.eventIdentity) + '</td><td>'
      + c02CapabilityText(cap.stageRecognition) + '</td><td>' + c02CapabilityText(cap.backfill) + '</td><td>'
      + c02CapabilityText(cap.fieldSummary) + '</td></tr>';
  }).join('');
  return '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
    + '<th>来源</th><th>事件身份</th><th>阶段识别</th><th>补采</th><th>字段摘要</th></tr></thead><tbody>'
    + rows + '</tbody></table>';
}

/** 采集根表：智能体、目录、最近扫描。 */
function c02RootsHtml(roots) {
  if (!roots || roots.length === 0) return '<div style="color:#6b7280">还没有登记采集根目录</div>';
  var rows = roots.map(/** 渲染一行。 */ function row(root) {
    return '<tr><td>' + (root.agent || '') + '</td><td style="color:#6b7280">' + (root.rootDir || '')
      + '</td><td>' + (root.updatedAt ? root.updatedAt.slice(0, 16) : '') + '</td></tr>';
  }).join('');
  return '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
    + '<th>智能体</th><th>目录</th><th>登记时间</th></tr></thead><tbody>' + rows + '</tbody></table>';
}

/** 设置页区块：环境 + 采集状态 + 来源 + 能力 + 采集根。 */
function c02SettingsPageHtml(data) {
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实环境</strong>'
    + '<button data-c02-settings-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>' + c02SettingsBody(data)
    + '<div style="margin-top:6px;color:#92400e">说明：本表只展示本地服务当前提供的信息；未接入的开关不在此处改写服务配置，'
    + '未验证的能力不表示已支持</div></div>';
}

/** 设置页主体：环境、采集、来源、能力与采集根各段拼接。 */
function c02SettingsBody(data) {
  return c02EnvRowsHtml(data.status, data.overview)
    + '<div style="margin-top:10px"><strong>采集状态</strong></div>'
    + c02CollectionRowsHtml(data.status, data.sources, data.scan)
    + '<div style="margin-top:10px"><strong>采集来源</strong></div>' + c02SourcesHtml(data.sources)
    + '<div style="margin-top:10px"><strong>能力登记</strong></div>' + c02CapabilitiesHtml(data.sources)
    + '<div style="margin-top:10px"><strong>采集根目录</strong></div>' + c02RootsHtml(data.roots);
}

/** 读取扫描账本；服务未实现时按空处理，不伪造批次。 */
async function c02ReadScan(bridge, projectId) {
  try {
    var result = await bridge.scanList({ projectId: projectId, limit: 5 });
    return (result && result.data) || null;
  } catch {
    return null;
  }
}

/** 读取设置页所需数据；单个读取失败由外层统一保留原页面。 */
async function c02SettingsData(bridge, projectId) {
  var status = (await bridge.getStatus()).data;
  var overview = (await bridge.projectOverview({ projectId: projectId })).data;
  var sourceData = (await bridge.readSources({ projectId: projectId })).data;
  var rootData = (await bridge.listAgentRoots()).data;
  var scan = await c02ReadScan(bridge, projectId);
  return { status: status, overview: overview, sources: sourceData.sources || [], roots: rootData.roots || [],
    scan: scan };
}

/** 插入设置区块并绑定刷新。 */
function c02InsertSettings(anchor, data) {
  var block = c02InsertBlock('c02-settings-page', anchor, c02SettingsPageHtml(data));
  var refresh = block && block.querySelector('[data-c02-settings-refresh]');
  if (refresh) refresh.onclick = /** 重新读取环境信息。 */ function refreshClick() { void c02RenderSettingsPage(); };
}

/** 把真实环境信息插到设置页顶部；不在设置页时跳过。 */
async function c02RenderSettingsPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  var viewport = document.querySelector('.app-content-viewport');
  if (!bridge || projectId === null || !viewport) return;
  var anchor = viewport.firstElementChild || viewport;
  var generation = c02Generation();
  try {
    var data = await c02SettingsData(bridge, projectId);
    if (c02Stale(generation)) return;
    c02InsertSettings(anchor, data);
  } catch { /* 读取失败保留原页面 */ }
}

/** 设置页识别：路由为 settings 或内容区出现“系统设置”标题时注入。 */
function c02EnsureSettings() {
  var viewport = document.querySelector('.app-content-viewport');
  var page = typeof AppState !== 'undefined' ? AppState.currentPage : '';
  var onSettings = page === 'settings' || (viewport !== null && viewport.innerText.indexOf('系统设置') >= 0);
  if (onSettings && !document.getElementById('c02-settings-page')) void c02RenderSettingsPage();
}
