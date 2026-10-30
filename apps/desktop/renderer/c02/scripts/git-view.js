/** P07 生产渲染层：分支节点图与时间列表，数据来自本地仓库只读读取。 */
const GitViewSession = { projectId: null };

/** 从已加载提交导出图内分支列；只用于画列，分支筛选由服务按分支读取。 */
function getGitBranches(commits) {
  const branches = new Set();
  for (const commit of commits) branches.add(String(commit.branch || '未提供分支'));
  const result = [...branches].sort();
  if (result.includes('main')) {
    result.splice(result.indexOf('main'), 1);
    result.unshift('main');
  }
  return result;
}

/** 分支下拉顺序：当前分支在前，其余按名称；只排服务真实返回的分支。 */
function gitBranchOrder(branches, current) {
  const result = branches.slice().sort();
  const index = result.indexOf(current);
  if (index > 0) {
    result.splice(index, 1);
    result.unshift(current);
  }
  return result;
}

/** 切换工程时重置 Git 局部选项；同一工程内保持查看形式与选中提交。 */
function syncGitViewSession(projectId) {
  if (GitViewSession.projectId !== null && GitViewSession.projectId !== projectId) {
    AppState.gitViewMode = 'graph';
    AppState.gitSelectedHash = null;
  }
  GitViewSession.projectId = projectId;
}

/** 整理当前项目 Git 切片：提交、真实分支、下一页游标与读失败原因都取自行对象。 */
function getGitViewData() {
  const row = getProject();
  syncGitViewSession(row.id);
  const commits = Array.isArray(row.gitCommits) ? row.gitCommits : [];
  const branches = gitBranchOrder(Array.isArray(row.gitBranches) ? row.gitBranches : [], row.gitCurrent);
  if (!['graph', 'list'].includes(AppState.gitViewMode)) AppState.gitViewMode = 'graph';
  let selected = null;
  for (const commit of commits) if (commit.hash === AppState.gitSelectedHash) { selected = commit; break; }
  if (!selected) AppState.gitSelectedHash = null;
  return { row, commits, branches, selected, error: (window.__c02SliceErrors || {}).git || '',
    offline: AppState.scenario === 'offline' };
}

/** 渲染非仓库、离线、读取失败与尚未读取四种状态；每种都给明确原文和重试入口。 */
function renderGitStateNotice(data) {
  if (data.error) return `<div class="git-state" role="status"><h2>读取本地仓库失败</h2>
    <p>${escapeHtml(data.error)}</p><p>列表保持为空，没有用示例提交代替。</p>
    <button type="button" data-git-action="reload">重新读取</button></div>`;
  if (data.offline) return `<div class="git-state" role="status"><h2>当前为离线状态</h2>
    <p>服务不可达，本轮没有读取本地仓库，也没有展示缓存提交。</p>
    <button type="button" data-git-action="reload">重新读取</button></div>`;
  if (data.row.gitIsRepo === false) return `<div class="git-state" role="status"><h2>当前项目目录不是 Git 仓库</h2>
    <p>服务对此目录只读查询无当前分支，故无可列提交；不会创建仓库或执行任何 Git 写操作。</p>
    <button type="button" data-git-action="reload">重新读取</button>
    <button type="button" data-git-action="settings">查看系统设置</button></div>`;
  if (data.row.gitIsRepo === null) return `<div class="git-state" role="status"><h2>尚未读取本地仓库</h2>
    <p>还没有拿到分支与提交，点下方按钮按只读方式读取。</p>
    <button type="button" data-git-action="reload">读取本地仓库</button></div>`;
  return '';
}

/** 返回明确提供的前序标识；null 表示未知，不能用空数组冒充根提交。 */
function getGitParents(commit) {
  return Array.isArray(commit.parents) ? commit.parents : null;
}

/** 提交在图中的标识：优先完整 SHA，缺完整值退回短码；父子两端都按同一标识空间匹配。 */
function gitGraphKey(commit) {
  return commit.fullHash || commit.hash;
}

