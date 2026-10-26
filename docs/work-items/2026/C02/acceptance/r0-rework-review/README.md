# C02 后端 R0 返工独立复核证据

| 字段 | 内容 |
|---|---|
| 结论 | 见 [ACC-20261024-002](../ACC-20261024-002-C02-BE-R0返工独立复核-v1.0.md)。**返工复核通过。** |
| 受审 | `backend/C02` 顶端 `ba0f70a4df6544c910883eb040b67a49bae7dde4`。行为源码 `17438667877bab143b29c59e22c5953edfc6fd0f`，其后只有交付说明和渲染冒烟脚本 |
| 执行 | 计划方本会话；工具 Cursor；模型 Grok 4.7（会话声明，未独立核验）；Node v24.14.0；2026-10-24 |
| 范围 | 在 `D:/myprojecttool-worktrees/C02-BE` 重跑。未启动 Electron，未操作真实宿主、真实库或安装 |

| 日志 | 结果 |
|---|---|
| [structure.log](structure.log) | 158 目录、248 文件、2294 函数，`issues []`。有函数行数目标提示，没有超过 60 行的硬失败 |
| [typecheck.log](typecheck.log) | 退出码 0 |
| [secrets.log](secrets.log) | 646 个版本，`findings []` |
| [doc-links.log](doc-links.log) | 235 个文件，断链 0 |
| [licenses.log](licenses.log) | 260 个包，缺文本 0 |
| [unit.log](unit.log) | 38 项、38 过、0 失败、0 跳过，约 42 秒 |
| [rework.log](rework.log) | F01～F10、M01～M07 共 17 项全过，0 跳过，约 10 秒，无强制退出 |
| [integration.log](integration.log) | 214 项、213 过、0 失败、1 项跳过，约 358 秒，无强制退出。跳过的是 Linux AES 路径。服务重启用例通过 |
| [renderer-smoke.log](renderer-smoke.log) | 18 个脚本，10 个页面空态通过，真实形状数据检查通过，退出码 0 |

这些数字是本会话在 `ba0f70a` 上的结果。施工方 EVD-006 写的是 `1743866` 上的自测，文件数和函数数少了后来补上的冒烟脚本，不以那份自测代替本目录。
