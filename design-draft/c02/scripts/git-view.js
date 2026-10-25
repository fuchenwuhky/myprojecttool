/** P07 纯草案：同一份项目示例数据的分支节点图与时间列表，不访问仓库或网络。 */
const GIT_VIEW_PAGE_SIZE = 6;
const GitViewSession = { projectId: null };

/** 将示例中的北京时间转为排序值；未知时间排最后，不猜测“刚刚”等相对时间。 */
function gitCommitTime(commit) {
  const match = String(commit.date || '').match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(:\d{2})?/);
  if (!match) return -Infinity;
  const time = Date.parse(`${match[1]}T${match[2]}${match[3] || ':00'}+08:00`);
  return Number.isFinite(time) ? time : -Infinity;
}

/** 排序副本，时间相同或未知时按示例标识稳定排序，不修改源数组。 */
function compareGitCommits(a, b) {
  const first = gitCommitTime(a);
  const second = gitCommitTime(b);
  return first === second ? String(a.hash).localeCompare(String(b.hash)) : (first > second ? -1 : 1);
}

/** 从当前项目动态导出分支；主分支仅调整显示顺序，不增加虚构选项。 */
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

/** 按当前选定分支与异常场景过滤提交记录集合。 */
function filterGitCommitsByBranch(all, branch) {
  if (AppState.scenario === 'empty') return [];
  if (branch === 'all') return all;
  const result = [];
  for (const commit of all) {
    if (String(commit.branch || '未提供分支') === branch) result.push(commit);
  }
  return result;
}

/** 切换工程时同步会话状态并重置 Git 局部选项。 */
function syncGitViewSession(projectId) {
  if (GitViewSession.projectId !== null && GitViewSession.projectId !== projectId) {
    AppState.gitBranch = 'all';
    AppState.gitViewMode = 'graph';
    AppState.gitSelectedHash = null;
    AppState.gitLoadMoreCount = 0;
  }
  GitViewSession.projectId = projectId;
}

/** 整理当前项目、筛选及分页；项目变化或无效选择时清理局部状态。 */
function getGitViewData() {
  const project = getProject();
  const all = Array.isArray(project.gitCommits) ? [...project.gitCommits].sort(compareGitCommits) : [];
  const branches = getGitBranches(all);
  syncGitViewSession(project.id);
  if (AppState.gitBranch !== 'all' && !branches.includes(AppState.gitBranch)) AppState.gitBranch = 'all';
  if (!['graph', 'list'].includes(AppState.gitViewMode)) AppState.gitViewMode = 'graph';
  const filtered = filterGitCommitsByBranch(all, AppState.gitBranch);
  const count = Math.max(0, Math.min(Math.ceil(filtered.length / GIT_VIEW_PAGE_SIZE), Number(AppState.gitLoadMoreCount) || 0));
  AppState.gitLoadMoreCount = Math.floor(count);
  const visible = filtered.slice(0, GIT_VIEW_PAGE_SIZE * (AppState.gitLoadMoreCount + 1));
  let selected = null;
  for (const commit of visible) {
    if (commit.hash === AppState.gitSelectedHash) { selected = commit; break; }
  }
  if (!selected) AppState.gitSelectedHash = null;
  return { project, all, branches, filtered, visible, selected };
}

/** 返回明确提供的前序标识；null 表示未知，不能用空数组冒充根提交。 */
function getGitParents(commit) {
  return Array.isArray(commit.parents) ? commit.parents : null;
}

/** 输出当前关系来源说明；示例与未知分别披露，不声称真实仓库拓扑。 */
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