/** 输出当前关系来源说明；未知与示意分别披露，不声称真实仓库拓扑。 */
function renderGitRelationNotice(commits) {
  let illustrative = false;
  let unknown = false;
  for (const commit of commits) {
    if (commit.parentRelation === 'illustrative') illustrative = true;
    if (getGitParents(commit) === null) unknown = true;
  }
  if (!illustrative && !unknown) return '';
  return `<span class="git-relation-notice">${illustrative ? '<span title="分支关系为示意，非真实仓库拓扑。">关系示意</span>' : ''}${unknown ? '<span title="父关系未提供的节点不猜测、不连线。">父关系未提供</span>' : ''}</span>`;
}

/** 分支选项只列服务真实返回的本地分支，当前读取分支标出；没有分支时写明未读到。 */
function renderGitBranchOptions(data) {
  const current = data.row.gitBranch || data.row.gitCurrent || '';
  let options = '';
  for (const branch of data.branches) {
    const mark = branch === current ? ' selected' : '';
    const isCurrent = branch === data.row.gitCurrent ? '（当前）' : '';
    options += `<option value="${escapeHtml(branch)}"${mark}>${escapeHtml(branch + isCurrent)}</option>`;
  }
  return options || '<option value="" disabled selected>未读到分支</option>';
}

/** 生成工具栏；分支选项来自服务真实分支列表，所有动作由固定事件委托处理。 */
function renderGitToolbar(data) {
  const current = data.row.gitBranch || data.row.gitCurrent;
  const disabled = data.branches.length ? '' : ' disabled';
  const select = `<select id="git-branch-select" data-git-branch${disabled}>${renderGitBranchOptions(data)}</select>`;
  const branchLabel = current ? escapeHtml(current) : '未读取';
  const nextText = data.row.gitNextCursor ? ' · 服务端还有下一页' : ' · 已到最后一页';
  return `<div class="git-toolbar">
    <div class="git-mode-switch" role="group" aria-label="查看形式">
      <button type="button" data-git-action="graph" aria-pressed="${AppState.gitViewMode === 'graph'}">分支节点图</button>
      <button type="button" data-git-action="list" aria-pressed="${AppState.gitViewMode === 'list'}">时间列表</button>
    </div>
    <label class="git-branch-label" for="git-branch-select">分支 ${select}</label>
    <span id="git-count" class="git-muted" role="status" tabindex="-1">已加载 ${data.commits.length} 条 · 分支 ${branchLabel}${nextText}</span>
  </div>`;
}

/** 生成可点击的完整摘要；图中摘要可收起长文，详情始终保留全文。 */
function renderGitCommitSummary(commit, graph) {
  const selected = commit.hash === AppState.gitSelectedHash;
  return `<div class="git-summary ${graph ? 'git-summary-graph' : ''}">
    <button type="button" class="git-summary-button" data-git-action="select" data-git-hash="${escapeHtml(commit.hash)}"
      aria-expanded="${selected}" aria-label="查看提交 ${escapeHtml(commit.hash)} 的完整详情" title="${escapeHtml(commit.message)}">
      <span class="git-summary-title">${escapeHtml(commit.message.replace(/^[a-z]+(?:\([^)]*\))?:\s*/i, ''))}</span>
    </button>
    <div class="git-commit-meta"><span>${escapeHtml(shortDate(commit.date))}</span><span>${escapeHtml(commit.author)}</span></div>
    ${graph ? '' : `<div class="git-commit-meta">${escapeHtml(commit.branch || '未提供分支')}</div>`}
  </div>`;
}

/** 为已展示节点安排分支列及时间行；坐标只来自数字索引，键用完整 SHA，父子按同一空间匹配。 */
function getGitGraphLayout(commits) {
  const branches = getGitBranches(commits);
  const positions = new Map();
  const laneWidth = 104;
  const rowHeight = 104;
  for (const [index, commit] of commits.entries()) {
    const lane = branches.indexOf(String(commit.branch || '未提供分支'));
    positions.set(gitGraphKey(commit), { x: (lane + 0.5) * laneWidth, y: (index + 0.5) * rowHeight });
  }
  return { branches, positions, laneWidth, rowHeight, width: Math.max(1, branches.length) * laneWidth, height: commits.length * rowHeight };
}

