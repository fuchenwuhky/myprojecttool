# R2 独立复核证据

2026-10-25，计划方在 `D:/myprojecttool-worktrees/C02-BE` 对顶端 `a76204d262cefabf3c779a7b798609a5dd66cade` 重跑。行为源码是 `817046b`，其后只有三份交付文档。

| 日志 | 结果 |
|---|---|
| structure.log | 硬性问题 0。文件 274，函数 2677。19 个函数在 41 到 58 行，只是提醒 |
| typecheck.log | 退出码 0 |
| secrets.log | 685 个版本，发现 0 |
| licenses.log | 260 个包，缺文本 0 |
| doc-links.log | 242 个文件，断链 0 |
| unit.log | 38 项通过，0 失败 |
| r2-target.log | 44 项通过，0 失败 |
| integration.log | 256 项，255 通过，0 失败，1 项跳过。跳过的是 Linux 配置读写那一条 |

施工方自述的数字与这次重跑一致。自述不是本次结论。
