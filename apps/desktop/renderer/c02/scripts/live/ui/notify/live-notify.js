/**
 * C02 消息中心：列出完成通知、全部已读、点击跳转记录页；首次打开时先扫一次。
 */

/** 打开消息中心面板。 */
async function c02OpenNotifications() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var panel = document.getElementById('c02-notify');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'c02-notify';
    panel.style.cssText = 'position:fixed;right:16px;bottom:60px;z-index:10000;width:420px;max-height:60vh;overflow:auto;'
      + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
      + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
    document.body.appendChild(panel);
  }
  try {
    var synced = await bridge.syncNotifications({ projectId: projectId });
    var created = synced && synced.data ? synced.data.created : 0;
    if (created > 0 && typeof bridge.notifyDesktop === 'function') {
      await bridge.notifyDesktop({ title: 'C02 面板', body: '有 ' + created + ' 条新的完成通知' });
    }
    var items = c02ResultItems(await bridge.listNotifications({ projectId: projectId }));
    panel.innerHTML = c02NotifyHtml(items);
    c02WireNotify(panel, projectId);
  } catch {
    panel.innerHTML = '<div>通知读取失败</div>';
  }
}

/** 通知列表 HTML。 */
function c02NotifyHtml(items) {
  var unread = items.filter(/** 判断是否未读。 */ function unread(item) { return item.readAt === null; }).length;
  var rows = items.map(/** 渲染一条。 */ function row(item) {
    var mark = item.readAt ? '' : ' · 未读';
    return '<div data-c02-notify-item="' + item.id + '" style="padding:6px 0;border-top:1px solid #f3f4f6;cursor:pointer">'
      + '<strong>' + item.title + '</strong><span style="color:#6b7280">' + mark + '</span>'
      + '<div style="color:#6b7280">' + (item.body || '') + '</div></div>';
  }).join('');
  return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>消息中心 · 未读 ' + unread + ' / 共 ' + items.length + '</strong>'
    + '<span><button data-c02-notify-all style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">全部已读</button> '
    + '<button data-c02-notify-close style="border:none;background:transparent;cursor:pointer">×</button></span></div>'
    + (items.length > 0 ? rows : '<div style="color:#6b7280">暂无完成通知</div>');
}

/** 绑定消息中心交互。 */
function c02WireNotify(panel, projectId) {
  var close = panel.querySelector('[data-c02-notify-close]');
  if (close) close.onclick = /** 关闭消息中心。 */ function closeNotify() { panel.remove(); };
  var all = panel.querySelector('[data-c02-notify-all]');
  if (all) all.onclick = /** 全部标记已读。 */ function readAll() {
    void c02MarkAllRead(projectId);
  };
  var rows = panel.querySelectorAll('[data-c02-notify-item]');
  for (var i = 0; i < rows.length; i += 1) {
    rows[i].onclick = /** 打开记录页。 */ function openRecords() {
      navigateTo('raw-records');
      panel.remove();
    };
  }
}

/** 全部已读并重绘。 */
async function c02MarkAllRead(projectId) {
  var bridge = window.myprojecttool;
  if (!bridge) return;
  await bridge.markNotificationsRead({ projectId: projectId });
  void c02OpenNotifications();
}
