/**
 * C02 文档页：用 docs.index / docs.read 渲染分类清单，并支持点开正文。
 */

/** 分类中文名。 */
var C02_DOC_CATEGORY_LABEL = {
  plan: '计划书', delivery: '交付产物', acceptance: '验收记录',
  decisions: '决策记录', handoff: '交接记录', route: '路线清单', other: '其它文档'
};

/** 文档清单表格；每行带 data-c02-doc 路径，点击读正文。 */
function c02DocsTableHtml(items) {
  var rows = items.map(/** 渲染一行。 */ function row(item) {
    return '<tr data-c02-doc="' + item.path + '" style="cursor:pointer">'
      + '<td>' + item.path + '</td><td>' + item.bytes + '</td>'
      + '<td style="color:#6b7280">' + item.updatedAt.slice(0, 10) + '</td></tr>';
  }).join('');
  return '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
    + '<th>路径</th><th>字节</th><th>更新</th></tr></thead><tbody>' + rows + '</tbody></table>';
}

/** 一个分类区块：标题 + 数量 + 表格。 */
function c02DocsSectionHtml(category, items, totals) {
  var label = C02_DOC_CATEGORY_LABEL[category] || category;
  var total = totals[category] || items.length;
  var table = items.length > 0 ? c02DocsTableHtml(items) : '<div style="color:#6b7280">该分类没有文档</div>';
  var hint = items.length < total ? ('显示前 ' + items.length + ' / 共 ' + total + ' 份，可点行看正文') : '点击行查看正文';
  return '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>' + label + ' · ' + total + ' 份</strong>'
    + '<span style="color:#6b7280">' + hint + '</span></div>' + table + '</div>';
}

/** 分类汇总行：把各类数量拼成一行文字。 */
function c02DocsTotalsHtml(totals) {
  var keys = Object.keys(totals);
  var parts = [];
  for (var i = 0; i < keys.length; i += 1) {
    var key = keys[i];
    parts.push((C02_DOC_CATEGORY_LABEL[key] || key) + ' ' + totals[key]);
  }
  return '<div style="margin:8px 0;color:#6b7280">仓库文档合计：' + parts.join(' · ') + '</div>';
}

/** 创建或复用正文弹层，返回弹层元素。 */
function c02DocPanel(path) {
  var panel = document.getElementById('c02-doc-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'c02-doc-panel';
    panel.style.cssText = 'position:fixed;inset:6% 12%;z-index:10000;background:#fff;border:1px solid #e5e7eb;'
      + 'border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.18);display:flex;flex-direction:column;overflow:hidden';
    document.body.appendChild(panel);
  }
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;'
    + 'border-bottom:1px solid #e5e7eb"><strong>' + path + '</strong>'
    + '<button id="c02-doc-close" style="border:none;background:transparent;cursor:pointer;font-size:16px">×</button></div>'
    + '<div id="c02-doc-body" style="padding:14px;overflow:auto;flex:1">读取中…</div>';
  var close = document.getElementById('c02-doc-close');
  if (close) close.onclick = /** 关闭正文。 */ function closeDoc() { panel.remove(); };
  return panel;
}

/** 把正文写进弹层；没有渲染器时退化为纯文本。 */
function c02DocBody(panel, text) {
  var body = panel.querySelector('#c02-doc-body');
  if (!body) return;
  body.innerHTML = typeof renderMarkdownToHtml === 'function' ? renderMarkdownToHtml(text) : '<pre>' + text + '</pre>';
}

/** 打开正文：读接口后弹层渲染 Markdown，并提供编辑入口。 */
async function c02OpenDoc(path) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var panel = c02DocPanel(path);
  try {
    var result = await bridge.readDoc({ projectId: projectId, path: path });
    var text = result && result.data ? result.data.content : '';
    c02DocBody(panel, text);
    c02DocEditButton(panel, path, text, result && result.data ? result.data.sha256 : null);
    void c02DocSignatureBadge(panel, projectId, path);
  } catch {
    c02DocBody(panel, '读取失败');
  }
}

/** 文档签名徽章：若该文件出现在签名产出里，在正文底部标注智能体与哈希。 */
async function c02DocSignatureBadge(panel, projectId, path) {
  var bridge = window.myprojecttool;
  if (!bridge || typeof bridge.listSignatures !== 'function') return;
  try {
    var items = c02ResultItems(await bridge.listSignatures({ projectId: projectId }));
    var hit = null;
    for (var i = 0; i < items.length; i += 1) {
      var artifacts = items[i].artifacts || [];
      for (var j = 0; j < artifacts.length; j += 1) {
        if (artifacts[j].path === path) hit = items[i];
      }
    }
    if (hit === null) return;
    var body = panel.querySelector('#c02-doc-body');
    if (!body) return;
    var badge = document.createElement('div');
    badge.style.cssText = 'margin-top:12px;padding:8px 10px;border:1px dashed #c7d2fe;border-radius:8px;background:#eef2ff;color:#3730a3;font-size:12px';
    badge.textContent = '签名：' + hit.agent + ' · ' + hit.model + ' · ' + String(hit.signatureHash).slice(0, 12) + '…';
    body.appendChild(badge);
  } catch { /* 签名读取失败不影响正文 */ }
}

