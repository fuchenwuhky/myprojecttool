# 真实浏览器前后端联调

用本机 Chrome／Edge 的无头实例打开[本地浏览器测试壳](../README.md)，按页面上的真实入口逐页点击，
再走写入、冲突、另存、取消、项目切换、整页刷新、停服恢复与权限拒绝等流程。页面读的是**真实本地服务**
与**隔离合成库**，不做任何示例数据兜底，也不放行测试绕行入口。

截图与机器可读证据都写到仓库外的证据目录，Git 里只留文本索引（见 COD/EVD）。

## 1. 前置

1. 已构建 `build/tests/`（测试壳与服务同源前置）。
2. 已用生成器造好带标记的合成测试根（见 [data/README.md](../data/README.md)）。
3. 本机有 Chrome 或 Edge；要用别的 Chromium 内核浏览器时设 `C02_BROWSER_PATH` 指向可执行文件，
   找不到浏览器时脚本报 `BROWSER_NOT_FOUND` 并失败退出，不静默跳过联调。

## 2. 一条命令跑完

在**仓库根**执行（脚本自己起壳、跑完自己停壳）：

```bash
node scripts/verification/web/browser/run.mjs
```

默认值：测试根 `D:/tmp-c02-data`、壳端口 `8795`、证据目录 `D:/tmp-c02-browser-evidence`、视口 `1280×900`。

联调脚本自己起的壳用 **8795**，与手工起停时的默认 **8791** 分开：人工窗口开着 8791 时联调照样能跑，
两边不会抢端口；两个端口都只监听 `127.0.0.1`，页面地址一律以 `report.json.shell.url` 为准。

```bash
# 换目录或端口；参数未知时直接失败，不套默认值误跑
node scripts/verification/web/browser/run.mjs --workspace D:/tmp-c02-data --port 8795 \
  --evidence D:/tmp-c02-browser-evidence --width 1280 --height 900
```

退出码：0 全部页面检查与流程走完；1 中途失败（`report.json` 的 `failure` 写明稳定编号与栈顶四行）。
进程收尾即使失败也会停壳并写报告；脚本会先删同名证据目录再重建，所以证据目录不要放别的东西。

单独起停测试壳做人工点击时，命令见[测试壳 README](../README.md) 第 2 节。

## 3. 浏览器与端口

| 项 | 实际值（2026-10-29 本次联调） |
|---|---|
| 浏览器 | `C:/Program Files/Google/Chrome/Application/chrome.exe` |
| 版本 | `Chrome/156.0.8078.49`，CDP 协议 `1.3` |
| 视口 | 1280×900，无头新窗口（`--headless=new`） |
| 调试端口 | `--remote-debugging-port=0`，由浏览器选定，只走 `127.0.0.1` |
| 页面地址 | `http://127.0.0.1:8795/`（以 `report.json.shell.url` 为准） |

用户目录是 `%TEMP%` 下的临时目录，跑完即删；不读也不写用户日常浏览器的配置和历史。

## 4. 报告结构

`<证据目录>/report.json` 是唯一结果入口，字段：

| 字段 | 内容 |
|---|---|
| `shell` / `browser` / `viewport` | 壳的 pid／端口／地址／数据目录／项目根、浏览器可执行文件与版本、视口 |
| `databaseBefore` / `databaseAfterFlows` / `databaseAfter` | 只读打开隔离库取的三次计数（`user_version`、任务、事件、未知时间、问答、未答复、文档版本、审计、项目） |
| `bootMs` | 从导航到项目选择页就绪的冷启动耗时 |
| `pages[]` | 十个页面组：`openMs`、页面事实 `facts`、逐条检查 `checks`、截图名、`allOk` |
| `flows` | 写入类流程：目标、保存结果、读回事实、冲突、恢复暴露、备份清单、耗时 `ms` |
| `switchProject` | 切换前后的卡片、两边的项目行事实 |
| `outage` | 停壳输出、离线页提示、重启 pid、重试回到 `normal` 的耗时、数据自我恢复的观察结果与重试前后状态 |
| `diagnostics` | 控制台与网络错误原文，以及按「类型 状态 地址」聚合的请求计数 |
| `evidenceFiles[]` | 每个截图的相对路径、字节数、sha256 |
| `finishedAt` / `failure` | 结束时间；失败时的编号与栈顶 |

截图命名固定：`01-project-select`～`10-settings`、`11`～`14` 为文档编辑流程、`15-switch-alt-project`、
`16-service-offline`、`17-service-recovered`。

## 5. 覆盖范围

页面组（每组都读页面文字／DOM 事实，且要求 `window.__c02SliceErrors` 为空）：

