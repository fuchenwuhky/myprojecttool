# STA-014 独立重跑

2026-10-25，计划方核对 `frontend/C02`。本地顶端、`origin/frontend/C02` 与 `git ls-remote` 都是 `fb8ea6260375c3cfb3430edd9c4d9aa82b729297`。整改提交 `b31099f`，回填 `fb8ea62`。计划方的工序节点登记 COD-20261024-007 仍未纳入这次提交。人名列按当前最长名字取宽的对齐还在已提交源码里。

结构检查对 `design-draft/c02` 重跑：文件 41，函数 463，硬性问题 0。14 个函数在 41 到 56 行，仍是提醒，不超过 60 行上限。

`node tools/verify-structure-preview.cjs`：`passed: true`，检查 26，视口 18，错误 0。`node u1-compare/verify-u1.cjs`：`passed=true`，检查 13，截图 6。

另跑了 `tools/verify-ui.cjs`。它在原始记录默认列表上寻找「确认归属」按钮时没有找到，脚本中断。待核对页上的确认按钮已由结构预览那一项通过。施工方写的 13 项是 U1 比较套件，不是这份 `verify-ui.cjs`。

这次只说明 STA-014 的代码形状和上述两套检查成立。不是 U1 独立通过，也不是新视觉定稿。
