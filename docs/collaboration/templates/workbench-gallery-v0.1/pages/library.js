W.library = /** 返回模板库入口与对应标签；统计只描述本包实际有的素材。 */
function library() {
  const tabs = [['pages','12 个页面组合'],['blocks','24 个区块'],['icons','32 个图标'],['assets','贴图与字体'],['references','参考资料']];
  const buttons = tabs.map(/** 将固定素材分类生成切换按钮。 */ function tab(item) {
    // 模板标签只切换本地内容，不请求第三方服务。
    return `<button data-library-tab="${item[0]}" class="${W.state.libraryTab === item[0] ? 'active' : ''}">${item[1]}</button>`;
  }).join('');
  const content = { pages: W.pageLibrary, blocks: W.blockLibrary, icons: W.iconLibrary, assets: W.assetLibrary, references: W.referenceLibrary };
  return `${W.heading('模板与素材', '按用途挑选，整套保持一致。', '<button class="button" data-go="overview">返回工作台</button>')}
    <div class="segmented library-tabs">${buttons}</div><div class="library-content">${content[W.state.libraryTab]()}</div>`;
};

W.pageLibrary = /** 展示三套风格各四个页面的直接入口，采用同一示例内容供比较。 */
function pageLibrary() {
  return Object.entries(W.themes).map(/** 按主题生成四个页面入口与使用说明。 */ function themeSection(entry) {
    const [id, theme] = entry;
    const pages = W.pages.map(/** 按页面和当前主题生成真实截图入口。 */ function pageTile(page) {
      return `<button class="page-tile" data-template-theme="${id}" data-template-page="${page.id}"><img class="page-thumbnail" src="evidence/screenshots/${id}-${page.id}.png" alt="${theme.name}的${page.title}实际页面" loading="lazy">
        <h3>${page.title}</h3><p>${page.job}</p><span class="text-button">打开完整页面 ${W.icon('arrow-up-right')}</span></button>`;
    }).join('');
    return `<section class="theme-family"><div class="section-heading"><h2>${theme.name}</h2><small>${theme.use}</small></div><p>${theme.detail}</p><div class="page-grid">${pages}</div></section>`;
  }).join('');
};

W.blockLibrary = /** 显示真实区块样例和用途；类别筛选不删除已有配置。 */
function blockLibrary() {
  const groups = ['全部','导航','工作','记录','文档','输入','状态'];
  const filters = groups.map(/** 生成区块分类按钮，并标记当前分类。 */ function groupButton(group) {
    return `<button class="button small ${W.state.category === group ? 'primary' : ''}" data-category="${group}">${group}</button>`;
  }).join('');
  const cards = W.blocks.filter(/** 检查区块是否属于当前选择的分类。 */ function inGroup(block) {
    return W.state.category === '全部' || block.group === W.state.category;
  }).map(/** 渲染区块样例、用途和代码查看入口。 */ function blockCard(block) {
    return `<article class="block-card"><header><h3>${block.name}</h3><span>${block.group}</span></header><div class="block-preview">${block.html}</div><footer><p>${block.use}</p><button class="text-button" data-block="${block.id}">查看代码与用法 ${W.icon('arrow-up-right')}</button></footer></article>`;
  }).join('');
  return `<div class="chip-row filter-row" aria-label="区块类别">${filters}</div><div class="block-grid">${cards}</div>`;
};

W.iconLibrary = /** 展示已下载的 Lucide 图标；点击可打开本地 SVG，许可随包提供。 */
function iconLibrary() {
  const icons = W.icons.map(/** 渲染本地 SVG 及中文含义，不请求外部资源。 */ function iconTile(item) {
    return `<a class="icon-tile" href="assets/icons/${item[0]}.svg" target="_blank" rel="noopener">${W.icon(item[0])}<strong>${item[1]}</strong><small>${item[0]}</small></a>`;
  }).join('');
  return `<div class="library-intro"><h2>同一套线条，同一种表达</h2><p>Lucide · 24 × 24 原始画布。常用 18 或 20 像素，图标旁始终保留动作文字。点击查看本地 SVG。</p></div><div class="icon-grid">${icons}</div>`;
};

