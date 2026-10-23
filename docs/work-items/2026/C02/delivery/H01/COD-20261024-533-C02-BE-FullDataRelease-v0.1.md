# 全量数据版交付（COD-20261024-533）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261024-533-C02-BE-FullDataRelease |
| 版本与日期 | 2026-10-23 23:5x，Asia/Shanghai |
| 分支 | `backend/C02` |
| 版本 | `0.1.0-internal.10`（网页预览与安装包同源） |
| 结论 | 九页真实数据接入完成，安装包已恢复构建并安装验证 |

## 1. 九页数据（安装版实测，仓库项目）

| 页面 | 数据来源 | 实测 |
|---|---|---|
| 项目选择 | project.list + overview | 2 个项目、当前标记、切换/登记 |
| 工作台 | project.overview | 记录 2923 / 待核对 2923 / 今日 12 / 任务·阶段 1·3 / 角色·任职 1·1 / 来源 0·1 / 周期 1 |
| 工序节点树 | `.c01/nodes.json`（计划阶段派生） | 3 节点：后端聚合接口 / 页面接真实数据 / 数据补登与审计 + 连线 |
| 原始事实记录 | observation.list + kinds + sessions | 已加载 100 / 共 2923；类型 3 项、会话 4 项、加载更多可用 |
| 成品与证据 | docs.index + docs.read | 交付产物 57 / 验收 144 / 计划 9 / 决策 39 / 交接 26 / 路线 104 / 其它 136；点行读正文 |
| 工作计划书 | plan.read（模板渲染） | 计划书列表 1 份 `PLN-20261024-001 v0.1`，右侧正文 Markdown |
| Git 记录 | git.read | 92 分支（main 1 / backend 2 / frontend 1 / c02 设计 1 / codex 87），按分支取提交 |
| 成员与分工 | project.roles | 后端施工 · 在职 1；当前在岗人员显示 dsh / deepseekv4.1flash |
| 系统设置 | getStatus + overview + readSources + listAgentRoots | 服务 PID、协议、Node/Electron、SQLite/模式版本、探针数、来源表、采集根表 |

## 2. 本轮修复

1. 记录页从“只读 50 行”改为带筛选（全部/待核对/今天 + 类型 + 会话）与“加载更多”，总数对齐 2,923；
2. 证据页隐藏残留的“恢复示例”按钮（实测可见按钮 0）；
3. 新增 `scripts/live/ui/records/live-records-page.js`（记录页逻辑）。

## 3. 安装包

| 文件 | SHA-256 |
|---|---|
| Setup.exe（0.1.0-internal.10） | `7D922CFB1A754278FA500B11CB8412D02C806316A9D3D1E7D1365D7A83E166C3` |

安装命令 `Setup.exe --silent`，退出码 0；安装后实测记录页 `已加载 100 / 共 2923 条`，证据页真实清单、无残留按钮。

## 4. 检查

typecheck 通过、单元 38/38、结构 0、doc-links 202/0。
