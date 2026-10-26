# STA-012 独立重跑

2026-10-24，计划方核对 `frontend/C02`。本地顶端、`origin/frontend/C02` 与 `git ls-remote` 都是 `d73b0925e6bade014108881b0e6f27bcae1335f8`。页面提交 `7ae4d8bb8cc202395827dfe7bbef8e24e72ff5c6`，回填 `d73b092`。计划方未提交的工序节点对齐不在这两次提交里。

在 `D:/myprojecttool-worktrees/C02-UI/design-draft/c02` 执行 `node tools/verify-structure-preview.cjs`。结果 `passed: true`，检查 26 项全部通过，视口测量 18 组，错误 0。工作计划书四项都在其中：阅读页没有原文框，编辑弹窗里是排好的正文，保存后写回 Markdown 并关掉弹窗，已批准版本另存新草案、原件不变。

同一份新代码用后端质量门的函数口径量过。`plan-editor.js` 有 7 项超过协作约定上限：外层函数 399 行，样式函数 107 行，阅读页渲染 94 行且分支 23，打开弹窗 62 行且分支 11，编辑命令分支 18。`plan-editor-checks.cjs` 的检查函数 111 行。这些上限是单函数 60 行、分支 10。因此这次行为重跑通过，还不能写成独立验收通过。不是 U1 通过，也不是新视觉定稿。
