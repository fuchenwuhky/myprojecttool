# 网页预览与逐页审计证明（EVD-20261024-001）

| 字段 | 内容 |
|---|---|
| 文档编号 | EVD-20261024-001-C02-BE-PageAudit |
| 对应 COD | COD-20261024-519/520/521/522/523/524/525/526/527/528/529/530/531 |
| 版本与日期 | 2026-10-23 22:1x，Asia/Shanghai |
| 分支 | `backend/C02` |
| 形式 | 文本化证据（命令输出、DOM 转录、库只读查询、哈希），无截图 |

## 1. 网页预览（免安装验收通道）

- 服务：`D:\myprojecttool-local\C02\tools\web-preview.mjs`，端口 8770；
- 机制：静态托管渲染层 + `/rpc` 经 CDP(9222) 转发到运行中的应用，数据与应用同源；
- 探针：

```text
GET /index.html            -> 200
GET /web-bridge.js         -> 200 439
GET /scripts/app.js        -> 200 97055
GET /scripts/live/core/live-data.js -> 200 12609
GET /scripts/live/ui/live-pages.js  -> 200 24400
GET /styles/base.css       -> 200 12542
POST /rpc workbenchSummary -> ok:true, records 2923, pending 2923
```

## 2. 逐页审计（headless Chrome，带页面重载）

审计方法：`D:\myprojecttool-local\C02\tools\page-audit.mjs`（CDP 9333），逐页 `Page.navigate` 带随机 query 强制重载，等待 3.5s 后读取可见文本与区块。

```text
project-select | len=851  | blocks: c02-project-select | visibleEmpty: []
workbench      | len=658  | blocks: c02-workbench-page | visibleEmpty: [] | summary: 真实汇总 / 刷新
nodetree       | len=596  | blocks: c02-nodes-page     | visibleEmpty: []
raw-records    | len=3634 | blocks: c02-records-page-done | visibleEmpty: []
artifacts      | len=8434 | blocks: c02-artifacts-page | visibleEmpty: []
plans          | len=1216 | blocks: c02-plan-page     | visibleEmpty: []
git            | len=4597 | blocks: c02-git-page      | visibleEmpty: []
team           | len=469  | blocks: c02-team-page     | visibleEmpty: []
settings       | len=462  | blocks: c02-settings-page | visibleEmpty: []
```

结论：9 个路由都注入了真实数据区块，且页面不再出现可见的“暂无/尚未”空态（team 的空态由区块如实说明）。

## 3. 本轮修复对应证据

| 问题 | 证据 |
|---|---|
| 首次打开全白 | 修复前 `body.innerText.length=328/359`；修复后 851/865；实现：动态加载脚本后补一次 `renderCurrentView()` |
| 工作台无汇总 | 锚点不存在 `.workbench-header-strip`，改为 `.app-content-viewport` 首个元素；审计后 `c02-workbench-page` 存在 |
| 设置页全空 | 草案设置页无内容；新增 `live-settings.js`，按路由 `settings` 注入真实状态；审计后 `c02-settings-page` 存在 |
| 节点图挤成一行 | 坐标改为 `(180,60)/(420,320)/(700,140)`，连线 `solid/future/branch`；实测 3 卡片、9 条 svg 线段 |
| 有数据仍显示“暂无数据” | `live-empty.js` 只收起标题与紧邻说明；审计 `visibleEmpty: []` |

## 4. 检查

typecheck 通过；单元 38/38；结构 issues 0；doc-links 见提交前记录；secrets 0。