/** 在弹层头部加“编辑”按钮；编辑态为源+预览双栏。 */
function c02DocEditButton(panel, path, text, sha256) {
  var header = panel.firstElementChild;
  if (!header) return;
  var button = document.createElement('button');
  button.textContent = '编辑';
  button.style.cssText = 'border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer;margin-left:auto';
  button.onclick = /** 进入编辑。 */ function edit() { c02DocStartEdit(panel, path, text, sha256); };
  header.insertBefore(button, header.firstChild.nextSibling);
}

/** 编辑态：左源右预览，保存走 docs.save。 */
function c02DocStartEdit(panel, path, text, sha256) {
  var body = panel.querySelector('#c02-doc-body');
  if (!body) return;
  body.innerHTML = '<div style="display:flex;gap:10px;height:100%">'
    + '<textarea id="c02-doc-source" style="flex:1;min-height:420px;font-family:ui-monospace,monospace;font-size:12px;'
    + 'border:1px solid #e5e7eb;border-radius:6px;padding:8px"></textarea>'
    + '<div id="c02-doc-preview" style="flex:1;overflow:auto;border:1px solid #e5e7eb;border-radius:6px;padding:8px"></div></div>'
    + '<div style="margin-top:8px;display:flex;gap:8px;align-items:center">'
    + '<button id="c02-doc-save" style="border:1px solid #e5e7eb;border-radius:6px;background:#eef2ff;cursor:pointer">保存</button>'
    + '<span id="c02-doc-status" style="color:#6b7280"></span></div>';
  var source = document.getElementById('c02-doc-source');
  var preview = document.getElementById('c02-doc-preview');
  source.value = text;
  var render = /** 实时渲染预览。 */ function renderPreview() {
    preview.innerHTML = typeof renderMarkdownToHtml === 'function' ? renderMarkdownToHtml(source.value) : '<pre>' + source.value + '</pre>';
  };
  source.oninput = render;
  renderPreview();
  var save = document.getElementById('c02-doc-save');
  if (save) save.onclick = /** 保存正文。 */ function click() { void c02DocSave(path, source.value, sha256); };
}

/** 保存结果文案：字节数、前后哈希与备份路径。 */
function c02SaveStatusText(data) {
  if (!data) return '已保存';
  var before = data.previousSha256 ? data.previousSha256.slice(0, 8) : '新文件';
  var after = String(data.sha256 || '').slice(0, 8);
  var backup = data.backupRef ? '；备份 ' + data.backupRef : '';
  return '已保存 ' + data.bytes + ' 字节；sha ' + before + ' → ' + after + backup;
}

/** 更新保存状态文案；只改状态行，不动已输入正文。 */
function c02DocStatus(text) {
  var status = document.getElementById('c02-doc-status');
  if (status) status.textContent = text;
}

/** 保存正文：带打开时的内容基线；失败显示稳定编号并保留输入，不显示假成功。 */
async function c02DocSave(path, content, baseSha256) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  try {
    var result = await bridge.saveDoc({ projectId: projectId, path: path, content: content,
      intent: 'update', baseSha256: baseSha256 });
    c02DocStatus(result && result.ok === true ? c02SaveStatusText(result.data)
      : '保存失败：' + (result && result.error ? result.error : 'UNKNOWN') + '；输入保留，可重试');
  } catch {
    c02DocStatus('保存失败（路径/类型/大小不允许）；输入保留');
  }
}

/** 给区块里的文档行绑定点击。 */
function c02WireDocRows(block) {
  if (!block) return;
  var rows = block.querySelectorAll('[data-c02-doc]');
  for (var i = 0; i < rows.length; i += 1) {
    rows[i].onclick = /** 点行读正文。 */ function click() { void c02OpenDoc(this.getAttribute('data-c02-doc')); };
  }
}

/** 拉取索引并在指定锚点渲染分类清单。 */
async function c02RenderDocIndex(anchor, blockId, categories, title) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null || anchor === null) return null;
  var data = (await bridge.indexDocs({ projectId: projectId })).data || { items: [], totals: {} };
  var items = data.items || [];
  var sections = categories.map(/** 生成分类区块。 */ function section(category) {
    var list = items.filter(/** 取该分类。 */ function pick(item) { return item.category === category; });
    return c02DocsSectionHtml(category, list.slice(0, 100), data.totals || {});
  }).join('');
  var html = '<div style="margin:12px 0;padding:10px 12px;border:1px solid #e5e7eb;border-radius:10px;background:#fff">'
    + '<strong>' + title + '</strong>' + c02DocsTotalsHtml(data.totals || {}) + '</div>' + sections;
  var block = c02InsertBlock(blockId, anchor, html);
  c02WireDocRows(block);
  c02HideDraftButtons(block);
  return block;
}

/** 隐藏真实区块旁边残留的“恢复示例”按钮，避免误导。 */
function c02HideDraftButtons(block) {
  var parent = block ? block.parentElement : null;
  if (!parent) return;
  for (var i = 0; i < parent.children.length; i += 1) {
    var child = parent.children[i];
    if (child.tagName === 'BUTTON' && child.id.indexOf('c02-') !== 0) child.style.display = 'none';
  }
}
