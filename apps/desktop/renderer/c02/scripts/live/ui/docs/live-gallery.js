/**
 * C02 文档馆：分类树 + 列表 + 搜索 + 正文阅读（复用 docs.read 的阅读弹层）。
 */

/** 文档馆面板状态；mode=search 时展示正文命中。 */
var C02_GALLERY = { category: null, query: '', items: [], mode: 'browse' };

/** 打开文档馆：全屏面板，左侧分类，右侧列表/搜索。 */
async function c02OpenGallery(category) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var panel = document.getElementById('c02-gallery');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'c02-gallery';
    panel.style.cssText = 'position:fixed;inset:4% 8%;z-index:10000;background:#fff;border:1px solid #e5e7eb;'
      + 'border-radius:12px;box-shadow:0 20px 60px rgba(0,0,0,.18);display:flex;flex-direction:column;overflow:hidden';
    document.body.appendChild(panel);
  }
  try {
    var tree = c02ResultItems(await bridge.docsTree({ projectId: projectId }));
    var current = category || C02_GALLERY.category;
    C02_GALLERY.category = current;
    var html = '';
    if (C02_GALLERY.mode === 'search' && C02_GALLERY.query) {
      var hits = c02ResultItems(await bridge.docsSearch({ projectId: projectId, query: C02_GALLERY.query }));
      html = c02GalleryHtml(tree, [], current) + c02SearchHitsHtml(hits);
    } else {
      var list = c02ResultItems(await bridge.docsList({ projectId: projectId, category: current || undefined }));
      C02_GALLERY.items = list;
      html = c02GalleryHtml(tree, list, current);
    }
    panel.innerHTML = html;
    c02WireGallery(panel);
  } catch {
    panel.innerHTML = '<div style="padding:16px">文档馆读取失败</div>';
  }
}

/** 搜索结果区块：路径 + 命中片段；点行打开正文。 */
function c02SearchHitsHtml(hits) {
  var rows = hits.map(/** 渲染一条命中。 */ function row(hit) {
    return '<tr data-c02-gdoc="' + hit.path + '" style="cursor:pointer"><td>' + hit.path
      + '</td><td style="color:#6b7280">' + (hit.snippet || '') + '</td></tr>';
  }).join('');
  return '<div style="padding:10px 14px;border-top:1px solid #e5e7eb"><strong>搜索“' + C02_GALLERY.query + '” · '
    + hits.length + ' 条</strong>' + (hits.length > 0
      ? '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280"><th>路径</th><th>片段</th></tr></thead><tbody>' + rows + '</tbody></table>'
      : '<div style="color:#6b7280">没有命中</div>') + '</div>';
}

/** 文档馆 HTML：标题栏 + 分类按钮 + 搜索框 + 列表。 */
function c02GalleryHtml(tree, items, current) {
  var cats = '<button data-c02-gcat="" style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">'
    + '全部</button>';
  for (var i = 0; i < tree.length; i += 1) {
    var node = tree[i];
    var bg = node.category === current ? '#e0e7ff' : '#f9fafb';
    cats += '<button data-c02-gcat="' + node.category + '" style="border:1px solid #e5e7eb;border-radius:6px;'
      + 'background:' + bg + ';cursor:pointer">' + c02DocCategoryLabel(node.category) + '（' + node.count + '）</button>';
  }
  var rows = items.map(/** 渲染一行。 */ function row(item) {
    return '<tr data-c02-gdoc="' + item.path + '" style="cursor:pointer"><td>' + item.path + '</td><td>' + item.bytes
      + '</td><td style="color:#6b7280">' + item.updatedAt.slice(0, 10) + '</td></tr>';
  }).join('');
  var table = items.length > 0
    ? '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280"><th>路径</th><th>字节</th><th>更新</th></tr></thead><tbody>' + rows + '</tbody></table>'
    : '<div style="color:#6b7280;padding:8px 0">没有匹配的文档</div>';
  return '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid #e5e7eb">'
    + '<strong>文档馆</strong><button id="c02-gallery-close" style="border:none;background:transparent;cursor:pointer;font-size:16px">×</button></div>'
    + '<div style="display:flex;gap:6px;flex-wrap:wrap;padding:10px 14px;border-bottom:1px solid #e5e7eb">' + cats
    + '<input id="c02-gallery-search" placeholder="搜索文件名/正文" style="margin-left:auto;border:1px solid #e5e7eb;'
    + 'border-radius:6px;padding:3px 6px" value="' + (C02_GALLERY.query || '') + '"></div>'
    + '<div style="padding:10px 14px;overflow:auto;flex:1">' + table + '</div>';
}

/** 分类中文名。 */
function c02DocCategoryLabel(category) {
  var labels = { decisions: '决策', plan: '计划', delivery: '交付', acceptance: '验收', handoff: '交接',
    route: '路线', collaboration: '规范', templates: '模板', other: '其它' };
  return labels[category] || category;
}

/** 绑定文档馆交互：分类、搜索、行点击、关闭。 */
function c02WireGallery(panel) {
  var close = panel.querySelector('#c02-gallery-close');
  if (close) close.onclick = /** 关闭文档馆面板。 */ function closeGallery() { panel.remove(); };
  var cats = panel.querySelectorAll('[data-c02-gcat]');
  for (var i = 0; i < cats.length; i += 1) {
    cats[i].onclick = /** 切换分类并退出搜索。 */ function click() {
      C02_GALLERY.mode = 'browse';
      C02_GALLERY.query = '';
      void c02OpenGallery(this.getAttribute('data-c02-gcat'));
    };
  }
  var search = panel.querySelector('#c02-gallery-search');
  if (search) search.onkeydown = /** 回车搜索正文。 */ function keydown(event) {
    if (event.key !== 'Enter') return;
    C02_GALLERY.query = event.target.value.trim();
    C02_GALLERY.mode = C02_GALLERY.query ? 'search' : 'browse';
    void c02OpenGallery();
  };
  var rows = panel.querySelectorAll('[data-c02-gdoc]');
  for (var j = 0; j < rows.length; j += 1) {
    rows[j].onclick = /** 打开正文。 */ function click() { void c02OpenDoc(this.getAttribute('data-c02-gdoc')); };
  }
}