/** 仅对显式父关系且双端可见的边生成曲线；第二前序用虚线区分合并，窗口外父提交只计数不连线。 */
function renderGitGraphEdges(commits, layout) {
  let edges = '';
  let outside = 0;
  for (const commit of commits) {
    const from = layout.positions.get(gitGraphKey(commit));
    for (const [index, hash] of (getGitParents(commit) || []).entries()) {
      const to = layout.positions.get(hash);
      if (!to) {
        outside += 1;
        continue;
      }
      if (hash === gitGraphKey(commit)) continue;
      const middle = (from.y + to.y) / 2;
      edges += `<path class="git-edge ${index > 0 ? 'git-edge-merge' : ''}" d="M ${from.x} ${from.y} C ${from.x} ${middle}, ${to.x} ${middle}, ${to.x} ${to.y}" />`;
    }
  }
  return { html: edges, outside };
}

/** 生成线型与节点图例；关系来源、窗口外父提交条数与未知父关系都如实披露。 */
function renderGitGraphLegend(commits, outside) {
  const outsideHtml = outside > 0
    ? `<span class="git-outside-parents" title="父提交不在已加载的提交窗口内，不猜测、不连线。">窗口外父提交 ${outside} 条未连线</span>` : '';
  return `<div class="git-legend" id="git-graph-legend" role="group" aria-label="图例">
    <span>新 → 旧</span>
    <span><i class="git-legend-node" aria-hidden="true"></i>提交</span>
    <span><i class="git-legend-node git-legend-node-merge" aria-hidden="true"></i>合并</span>
    <span><svg viewBox="0 0 28 14" aria-hidden="true" focusable="false"><path class="git-legend-line" d="M 0 7 H 28" /></svg>前序</span>
    <span><svg viewBox="0 0 28 14" aria-hidden="true" focusable="false"><path class="git-legend-line git-legend-line-merge" d="M 0 7 H 28" /></svg>合并前序</span>
    ${renderGitRelationNotice(commits)}${outsideHtml}
  </div>`;
}

/** 生成分支列标题、节点按钮与同行摘要；窄屏只横滚，纵向随页面展开。 */
function renderGitGraph(commits) {
  const layout = getGitGraphLayout(commits);
  const edges = renderGitGraphEdges(commits, layout);
  let headers = '';
  let nodes = '';
  let summaries = '';
  for (const branch of layout.branches) headers += `<div class="git-lane-label">${escapeHtml(branch)}</div>`;
  for (const commit of commits) {
    const pos = layout.positions.get(gitGraphKey(commit));
    const selected = commit.hash === AppState.gitSelectedHash;
    const merge = (getGitParents(commit) || []).length > 1;
    nodes += `<button type="button" class="git-node ${merge ? 'git-node-merge' : ''}" style="left:${pos.x - 18}px;top:${pos.y - 18}px"
      data-git-action="select" data-git-hash="${escapeHtml(commit.hash)}" aria-pressed="${selected}"
      aria-label="${merge ? '合并示意，' : ''}查看提交 ${escapeHtml(commit.hash)} 的完整详情" title="${escapeHtml(commit.message)}"></button>`;
    summaries += renderGitCommitSummary(commit, true);
  }
  return `${renderGitGraphLegend(commits, edges.outside)}
    <div class="git-graph-scroll" tabindex="0" role="region" aria-label="分支提交节点图" aria-describedby="git-graph-legend">
      <div class="git-graph-canvas" style="--git-graph-width:${layout.width}px;--git-lane-width:${layout.laneWidth}px;--git-row-height:${layout.rowHeight}px">
        <div class="git-graph-head">
          <div class="git-lanes">${headers}</div><div class="git-summary-heading">提交摘要 · 时间与作者</div>
        </div>
        <div class="git-graph-body">
          <div class="git-node-plane" style="height:${layout.height}px">
            <svg width="${layout.width}" height="${layout.height}" aria-hidden="true" focusable="false">${edges.html}</svg>${nodes}
          </div>
          <div>${summaries}</div>
        </div>
      </div>
    </div>`;
}