| 页面组 | 核对要点 |
|---|---|
| 项目选择 | 卡片数量、名称与目录、当前项目标记 |
| 工作台 | 「要你处理」「各处进展」两处分区、条目数、可点条目 |
| 工序节点树 | 节点图与阶段标签、时间范围下拉、节点详情可见 |
| 原始记录 | 表头、行数、时间范围与待核对口径 |
| 消息与业务问答 | 问答列表、未答复计数与筛选 |
| 档案馆（计划与文档） | 二十类分类、长期文档与按日文档分区、日历 |
| 成品与证据 | 成品表、证据条目、哈希与筛选、空态 |
| Git 提交记录 | 分支下拉多于一项、提交行、「已加载」分页计数 |
| 成员与分工 | 在职角色卡、每卡详情、历史任职 |
| 系统设置 | 来源启用状态、能力位、扫描台账 |

流程（都点页面真实入口，写入后按服务读回核对，不看界面提示）：

| 流程 | 做什么 | 期望 |
|---|---|---|
| `planEdit` | 打开文档、追加段落、点保存 | 成功则以读回内容含标记为准 |
| `planConflict` | 先改一次再用旧摘要保存 | `CONFLICT_VERSION` |
| `planDraft` | 另存为新草稿 | 新路径存在、原文档不变 |
| `planCancel` | 编辑后点取消 | 内容与版本号都不变 |
| `permission` | 写 `package.json`（不带修订号）、读 `../../package.json`、读 `.git/config`、写 `.c02/denied.md`（带修订号与基线） | 四条都按拒绝记录；后两条应命中范围拒绝 `SCOPE_DENIED` |
| `planSaveProbe` | 同一座桥补上修订号再保存；再用错摘要保存；查 `restoreDoc` 是否暴露 | 保存成功且标记读回；错摘要 `CONFLICT_VERSION`；`restore` 未暴露 |
| `refreshRecovery` | 整页重载后直接读同一份文档 | 标记仍在、修订号不丢 |
| `switchProject` | 回项目选择、按编号进第二个项目再切回 | 两边节点／文档数互不顶替，卡片当前标记随切换移动 |
| `outage` | 停壳 → 看离线提示 → 重启 → 点「重试连接」 | 离线提示出现；重试后 `scenario` 回到 `normal`，再在观察窗内看数据是否自己回来（记录耗时，不回来自动导航） |

本轮实测：`planEdit`、`planConflict`、`planDraft` 三个页面级保存都被 F1 的 `INVALID_INPUT` 拦在到达
冲突判定与另存分支之前（文档未变、草稿未生成）；冲突真正测到的是 `planSaveProbe`，
它用同一座桥补上修订号。权限流程里前两条同样先被输入校验拦下，范围拒绝由后两条覆盖。

## 6. 本次查出的产品问题（如实记录，不在本轮修）

- **F1 页面保存计划书不可用**：`apps/desktop/preload/bridge.ts` 的 `saveDoc` 与渲染层 `savePlanDocument`
  都不传修订号，而 `packages/service/docs/save.ts` 的 `readPinnedRevision` 在
  `expectedRevision === undefined` 时直接 `INVALID_INPUT`。所以页面点保存必定失败；
  `planSaveProbe` 用同一座桥补上修订号即可成功，证明是参数缺口而不是服务拒绝。
  修它要动预加载层与渲染层写入路径，超出本轮「测试入口 + 联调」交接范围。
- **F2 文档恢复未暴露**：`window.myprojecttool` 上没有 `restoreDoc`（`typeof` 为 `undefined`），
  「恢复备份」在本轮记为**未覆盖**，不能算通过。

## 7. 其它如实记录

- 控制台只有 `favicon.ico` 404（测试壳不提供图标），以及停壳时预期的 `net::ERR_CONNECTION_REFUSED`。
- 工作台首屏是「要你处理／各处进展」的首页看板，不是角色泳道看板；本页按实际渲染核对，没按旧描述判失败。
- 原始记录页显示来源 UUID，并注明「列表按最近接收载入 100 条；库内待核对归属共 1260 条」——只加载最近 100 条，
  不是全量；十万条事件下这一页的翻页与虚拟滚动仍未覆盖。
- 档案馆里生成的文档都显示「未登记版本」，只有走过保存流程的文档才有版本号。
- 第二个合成项目没有任务（合同接口只能给最早项目的周期建任务），切换后首页显示「这个项目还没有任务」，
  这是造数限制，不是页面缺陷。
- 应用内通知、原生目录选择等依赖 Electron 的能力在浏览器里按「不适用」记录，不参与判定。

## 8. 相关文件

| 文件 | 作用 |
|---|---|
| `run.mjs` | 联调入口：参数、起停壳、页面与流程编排、报告与截图登记 |
| `pages.mjs` | 十个页面组的打开方式、就绪条件、事实取值与逐条期望 |
| `flows.mjs` | 写入、冲突、另存、取消、权限、切换、刷新、离线与重试流程 |
| `cdp.mjs` | 无第三方依赖的 CDP 客户端：找浏览器、启动、求值、等待、截图、诊断采集 |
