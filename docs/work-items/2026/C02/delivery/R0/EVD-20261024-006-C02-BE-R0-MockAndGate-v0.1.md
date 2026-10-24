# C02 后端 R0 续作证明索引（EVD-20261024-006）

| 字段 | 内容 |
|---|---|
| 文档编号 | EVD-20261024-006-C02-BE-R0-MockAndGate |
| 版本与日期 | v0.1，2026-10-24，Asia/Shanghai |
| 对应 | [COD-20261024-538](COD-20261024-538-C02-BE-R0-MockAndGate-v0.1.md) |
| 固定源码 | `17438667877bab143b29c59e22c5953edfc6fd0f`（父 `ad535c9`） |
| 形式 | 纯文本，零截图；时间为 UTC |

## 1. 质量门与测试（均在 `1743866` 上执行，自然退出）

| 时间 | 命令 | 退出码 | 结果 |
|---|---|---|---|
| 09:49:08–09:49:11 | `node scripts/quality/structure.mjs` | 0 | `directories 158, files 247, functions 2272, issues []`；无跳过名单 |
| 09:49:12–09:49:14 | `npm run typecheck` | 0 | 无错误 |
| 09:49:14–09:49:15 | `npm run check:secrets` | 0 | `versions 643, findings []` |
| 09:49:16–09:49:17 | `npm run check:doc-links` | 0 | `files 233, broken 0` |
| 09:49:17–09:49:19 | `npm run check:licenses` | 0 | `packages 260, missingTexts 0, issues []` |
| 09:49:22–09:49:35 | `node --test build/tests/tests/service/docs/rework.test.js` | 0 | 17 项、17 过、0 失败、0 跳过，13s 自然退出（无 `--test-force-exit`） |
| 09:49:35–09:50:26 | `npm run test:unit` | 0 | 38 项、38 过、0 失败、0 跳过 |
| 09:50:30–09:56:42 | `npm run test:integration` | 0 | 214 项、213 过、0 失败、1 跳过（Linux AES 用例在 Windows 跳过），自然退出 |

完整集成本次为新结果，不引用旧 213 项记录。

## 2. 渲染层文本冒烟（09:58:42，退出码 0）

命令：`node scripts/verification/renderer-smoke.mjs`

- `scripts 18, errors []`：按 `index.html` 顺序加载全部脚本，无加载异常。
- 空数据：`renderProjectSelectView`、`renderWorkbenchView`、`renderNodeTreeView`、`renderNodeDetailView`、`renderPlansView`、`renderArtifactsView`、`renderRawRecordsView`、`renderTeamView`、`renderSettingsView`、`renderGitView` 全部返回空态文本。
- 真实形状数据（经 `c02ToProjectRow`/`c02DraftNodes`/`c02DraftRecords`/`c02DraftCommits` 映射后写入项目存储）：记录页显示“写入计划书”“待核对归属 (1)”“全部记录 (2)”“尚未确认归属”；工作台显示节点“实现接口”与角色“后端”；Git 页显示提交“增加接口”；设置页显示扫描结果“1 项待核对”与“未提供采集状态”，全部为 `true`。

该冒烟只验证脚本加载与字符串渲染，不启动窗口、不连接本地服务，不替代真实界面验收。

## 3. 字节与来源核对

- `git show ad535c9:apps/desktop/renderer/c02/styles/base.css | diff -` 与 `cat styles/base/tokens.css shell.css chrome.css` 对比：退出码 0，差异 0 行（09:58:41）。
- 同上对 `views.css` 与 `styles/views/select-workbench.css node-tree.css plans-records.css team-settings.css tree-empty.css`：退出码 0，差异 0 行。
- 删除：`scripts/data/mock-data.js`、`scripts/app.js`；新增 `scripts/data/project-store.js` 与 `scripts/app/**`。
- `policy.json` 删除 42 行 `prototypeDebt`；其余阈值未改。

## 4. 同步与现场

- 提交后执行 `git fetch origin backend/C02`：远端仍为 `ad535c9`。
- `git push origin backend/C02`：`ad535c9..1743866`，推送后 `git rev-parse origin/backend/C02` = `17438667877bab143b29c59e22c5953edfc6fd0f`。
- 工作树在推送前干净；未改写 `b104ea1`、`46310b9`、`ad535c9`。

## 5. 未执行 / 未证明

- 计划方独立复核、ACC、R0 关闭：未执行；FX 独立复评栏保持空白。
- 真实宿主、真实数据库、安装包、前端视觉与 Electron 窗口目检：未执行。
- 本文件与 COD 的首次入库提交为 `c0f62be8371498a53d4e8dca0fa482534f07bad7`（父 `1743866`），已推送并与 `origin/backend/C02` 一致；后续修订见 `git log`。

编写：本会话 Qoder 桌面智能体（用户 2026-10-24 指定其后端施工任职）；工具 Qoder Desktop；模型未取得可核验标识；2026-10-24。此件为施工自测证明，不是独立验收。
