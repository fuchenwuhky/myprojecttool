/**
 * C02 签名面板：列出智能体签名（agent/model/时间/产出哈希），点产出可打开文档。
 */

/** 打开签名面板。 */
async function c02OpenSignatures() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var panel = document.getElementById('c02-sign');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'c02-sign';
    panel.style.cssText = 'position:fixed;right:16px;bottom:60px;z-index:10000;width:460px;max-height:60vh;overflow:auto;'
      + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
      + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
    document.body.appendChild(panel);
  }
  try {
    var items = c02ResultItems(await bridge.listSignatures({ projectId: projectId }));
    panel.innerHTML = c02SignatureHtml(items);
    c02WireSignaturePanel(panel);
  } catch {
    panel.innerHTML = '<div>签名读取失败</div>';
  }
}

/** 签名列表 HTML。 */
function c02SignatureHtml(items) {
  var rows = items.map(/** 渲染一条签名。 */ function row(item) {
    var artifacts = (item.artifacts || []).map(/** 产出链接。 */ function artifact(a) {
      return '<div data-c02-sign-doc="' + a.path + '" style="cursor:pointer;color:#2563eb">' + a.path
        + ' <span style="color:#6b7280">' + String(a.sha256).slice(0, 10) + '…</span></div>';
    }).join('');
    return '<div style="padding:6px 0;border-top:1px solid #f3f4f6">'
      + '<strong>' + item.agent + ' · ' + item.model + '</strong>'
      + '<span style="color:#6b7280"> · ' + (item.finishedAt || '').slice(0, 16) + '</span>'
      + '<div style="color:#6b7280">签名 ' + String(item.signatureHash).slice(0, 12) + '…</div>' + artifacts + '</div>';
  }).join('');
  return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>智能体签名 · ' + items.length + ' 条</strong>'
    + '<button data-c02-sign-close style="border:none;background:transparent;cursor:pointer">×</button></div>'
    + (items.length > 0 ? rows : '<div style="color:#6b7280">还没有签名</div>');
}

/** 绑定签名面板：关闭与打开产出文档。 */
function c02WireSignaturePanel(panel) {
  var close = panel.querySelector('[data-c02-sign-close]');
  if (close) close.onclick = /** 关闭签名面板。 */ function closeSign() { panel.remove(); };
  var docs = panel.querySelectorAll('[data-c02-sign-doc]');
  for (var i = 0; i < docs.length; i += 1) {
    docs[i].onclick = /** 打开产出文档。 */ function click() { void c02OpenDoc(this.getAttribute('data-c02-sign-doc')); };
  }
}