/** 用图视图完全相同的切片渲染时间列表，全文自然换行，不二次筛选或补数据。 */
function renderGitTimeList(commits) {
  let rows = '';
  for (const commit of commits) rows += `<li>${renderGitCommitSummary(commit, false)}</li>`;
  return `<ol class="git-time-list" aria-label="提交时间列表，新到旧">${rows}</ol>`;
}

/** 呈现提交全部文字与 SHA；前序列出原始标识，未知不冒充根提交。 */
function renderGitDetails(commit) {
  if (!commit) return '';
  const parents = getGitParents(commit);
  const relation = parents === null ? '未知（未提供，不猜测）' : (parents.join('、') || '无前序');
  return `<section class="git-details" aria-labelledby="git-detail-title">
    <div class="git-detail-heading"><h2 id="git-detail-title" tabindex="-1">提交详情 · ${escapeHtml(commit.hash)}</h2>
      <button type="button" data-git-action="close">关闭详情</button></div>
    <p class="git-muted">数据来自本地仓库只读读取${commit.parentRelation === 'illustrative' ? ' · 分支关系为示意，非真实仓库拓扑' : ''}，不会改动仓库或文件。</p>
    <dl><dt>提交说明</dt><dd class="git-full-message">${escapeHtml(commit.message)}</dd>
      <dt>作者</dt><dd>${escapeHtml(commit.author)}</dd><dt>提交时间</dt><dd>${escapeHtml(commit.date)}</dd>
      <dt>标记分支</dt><dd>${escapeHtml(commit.branch || '未提供分支')}</dd>
      <dt>完整 SHA</dt><dd><code class="git-full-sha">${escapeHtml(commit.fullHash || '未提供')}</code>
        <button type="button" data-git-action="copy" ${commit.fullHash ? '' : 'disabled'}>复制完整 SHA</button>
        <span id="git-copy-status" role="status"></span></dd>
      <dt>前序提交</dt><dd>${escapeHtml(relation)}。筛选外或未加载的前序不在图中连线。</dd></dl>
  </section>`;
}

/** P07 入口：默认节点图；状态提示与列表互斥，分页只认服务返回的下一页游标。 */
function renderGitView() {
  const data = getGitViewData();
  const notice = renderGitStateNotice(data);
  const readable = !data.error && !data.offline && data.row.gitIsRepo === true;
  const branchLabel = data.row.gitBranch || data.row.gitCurrent || '未读取';
  const empty = `<div class="git-empty"><h2>暂无 Git 提交记录</h2>
    <p>分支 ${escapeHtml(branchLabel)} 上还没有读到提交记录。</p></div>`;
  let body = notice;
  if (readable) body = data.commits.length === 0 ? empty
    : (AppState.gitViewMode === 'graph' ? renderGitGraph(data.commits) : renderGitTimeList(data.commits));
  const moreLabel = data.row.gitNextCursor ? '加载更多（下一页）' : '已展示全部记录';
  return `<section id="git-view" class="git-view" aria-label="Git 提交记录">
    <header class="git-heading"><h1 class="page-title">Git 提交记录</h1>${renderGitToolbar(data)}</header>
    ${renderGitDetails(data.selected)}${body}
    <div class="git-pagination"><button type="button" data-git-action="more" ${data.row.gitNextCursor ? '' : 'disabled'}>${moreLabel}</button></div>
  </section>`;
}

