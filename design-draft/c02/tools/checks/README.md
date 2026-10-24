# 结构预览专项自动核验子模块 (`tools/checks/`)

本目录承载从 `tools/verify-structure-preview.cjs` 与 `tools/verify-ui.cjs` 拆出的专项页面自动核验模块，确保每个脚本文件保持在 500 行以内：

- `structure-chain-checks.cjs`：核验顶栏移除、工序节点树、项目切换、原始事实记录行距与操作对齐、问答清爽布局与成品折叠。
- `plan-editor-checks.cjs`：核验 `STA-20261024-012` 工作计划书阅读预览、大弹窗排版直接编辑与另存草稿链路。
- `ui-visual-checks.cjs`：核验工序图标签几何无交叉重叠、原始记录各列行高基线对齐、侧栏导航与设置页走查。
