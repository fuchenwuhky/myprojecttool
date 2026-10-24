/**
 * C02 设置页：用真实服务状态、项目总览、采集来源与采集根替换草案示例。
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

/** 采集来源表：名称、入口类型、启用状态、允许根。 */
function c02SourcesHtml(sources) {
  if (!sources || sources.length === 0) return '<div style="color:#6b7280">该项目还没有采集来源</div>';
  var rows = sources.map(/** 渲染一行。 */ function row(source) {
    return '<tr><td>' + source.toolName + '</td><td>' + source.entryKind + '</td>'
      + '<td>' + (source.enabled ? '已启用' : '未启用') + '</td>'
      + '<td style="color:#6b7280">' + (source.allowedRoot || '未限定') + '</td></tr>';
  }).join('');
  return '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
    + '<th>来源</th><th>类型</th><th>状态</th><th>允许根</th></tr></thead><tbody>' + rows + '</tbody></table>';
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

/** 设置页区块：环境 + 来源 + 采集根。 */
function c02SettingsPageHtml(status, overview, sources, roots) {
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实环境</strong>'
    + '<button data-c02-settings-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>' + c02EnvRowsHtml(status, overview)
    + '<div style="margin-top:10px"><strong>采集来源</strong></div>' + c02SourcesHtml(sources)
    + '<div style="margin-top:10px"><strong>采集根目录</strong></div>' + c02RootsHtml(roots)
    + '<div style="margin-top:6px;color:#92400e">说明：本表只展示本地服务当前提供的信息；未接入的开关不在此处改写服务配置</div></div>';
}

/** 把真实环境信息插到设置页顶部；不在设置页时跳过。 */
async function c02RenderSettingsPage() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  var viewport = document.querySelector('.app-content-viewport');
  if (!bridge || projectId === null || !viewport) return;
  var anchor = viewport.firstElementChild || viewport;
  try {
    var status = (await bridge.getStatus()).data;
    var overview = (await bridge.projectOverview({ projectId: projectId })).data;
    var sources = (await bridge.readSources({ projectId: projectId })).data.sources || [];
    var roots = (await bridge.listAgentRoots()).data.roots || [];
    var block = c02InsertBlock('c02-settings-page', anchor, c02SettingsPageHtml(status, overview, sources, roots));
    var refresh = block && block.querySelector('[data-c02-settings-refresh]');
    if (refresh) refresh.onclick = /** 重新读取环境信息。 */ function refreshClick() { void c02RenderSettingsPage(); };
  } catch { /* 读取失败保留原页面 */ }
}

/** 设置页识别：路由为 settings 或内容区出现“系统设置”标题时注入。 */
function c02EnsureSettings() {
  var viewport = document.querySelector('.app-content-viewport');
  var page = typeof AppState !== 'undefined' ? AppState.currentPage : '';
  var onSettings = page === 'settings' || (viewport !== null && viewport.innerText.indexOf('系统设置') >= 0);
  if (onSettings && !document.getElementById('c02-settings-page')) void c02RenderSettingsPage();
}
