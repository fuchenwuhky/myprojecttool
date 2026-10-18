/* 本地预览控制器：只改变页面内存、URL 和对话框，不写项目文件或调用后台。 */

W.render = /** 按当前页面和主题重绘内容；新标题可供辅助技术读取。 */
function render() {
  const page = W.pages.find(/** 按当前标识或筛选条件检查输入项，返回匹配结果，不修改输入。 */ function match(item) { return item.id === W.state.page; });
  const views = { overview: W.overview, plan: W.plan, records: W.recordPage, documents: W.documentPage, library: W.library };
  document.body.dataset.theme = W.state.theme;
  document.querySelector('#main').innerHTML = views[W.state.page]();
  document.querySelector('#crumb').textContent = page?.title || '模板与素材';
  document.querySelector('#theme-caption').textContent = `${W.themes[W.state.theme].name} · ${W.themes[W.state.theme].caption}`;
  document.title = `${page?.title || '模板与素材'} · ${W.themes[W.state.theme].name}`;
  document.querySelectorAll('[data-theme-choice]').forEach(/** 根据当前主题更新按钮的 pressed 状态。 */ function setChoice(button) {
    // 主题选择保留 pressed 状态，不能仅用颜色表示。
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === W.state.theme));
  });
  W.renderNavigation();
  const scenario = document.querySelector('#scenario');
  if (scenario) scenario.value = W.state.scenario;
  W.hydrateIcons();
};

W.renderNavigation = /** 固定四页导航，选中状态与路由一致。 */
function renderNavigation() {
  document.querySelector('#navigation').innerHTML = W.pages.map(/** 将固定页面定义渲染为导航链接，标明当前页。 */ function link(page) {
    return `<a href="#${page.id}" class="nav-item" ${W.state.page === page.id ? 'aria-current="page"' : ''}>${W.icon(page.icon)}<span>${page.title}</span>${page.id === 'records' ? '<span class="nav-count">1</span>' : ''}</a>`;
  }).join('');
};

W.hydrateIcons = /** 仅替换带标记的固定图标节点；图标名称由公共白名单处理。 */
function hydrateIcons() {
  document.querySelectorAll('[data-icon]').forEach(/** 将固定图标标记替换为白名单图标结构。 */ function setIcon(node) {
    node.innerHTML = W.icon(node.dataset.icon);
  });
};

W.navigate = /** 切换已知页面并更新 hash；未知路由回到总览，不解释任意脚本。 */
function navigate(page) {
  const known = [...W.pages.map(/** 读取页面定义的 id，供路由白名单使用。 */ function id(item) { return item.id; }), 'library'];
  const dialog = document.querySelector('#detail');
  if (dialog.open) dialog.close();
  W.state.page = known.includes(page) ? page : 'overview';
  location.hash = W.state.page;
  W.render();
  window.scrollTo({ top: 0, behavior: 'instant' });
};

W.openDetail = /** 打开详情原生 dialog；浏览器负责焦点圈定与 Escape，关闭后回到原按钮。 */
function openDetail(title, body) {
  document.querySelector('#detail-title').textContent = title;
  document.querySelector('#detail-body').innerHTML = body;
  const dialog = document.querySelector('#detail');
  if (!dialog.open) dialog.showModal();
};

W.showDetail = /** 根据固定示例标识打开详情，不把预览确认转成持久化写入。 */
function showDetail(id) {
  const record = W.records.find(/** 按传入标识查找固定示例记录。 */ function findRecord(item) { return item.id === id; });
  const doc = W.documents.find(/** 按传入标识查找固定示例文档。 */ function findDocument(item) { return item.id === id; });
  if (record) return W.recordDetail(record);
  if (doc) return W.docDetail(doc, doc.version);
  if (/^t[0-2]$/.test(id)) return W.taskDetail(Number(id.slice(1)));
  W.openDetail('还缺哪些证明', '<p>还没有看到重启后的资料核对结果。</p><div class="notice"><div><strong>本条尚未通过验收</strong><p>补充真实结果后，再交计划方检查。</p></div></div>');
};

W.recordDetail = /** 展示来源和归属字段；演示确认只提示边界，不伪造已保存结果。 */
function recordDetail(record) {
  W.openDetail(record.title, `<p>${record.desc}</p>${W.tag(record.state, record.state === '等你确认' ? 'warn' : '')}
    <dl><div><dt>来自哪里</dt><dd>${record.source} · ${record.kind}</dd></div><div><dt>对应步骤</dt><dd>${record.step}</dd></div><div><dt>记录时间</dt><dd>今天 ${record.time}</dd></div></dl>
    ${record.state === '等你确认' ? '<label class="sample-field">关联到哪一步<select aria-label="选择步骤"><option>桌面安装与本地保存</option><option>项目结构与基础检查</option></select></label><br><button class="button primary" data-demo="已演示确认操作；未连接后台，没有保存真实关联。">确认关联</button>' : '<p class="doc-note">这里展示示例来源，不构成真实采集或验收证明。</p>'}`);
};

W.docDetail = /** 展示文档版本选择，旧版本标明只读；关闭与再开不丢失原始示例。 */
function docDetail(doc, version) {
  const current = version === doc.version;
  const body = `<div class="version-controls"><button class="button small ${current ? 'primary' : ''}" data-doc="${doc.id}" data-version="${doc.version}">${doc.version} 当前</button><button class="button small ${current ? '' : 'primary'}" data-doc="${doc.id}" data-version="v0.1">v0.1 历史</button></div>
    ${current ? '' : '<div class="notice"><div><strong>正在查看以前的版本</strong><p>历史内容只读，不覆盖当前版本。</p></div></div>'}
    <article class="document-preview"><h3>${doc.name}</h3><p>${current ? doc.detail : '这是较早的示例版本，尚未补充安装失败后的处理方法。'}</p><h3>要做什么</h3><p>保留工作步骤和实际结果，便于之后核对。</p><h3>怎样算做好</h3><p>有对应版本、有实际证明，并由指定验收方确认。</p></article><p class="doc-note">文档内容为展示排版的虚构示例。</p>`;
  W.openDetail(doc.name, body);
};