W.assetLibrary = /** 显示三张生成贴图和中文字体样张；非图标页面才使用小幅插图。 */
function assetLibrary() {
  const images = [['planning','工作计划','当前步骤、初次引导'],['evidence','文档与证明','文档入口、证明封面'],['connection','工具关联','空状态、连接引导']];
  const cards = images.map(/** 渲染透明插图预览和原文件下载入口。 */ function imageCard(item) {
    return `<article class="asset-card"><a href="assets/images/${item[0]}.png" target="_blank" rel="noopener">${W.art(item[0])}</a><h3>${item[1]}</h3><p>${item[2]}</p><a class="text-button" download href="assets/images/${item[0]}.png">保存透明 PNG ${W.icon('download')}</a></article>`;
  }).join('');
  return `<div class="library-intro"><h2>少量贴图，帮助认出内容</h2><p>3 张独立生成的透明底素材。建议使用 120–200 像素；高密度列表不放贴图，顶部可随时关闭。</p></div>
    <div class="asset-grid">${cards}</div><section class="type-board section"><h2>字体与阅读层级</h2><div class="type-sample sans"><span>正文与日常标题 · 黑体</span><h3>现在做到哪一步了？</h3><p>完成这一小步，再开始下一步。保持文字清楚，不让装饰挡住内容。</p></div>
    <div class="type-sample serif"><span>书页方案标题 · 宋体</span><h3>把工作的来龙去脉，慢慢看清。</h3><p>只用于少量标题，正文、状态和控件仍用黑体。</p></div><div class="type-sample"><span>时间与编号 · 等宽字体</span><h3 class="mono">14:32:08 &nbsp; C01 / 02 &nbsp; v0.3</h3><p>本地 Noto 衍生子集仅覆盖本包文案，新增文字自动回退系统字体。正式产品需要全字库或分包方案。</p></div></section>`;
};

W.referenceLibrary = /** 列出研究来源和采用边界；外部链接由用户主动打开。 */
function referenceLibrary() {
  const refs = [
    ['Fluent 2','字体层级、对齐和 Windows 阅读习惯','https://fluent2.microsoft.design/typography'],
    ['Fluent 布局','稳定导航、视觉分组和间距','https://fluent2.microsoft.design/layout'],
    ['Carbon 空状态','清楚说明原因和下一步，插图可选','https://www.carbondesignsystem.com/building-blocks/core/patterns/empty-states'],
    ['Carbon 设计系统','查阅数据列表和复杂状态的组织方式','https://github.com/carbon-design-system/carbon'],
    ['Lucide','本包实际采用的 32 个单色 SVG 图标','https://github.com/lucide-icons/lucide'],
    ['Fluent System Icons','备选图标，不与本包混用','https://github.com/microsoft/fluentui-system-icons'],
    ['Phosphor Icons','备选图标，不与本包混用','https://github.com/phosphor-icons/core'],
    ['Noto Sans SC','本包正文黑体的上游字体与许可','https://github.com/google/fonts/tree/main/ofl/notosanssc'],
    ['Noto Serif SC','书页方案标题字体的上游与许可','https://github.com/google/fonts/tree/main/ofl/notoserifsc'],
    ['shadcn/ui','参考组件的组织方式；本包未引入其依赖','https://github.com/shadcn-ui/ui'],
    ['Radix Primitives','参考可访问组件的职责划分','https://github.com/radix-ui/primitives'],
    ['基础模板 v1.0','本项目上次认可的布局与文字规则；查看留存截图','assets/reference/baseline.jpg']
  ];
  return `<div class="library-intro"><h2>有来源，也有自己的取舍</h2><p>这些是已筛选的参考入口，不等于下载了整套外部模板。实际源码、图标、字体和贴图的来源见本目录说明。</p></div><div class="reference-list">${refs.map(/** 将来源和采用边界渲染为主动打开的链接。 */ function reference(item) {
    return `<a href="${item[2]}" target="_blank" rel="noopener"><span><strong>${item[0]}</strong><small>${item[1]}</small></span>${W.icon('arrow-up-right')}</a>`;
  }).join('')}</div>`;
};
