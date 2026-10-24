# 视图渲染实现模块 (`scripts/views/`)

本目录承载由原 `app.js` 拆分出的各个具体页面视图渲染函数，单文件严格控制在 500 行以内：

- `workbench-view.js`：项目选择专页（P01）与工作台主面板（P02）。
- `nodetree-view.js`：工序节点树（P03）视图、树身渲染与抽屉卡片。
- `nodedetail-view.js`：工序节点详情专页（P04）与交付成果面板。
- `records-artifacts-view.js`：原始事实记录（P08）与成品和证据（P06）视图。
- `team-settings-view.js`：成员与分工（P09）与系统设置（P10）视图。
