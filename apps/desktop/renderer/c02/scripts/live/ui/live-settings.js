/**
 * C02 设置页：用真实服务状态、数据目录与采集概况替换草案示例。
 */

/** 设置页真实信息：服务状态、数据目录、项目与采集概况。 */
function c02SettingsPageHtml(status, summary, sources) {
  var rows = [
    ['服务状态', status && status.ready ? '就绪' : '未就绪'],
    ['数据目录', status && status.dataDirectory ? status.dataDirectory : '未知'],
    ['版本', status && status.appVersion ? status.appVersion : '未知'],
    ['项目记录数', summary ? summary.records : 0],
    ['待核对', summary ? summary.pending : 0],
    ['采集来源', sources ? sources.length : 0]
  ].map(/** 渲染一行。 */ function row(item) {
    return '<tr><td style="color:#6b7280">' + item[0] + '</td><td>' + String(item[1]) + '</td></tr>';
  }).join('');
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实环境</strong>'
    + '<button data-c02-settings-refresh style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;'
    + 'cursor:pointer">刷新</button></div>'
    + '<table class="data-table"><tbody>' + rows + '</tbody></table>'
    + '<div style="margin-top:6px;color:#92400e">说明：草案设置页的示例开关未接入，真实环境信息以本表为准</div></div>';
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
    var summary = (await bridge.workbenchSummary({ projectId: projectId })).data;
    var sources = (await bridge.readSources({ projectId: projectId })).data.sources || [];
    var block = c02InsertBlock('c02-settings-page', anchor, c02SettingsPageHtml(status, summary, sources));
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