/** 重绘后保留图内横滚，并聚焦固定选择器或指定记录；输入不用于构造选择器。 */
function refreshGitView(selector, hash) {
  const graph = document.querySelector('#git-view .git-graph-scroll');
  const scrollLeft = graph ? graph.scrollLeft : 0;
  renderCurrentView();
  const next = document.querySelector('#git-view .git-graph-scroll');
  if (next) next.scrollLeft = scrollLeft;
  let focus = selector ? document.querySelector(selector) : null;
  if (hash) {
    for (const button of document.querySelectorAll('#git-view [data-git-action="select"]')) {
      if (button.dataset.gitHash === hash) { focus = button; break; }
    }
  }
  if (focus) { focus.focus({ preventScroll: true }); focus.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
}

/** 兼容原分支接口：只接受服务真实返回的分支，换分支后从第一页重读。 */
function handleGitBranchChange(branch) {
  if (!getGitViewData().branches.includes(branch)) return;
  AppState.gitBranch = branch;
  AppState.gitSelectedHash = null;
  void LiveRows.switchGitBranch(branch).then(/** 重绘分支选择器与列表。 */ () => refreshGitView('#git-branch-select'));
}

/** 兼容原加载接口：按服务下一页游标追加；没有下一页时不发请求。 */
function loadMoreGitCommits() {
  if (!getGitViewData().row.gitNextCursor) return;
  void LiveRows.loadMoreGit().then(/** 重绘已加载条数与列表。 */ () => refreshGitView('#git-count'));
}

/** 重新读取当前分支第一页；失败原因记入切片，由页面状态块显示原文。 */
async function reloadGitView() {
  const row = getGitViewData().row;
  await LiveRows.refreshGit(row.gitBranch, null, false);
  refreshGitView(null);
}

/** 复制当前可见记录的完整 SHA；剪贴板接口不可用时保留全文供手动复制。 */
async function copyGitSelectedSha() {
  const commit = getGitViewData().selected;
  if (!commit || !commit.fullHash) return;
  const status = document.getElementById('git-copy-status');
  try {
    await navigator.clipboard.writeText(commit.fullHash);
    if (status) status.textContent = '已复制完整 SHA';
  } catch {
    if (status) status.textContent = '剪贴板不可用，请选中上方完整 SHA 手动复制。';
  }
}

/** 执行除视图切换与条目选中外的辅助操作。 */
function executeSecondaryGitAction(action) {
  if (action === 'close') {
    const previous = AppState.gitSelectedHash;
    AppState.gitSelectedHash = null;
    refreshGitView(null, previous);
  } else if (action === 'more') loadMoreGitCommits();
  else if (action === 'copy') void copyGitSelectedSha();
  else if (action === 'reload') void reloadGitView();
  else if (action === 'settings') navigateTo('settings');
}

/** 执行固定动作白名单；提交标识只做当前已加载集合的精确查找。 */
function handleGitAction(action, hash) {
  const data = getGitViewData();
  if (action === 'graph' || action === 'list') {
    AppState.gitViewMode = action;
    refreshGitView('#git-view [data-git-action="' + action + '"]');
    return;
  }
  if (action === 'select') {
    let found = false;
    for (const commit of data.commits) {
      if (commit.hash === hash) { found = true; break; }
    }
    if (!found) return;
    AppState.gitSelectedHash = hash;
    refreshGitView('#git-detail-title');
    return;
  }
  executeSecondaryGitAction(action);
}

/** 文档级点击委托限于 P07 根元素，动态渲染后无需重复绑定。 */
function onGitViewClick(event) {
  const button = event.target.closest?.('[data-git-action]');
  if (!button || !button.closest('#git-view') || button.disabled) return;
  handleGitAction(button.dataset.gitAction, button.dataset.gitHash);
}

/** 分支下拉事件只处理 P07 控件，不干扰其他页面及全局场景选择。 */
function onGitViewChange(event) {
  if (event.target.matches?.('#git-view [data-git-branch]')) handleGitBranchChange(event.target.value);
}

document.addEventListener('click', onGitViewClick);
document.addEventListener('change', onGitViewChange);

if (typeof window !== 'undefined') {
  window.renderGitView = renderGitView;
}
