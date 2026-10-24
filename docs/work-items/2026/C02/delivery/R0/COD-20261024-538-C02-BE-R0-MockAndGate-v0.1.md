# C02 后端 R0 续作交付（COD-20261024-538）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261024-538-C02-BE-R0-MockAndGate |
| 版本与日期 | v0.1，2026-10-24，Asia/Shanghai |
| 分支/基线 | `backend/C02`；父提交 `ad535c960fc1b62438178c28318160f1e6dff8e5`，本次固定源码 `17438667877bab143b29c59e22c5953edfc6fd0f` |
| 依据 | STA-20261024-007（供人工转交）、RWK-20261024-001、RMP-20261024-002、BE CHK v0.5；仍是原范围返工，不是新批准，不进入 R1 |
| 结论 | **STA §2 剩余两项施工完成并提交；R0 仍需计划方独立复核。** 本文件是施工自述，不是独立通过 |
| 证据 | [EVD-20261024-006](EVD-20261024-006-C02-BE-R0-MockAndGate-v0.1.md) |

## 1. 本次完成的两项

1. **生产入口不再加载 mock**：删除 `scripts/data/mock-data.js` 与依赖 `MOCK_PROJECTS` 的旧 `scripts/app.js`；`index.html` 只加载真实服务路径。没有项目时显示空态，服务不可达时显示“未连接本地服务”，不回退示例、演示或伪造的离线数据。
2. **已认可页面结构保持**：P01～P10 的页面骨架、视觉与 P08 原始事实记录页的“全部/待核对”页签、搜索、表格结构保留；数据由 `listProjects`、`nodeTree`、`readGit`、`readPlan`、`projectRoles`、`listObservations` 等真实接口填充。记录页的“归属”在服务未提供工序归属时显示“尚未确认归属”或“未关联工序”，不按任务编号冒充工序。
3. **8 个手写文件进入原质量门**：`policy.json` 的 `prototypeDebt` 跳过名单整体删除；`app.js` 拆分为 `scripts/app/{core,pages}`；`base.css`、`views.css` 按原规则边界拆为 `styles/base/*`、`styles/views/*`（拼接后与原字节 diff 为 0）；`content-view.js`、`git-view.js`、`markdown.js` 重写并补齐函数说明；`mock-data.js` 删除；`git-view.css` 原样保留且本身低于 500 行。没有改扩展名、没有把多行压成一行、没有跳过名单。
4. **来源与许可对齐实际字节**：`apps/desktop/renderer/README.md` 与 `styles/README.md` 改为如实说明“结构与视觉取自已认可草案 @e225baa；CSS 为原字节切分；脚本为重新实现”，不再声称逐字节复制；`THIRD_PARTY_NOTICES.json` 按当前 lockfile 重新生成（新增 `@electron-forge/maker-deb`、`maker-zip` 记录）。

## 2. 守住的部分

授权与主体绑定、文件路径/备份/临时边界、恢复、迁移、接口映射、库侧备份的代码未改写；其回归用例 F01～F10、M01～M06、M07 在新提交上重跑 17/17 通过，完整集成在本次改动后重跑。未新增或放宽任何安全语义。

## 3. 未完成 / 未执行

- R0 独立复核未进行；FX01～FX07 的施工自测栏可据本文件与 EVD 填写，独立复评栏仍空。
- 未操作真实宿主、真实数据库、安装包或前端视觉；未启动 Electron 窗口做人工目检，页面正确性以文本冒烟和既有测试为准。
- 前端 U1/视觉确认与本阶段无关，未改动前端分支。

## 4. 结构与主要配合

- `scripts/app/core/`：页面状态、导航、首屏；`scripts/app/pages/`：P01～P10 渲染。
- `scripts/live/`：读取本地服务、把真实数据写入项目存储并触发重绘；`scripts/live/ui/records/live-records-sync.js` 负责把观察摘要写入 P08。
- `styles/base/`、`styles/views/`：拆分后的样式，入口见 `index.html`。
- `scripts/verification/renderer-smoke.mjs`：文本冒烟，验证空态与真实字段渲染。

编写：本会话 Qoder 桌面智能体（用户 2026-10-24 在本对话指定其担任本项目后端施工方）；工具 Qoder Desktop；模型未取得可核验标识；2026-10-24。
执行者说明：本分支此前施工者为 dsh（声明 `deepseek-flash`，未独立核验）；本次为用户指定后的执行者变更，按实际执行者署名，不代签 dsh，不改写其历史记录。