W.taskDetail = /** 展示一个步骤的目标、方法和标准，仍保留提交与验收的差别。 */
function taskDetail(index) {
  const task = W.tasks[index];
  W.openDetail(task.title, `${W.tag(task.state)}<dl><div><dt>当前情况</dt><dd>${task.desc}</dd></div><div><dt>执行者</dt><dd>示例开发方</dd></div></dl><h3>要做什么</h3><p>实现本步骤中已批准的内容，并留下实际操作结果。</p><h3>怎样算做好</h3><p>需要的检查已执行，证明与代码版本对应，再交计划方独立验收。</p>${W.detailButton('d2','查看开发证明')}`);
};

W.toast = /** 显示简短提示；重复调用替换旧定时器，防止新提示过早消失。 */
function toast(message) {
  const node = document.querySelector('#toast');
  clearTimeout(W.toastTimer);
  node.textContent = message;
  node.hidden = false;
  W.toastTimer = setTimeout(/** 隐藏已到时的提示，不改变业务数据。 */ function hideToast() { node.hidden = true; }, 4500);
};

W.showBlock = /** 显示区块源码与使用边界，代码只作为文本呈现，不执行。 */
function showBlock(id) {
  const block = W.blocks.find(/** 按当前标识或筛选条件检查输入项，返回匹配结果，不修改输入。 */ function match(item) { return item.id === id; });
  if (!block) return;
  W.openDetail(block.name, `<p>${block.use}</p><p class="doc-note">复制结构时同时带走本包 styles、assets 和公共组件；点击事件需要接入新项目的真实逻辑。</p><pre class="code-sample">${W.escape(block.html)}</pre>`);
};

W.handleClick = /** 分发页面主动作；委托监听使重绘后的按钮继续工作。 */
function handleClick(event) {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.go) return W.navigate(data.go);
  if (data.detail) return W.showDetail(data.detail);
  if (data.demo) return W.toast(data.demo);
  if (data.block) return W.showBlock(data.block);
  if (data.doc) return W.docDetail(W.documents.find(/** 按当前标识或筛选条件检查输入项，返回匹配结果，不修改输入。 */ function match(doc) { return doc.id === data.doc; }), data.version);
  W.handlePreviewChoice(data);
};

W.handlePreviewChoice = /** 修改预览选项；键只接受 DOM 中的固定白名单，不读取用户任意 HTML。 */
function handlePreviewChoice(data) {
  if (data.themeChoice) W.state.theme = data.themeChoice;
  if (data.libraryTab) W.state.libraryTab = data.libraryTab;
  if (data.recordTab) W.state.recordTab = data.recordTab;
  if (data.category) W.state.category = data.category;
  if ('resetScenario' in data) W.state.scenario = 'normal';
  if ('clearSearch' in data) W.state.query = '';
  if (data.templateTheme) {
    W.state.theme = data.templateTheme;
    return W.navigate(data.templatePage);
  }
  W.render();
};

W.handleChange = /** 响应字段更改；输入搜索只更新表格，其他状态切换重绘。 */
function handleChange(event) {
  if (event.target.id === 'art-toggle') document.body.classList.toggle('no-art', !event.target.checked);
  if (event.target.id === 'scenario') {
    W.state.scenario = event.target.value;
    W.render();
  }
};

W.keepDialogFocus = /** 处理详情中的 Tab；循环有效控件，避免单按钮详情把焦点送出页面。 */
function keepDialogFocus(event) {
  const dialog = document.querySelector('#detail');
  if (event.key !== 'Tab' || !dialog.open) return;
  const controls = [...dialog.querySelectorAll('button:not(:disabled), a[href], input, select, [tabindex="0"]')];
  const first = controls[0];
  const last = controls[controls.length - 1];
  const backwards = event.shiftKey && document.activeElement === first;
  const forwards = !event.shiftKey && document.activeElement === last;
  if (backwards || forwards) {
    event.preventDefault();
    (backwards ? last : first).focus();
  }
};

document.addEventListener('click', W.handleClick);
document.addEventListener('change', W.handleChange);
document.addEventListener('keydown', W.keepDialogFocus);
document.addEventListener('input', /** 读取搜索输入并更新结果区域，保留输入焦点。 */ function searchChanged(event) {
  // 只接受当前预览的搜索框，不把文字注入 HTML 属性。
  if (event.target.id !== 'record-search') return;
  W.state.query = event.target.value;
  W.updateRecords();
});
document.querySelector('#close-detail').addEventListener('click', /** 关闭详情并阻止委托重绘，保留返回焦点。 */ function closeDetail(event) {
  // 阻止委托事件重绘底页，保留 dialog 关闭后的返回焦点。
  event.stopPropagation();
  document.querySelector('#detail').close();
});
window.addEventListener('hashchange', /** 让浏览器历史与页面同步，跳过链接只聚焦主内容。 */ function routeChanged() {
  // 浏览器前进/后退与可见导航保持一致。
  if (location.hash === '#main') return document.querySelector('#main').focus();
  W.navigate(location.hash.slice(1));
});
const initialTheme = new URLSearchParams(location.search).get('theme');
if (Object.hasOwn(W.themes, initialTheme)) W.state.theme = initialTheme;
W.navigate(location.hash.slice(1) || 'overview');