/** 生成工具栏；分支名作为转义后的数据值，所有动作由固定事件委托处理。 */
function renderGitToolbar(data) {
  let options = `<option value="all" ${AppState.gitBranch === 'all' ? 'selected' : ''}>全部分支</option>`;
  for (const branch of data.branches) {
    options += `<option value="${escapeHtml(branch)}" ${branch === AppState.gitBranch ? 'selected' : ''}>${escapeHtml(branch)}</option>`;
  }
  return `<div class="git-toolbar">
    <div class="git-mode-switch" role="group" aria-label="查看形式">
      <button type="button" data-git-action="graph" aria-pressed="${AppState.gitViewMode === 'graph'}">分支节点图</button>
      <button type="button" data-git-action="list" aria-pressed="${AppState.gitViewMode === 'list'}">时间列表</button>
    </div>
    <label class="git-branch-label" for="git-branch-select">分支
      <select id="git-branch-select" data-git-branch>${options}</select>
    </label>
    <span id="git-count" class="git-muted" role="status" tabindex="-1">已展示 ${data.visible.length} / ${data.filtered.length} 条</span>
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

/** 为已展示节点安排分支列及时间行；坐标只来自数字索引，不从数据拼样式。 */
function getGitGraphLayout(commits) {
  const branches = getGitBranches(commits);
  const positions = new Map();
  const laneWidth = 104;
  const rowHeight = 104;
  for (const [index, commit] of commits.entries()) {
    const lane = branches.indexOf(String(commit.branch || '未提供分支'));
    positions.set(commit.hash, { x: (lane + 0.5) * laneWidth, y: (index + 0.5) * rowHeight });
  }
  return { branches, positions, laneWidth, rowHeight, width: Math.max(1, branches.length) * laneWidth, height: commits.length * rowHeight };
}

/** 仅对显式父关系且双端可见的边生成曲线；第二前序用虚线区分合并。 */
function renderGitGraphEdges(commits, layout) {
  let edges = '';
  for (const commit of commits) {
    const from = layout.positions.get(commit.hash);
    for (const [index, hash] of (getGitParents(commit) || []).entries()) {
      const to = layout.positions.get(hash);
      if (!to || hash === commit.hash) continue;
      const middle = (from.y + to.y) / 2;
      edges += `<path class="git-edge ${index > 0 ? 'git-edge-merge' : ''}" d="M ${from.x} ${from.y} C ${from.x} ${middle}, ${to.x} ${middle}, ${to.x} ${to.y}" />`;
    }
  }
  return edges;
}

/** 生成线型与节点图例；关系来源用短标识和悬停文字披露。 */
function renderGitGraphLegend(commits) {
  return `<div class="git-legend" id="git-graph-legend" role="group" aria-label="图例">
    <span>新 → 旧</span>
    <span><i class="git-legend-node" aria-hidden="true"></i>提交</span>
    <span><i class="git-legend-node git-legend-node-merge" aria-hidden="true"></i>合并</span>
    <span><svg viewBox="0 0 28 14" aria-hidden="true" focusable="false"><path class="git-legend-line" d="M 0 7 H 28" /></svg>前序</span>
    <span><svg viewBox="0 0 28 14" aria-hidden="true" focusable="false"><path class="git-legend-line git-legend-line-merge" d="M 0 7 H 28" /></svg>合并前序</span>
    ${renderGitRelationNotice(commits)}
  </div>`;
}

/** 生成分支列标题、节点按钮与同行摘要；窄屏只横滚，纵向随页面展开。 */
function renderGitGraph(commits) {
  const layout = getGitGraphLayout(commits);
  let headers = '';
  let nodes = '';
  let summaries = '';
  for (const branch of layout.branches) headers += `<div class="git-lane-label">${escapeHtml(branch)}</div>`;
  for (const commit of commits) {
    const pos = layout.positions.get(commit.hash);
    const selected = commit.hash === AppState.gitSelectedHash;
    const merge = (getGitParents(commit) || []).length > 1;
    nodes += `<button type="button" class="git-node ${merge ? 'git-node-merge' : ''}" style="left:${pos.x - 18}px;top:${pos.y - 18}px"
      data-git-action="select" data-git-hash="${escapeHtml(commit.hash)}" aria-pressed="${selected}"
      aria-label="${merge ? '合并示意，' : ''}查看提交 ${escapeHtml(commit.hash)} 的完整详情" title="${escapeHtml(commit.message)}"></button>`;
    summaries += renderGitCommitSummary(commit, true);
  }
  return `${renderGitGraphLegend(commits)}
    <div class="git-graph-scroll" tabindex="0" role="region" aria-label="分支提交节点图" aria-describedby="git-graph-legend">
      <div class="git-graph-canvas" style="--git-graph-width:${layout.width}px;--git-lane-width:${layout.laneWidth}px;--git-row-height:${layout.rowHeight}px">
        <div class="git-graph-head">
          <div class="git-lanes">${headers}</div><div class="git-summary-heading">提交摘要 · 时间与作者</div>
        </div>
        <div class="git-graph-body">
          <div class="git-node-plane" style="height:${layout.height}px">
            <svg width="${layout.width}" height="${layout.height}" aria-hidden="true" focusable="false">${renderGitGraphEdges(commits, layout)}</svg>${nodes}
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
  const relation = parents === null ? '未知（未提供，不猜测）' : (parents.join('、') || '无前序（示意起点）');
  return `<section class="git-details" aria-labelledby="git-detail-title">
    <div class="git-detail-heading"><h2 id="git-detail-title" tabindex="-1">提交详情 · ${escapeHtml(commit.hash)}</h2>
      <button type="button" data-git-action="close">关闭详情</button></div>
    <p class="git-muted">示例数据${commit.parentRelation === 'illustrative' ? ' · 分支关系为示意，非真实仓库拓扑' : ''}，不会改动真实仓库或文件。</p>
    <dl><dt>提交说明</dt><dd class="git-full-message">${escapeHtml(commit.message)}</dd>
      <dt>作者</dt><dd>${escapeHtml(commit.author)}</dd><dt>提交时间</dt><dd>${escapeHtml(commit.date)}</dd>
      <dt>标记分支</dt><dd>${escapeHtml(commit.branch || '未提供分支')}</dd>
      <dt>完整 SHA（示例）</dt><dd><code class="git-full-sha">${escapeHtml(commit.fullHash || '未提供')}</code>
        <button type="button" data-git-action="copy" ${commit.fullHash ? '' : 'disabled'}>复制完整 SHA</button>
        <span id="git-copy-status" role="status"></span></dd>
      <dt>前序提交</dt><dd>${escapeHtml(relation)}。筛选外或未加载的前序不在图中连线。</dd></dl>
  </section>`;
}

