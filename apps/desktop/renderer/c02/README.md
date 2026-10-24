# C02 渲染层

本目录是 Electron 窗口加载的 C02 页面。生产入口只读取 `window.myprojecttool` 暴露的本地服务接口：
没有项目显示空态，服务不可达显示未连接，不内置、不回退任何示例数据。

- `index.html`：页面骨架、导航与样式/脚本入口。
- `scripts/data/project-store.js`：真实项目视图存储；初始为空。
- `scripts/app/`：状态、导航与 P01～P10 页面渲染。
- `scripts/live/`：本地服务数据引导与真实数据面板。
- `scripts/content-view.js`、`scripts/markdown.js`、`scripts/git-view.js`：共用渲染片段。
- `styles/`：按基础与页面分组拆分的样式；视觉方向沿用已认可草案。
