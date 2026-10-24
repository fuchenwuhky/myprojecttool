/**
 * C02 Git 页：分支分组下拉与提交表渲染。
 */

/** 把真实提交映射成 P07 页面使用的形状；父关系服务未提供时留空，不猜测。 */
function c02DraftCommits(data) {
  if (!data || data.isRepo !== true) return [];
  return (data.commits || []).map(/** 逐条映射。 */ function map(commit) {
    return {
      hash: (commit.hash || '').slice(0, 8), fullHash: commit.hash || '',
      message: commit.subject || '', author: commit.author || '未提供',
      date: commit.committedAt || '', branch: data.current || '未提供分支',
      parents: null, parentRelation: 'unknown'
    };
  });
}

/** 分支名归组：按前缀落到 main/backend/frontend/c02 设计/codex/其它。 */
function c02BranchGroup(name) {
  if (name === 'main') return 'main';
  if (name.indexOf('backend/') === 0) return 'backend';
  if (name.indexOf('frontend/') === 0) return 'frontend';
  if (name.indexOf('c02') === 0) return 'c02 设计';
  if (name.indexOf('codex/') === 0) return 'codex';
  return '其它';
}

/** 分支下拉：按前缀分组（main/backend/frontend/c02 设计/codex/其它），避免 90+ 个平铺。 */
function c02BranchOptions(branches, current) {
  var groups = { main: [], backend: [], frontend: [], 'c02 设计': [], codex: [], 其它: [] };
  for (var i = 0; i < branches.length; i += 1) {
    groups[c02BranchGroup(branches[i])].push(branches[i]);
  }
  var html = '';
  var keys = Object.keys(groups);
  for (var k = 0; k < keys.length; k += 1) {
    var list = groups[keys[k]];
    if (list.length === 0) continue;
    html += '<optgroup label="' + keys[k] + '（' + list.length + '）">';
    for (var j = 0; j < list.length; j += 1) {
      html += '<option value="' + list[j] + '"' + (list[j] === current ? ' selected' : '') + '>' + list[j] + '</option>';
    }
    html += '</optgroup>';
  }
  return html;
}

/** Git 页区块：分支下拉 + 最近提交表；非仓库时给出提示。 */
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
    + (data.branches || []).length + ' 个分支 · 当前 ' + data.current
    + '<select data-c02-git-branch style="margin-left:8px;border:1px solid #e5e7eb;border-radius:6px;padding:2px 4px">'
    + c02BranchOptions(data.branches || [], data.current)
    + '</select>'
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

/** 证据为空时回退到仓库文档索引。 */
function c02ArtifactsEmpty(anchor) {
  return c02RenderDocIndex(anchor, 'c02-artifacts-page', ['delivery', 'acceptance', 'plan'], '仓库文档（交付与证据）');
}

/** 插入证据区块并绑定刷新按钮。 */
function c02InsertArtifacts(anchor, evidence) {
  var block = c02InsertBlock('c02-artifacts-page', anchor, c02ArtifactsPageHtml(evidence));
  var refresh = block && block.querySelector('[data-c02-artifacts-refresh]');
  if (refresh) refresh.onclick = /** 重新拉取证据。 */ function refreshClick() { void c02RenderArtifactsPage(); };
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
  var generation = c02Generation();
  try {
    var evidence = (await bridge.listEvidence({ projectId: projectId })).data;
    if (c02Stale(generation)) return;
    var items = (evidence && evidence.items) || [];
    if (items.length === 0) return c02ArtifactsEmpty(anchor);
    c02InsertArtifacts(anchor, evidence);
  } catch { /* 证据读取失败保留原页面 */ }
}