/** P07 入口：默认节点图，空态仍可切换形式或恢复示例，不访问真实数据。 */
function renderGitView() {
  const data = getGitViewData();
  const empty = `<div class="git-empty"><h2>暂无 Git 提交记录</h2>
    <p>当前项目或分支尚未生成任何代码提交记录。</p>
    ${AppState.scenario === 'empty' ? '<button type="button" data-git-action="restore">恢复正常示例</button>' : ''}</div>`;
  const body = !data.visible.length ? empty : (AppState.gitViewMode === 'graph' ? renderGitGraph(data.visible) : renderGitTimeList(data.visible));
  return `<section id="git-view" class="git-view" aria-label="Git 提交记录">
    <header class="git-heading"><h1 class="page-title">Git 提交记录 <span class="git-muted" title="纯草案示例数据，不读取真实仓库。">示例</span></h1>${renderGitToolbar(data)}</header>
    ${renderGitDetails(data.selected)}${body}
    <div class="git-pagination"><button type="button" data-git-action="more" ${data.visible.length >= data.filtered.length ? 'disabled' : ''}>
      ${data.visible.length < data.filtered.length ? `加载更多（剩余 ${data.filtered.length - data.visible.length} 条）` : '已展示全部记录'}</button></div>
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

/** 兼容原分支接口，只允许本项目分支；切换后重置分页和详情。 */
function handleGitBranchChange(branch) {
  const data = getGitViewData();
  if (branch !== 'all' && !data.branches.includes(branch)) return;
  AppState.gitBranch = branch;
  AppState.gitLoadMoreCount = 0;
  AppState.gitSelectedHash = null;
  refreshGitView('#git-branch-select');
}

/** 兼容原加载接口，仅扩大现有示例数组切片；没有剩余时不再重绘。 */
function loadMoreGitCommits() {
  const data = getGitViewData();
  if (data.visible.length >= data.filtered.length) return;
  AppState.gitLoadMoreCount += 1;
  refreshGitView('#git-count');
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
  else if (action === 'copy') copyGitSelectedSha();
  else if (action === 'restore') { setScenario('normal'); document.getElementById('git-branch-select')?.focus(); }
}

/** 执行固定动作白名单；提交标识只做当前已展示集合的精确查找。 */
function handleGitAction(action, hash) {
  const data = getGitViewData();
  if (action === 'graph' || action === 'list') {
    AppState.gitViewMode = action;
    refreshGitView('#git-view [data-git-action="' + action + '"]');
    return;
  }
  if (action === 'select') {
    let found = false;
    for (const commit of data.visible) {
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
