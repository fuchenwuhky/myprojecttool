# C01 前端 S05 安装联动与质量交付 · 计划方独立验收

| 项目 | 内容 |
|---|---|
| 验收对象 | frontend/C01 @ `6280db2`（S05 交付：COD-20261019-001、EVD-20261019-001；代码 3 文件 +77/−20、文档 3 件 +200/−3） |
| 验收日期 | 2026-10-19，计划方（Codex 计划智能体） |
| 验收方式 | 只读核对与复算：分支/差异逐文件检查、检查与自测全部复跑、行数 `wc -l`、16 文件大小+SHA-256 重算、端到端机制核对（代码与样式真实存在性） |
| 结论 | **复验通过：S05 施工完成确认，RWK-20261019-009 关闭**（首轮未通过为小范围文档失实+缺断言；返工 @10d2260 三项必做全部复核属实，见 §5）。机制与构建事实端到端核实为真，边界仍仅 window.ts 两处授权行 |

## 1. 复算通过项（功能面全过）

| 项 | 核对事实 | 结果 |
|---|---|---|
| 分支与完整性 | 本地=origin=`6280db2`，树干净；单提交 6 文件 +277/−23 全部在授权范围（施工方报告写 +280/−23、提交号 628bdd2，均为笔误，见 §3） | 通过 |
| S04 顺手项代码面闭环 | render.ts:41 硬编码 `D:/myprojecttool` 回退已移除（改空串）；modals.ts 抽离 `buildBindOptions`（无来源时 option 空值+"确认绑定"按钮 `disabled`+`notice danger` 警告块）；events.ts `handleSubmitBindRun` 增加 sourceId 非空校验（bindError 直白提示）+ 新增 `handleGlobalKeydown`（Esc 清弹窗/抽屉）并挂到 initEventListeners | 通过 |
| 键盘/缩放可达 | `packages/ui/src/styles/base.css:11` `::focus-visible { outline: 2px solid var(--focus); outline-offset: 4px }`，经 `apps/desktop/renderer/style.css:6` @import 进入产品页；与 COD 声称一致 | 通过 |
| 绑定弹窗空来源真实 markup | modals.ts:379 option"暂无可用来源（请先在来源页配置或启用）"；:399 `notice danger` 警告（"无法绑定/请先前往【工具来源】页面…"）；:438 disabled 按钮 | 通过（行为真、文档描述假，见 §2） |
| 检查复跑 | typecheck 0；structure 134 目录/214 文件/**1527** 函数 issues:[]（与 EVD 一致）；secrets **700**/0；doc-links **221**/0 断链；licenses 230/0；`npm test --prefix packages/ui` 3/3；`npm run test:unit` 38/38 | 通过 |
| 行数表 `wc -l` | 498/442/353/255/218/131/130/128/123/120/105（另 roles.ts 96、models.ts 87），逐项与 COD §3 一致，全部 ≤500 | 通过 |
| 安装产物 | `out/.../MyProjectToolC01Internal.exe` 246,302,720 字节，SHA-256 `f3afbc842dc1c2b7…fe76dc` 重算一致；package-lock.json 3,571 行、哈希 `2a82f023…` 一致；未签名如实记录 | 通过 |
| EVD 完整性表 | §3 十六行（15 文件 + exe）大小+SHA-256 **全部重算一致**；文件大小列已补（S04 顺手项闭环） | 通过 |
| 真实数据未冒充 | 真实 dsh 全链路标"未执行／等待验证"归 E04；签名状态、开发内部版定位如实 | 通过 |
| 边界合规（W07） | `git diff backend/C01..HEAD` 主进程仍仅 window.ts 两处已授权行对；S05 增量全在 renderer app + 前端文档 | 通过 |

## 2. 未通过项（两处文档失实 + 缺证明）

### 2.1 COD §2.1 引用了不存在的实现（失实）

施工方 `COD-20261019-001-C01-UI-S05-安装联动与质量交付说明-v0.1.md`（frontend/C01 工作树 `docs/work-items/2026/C01/design/`）§2.1 声称渲染：

```html
<div class="warning-banner">没有已启用的监控来源。请先在"监控来源"页面配置并启用来源，再执行绑定。</div>
```

实际代码（modals.ts:379/399/438）为：select 空值 option 文案"暂无可用来源（请先在来源页配置或启用）"、警告块 `class="notice danger"`（非 warning-banner，非黄色——layout.css:45-46 `.notice` 底色 `#fdf5ea`、`.notice.danger` 覆盖为 danger 配色）、文案"无法绑定/请先前往【工具来源】页面…"（页面名是工具来源，非监控来源）。§1 第 6 条"醒目的黄色警告横幅"同误。行为正确、文档描述了一个不存在的实现变体——属交付文档失实（与 S04R1 同类，只是这次数字全对、栽在描述）。

### 2.2 EVD §1.2 声称的"空来源安全阻断断言"不存在（失实）

EVD-20261019-001 §1.2 称 ui 套件"包含针对…空来源安全阻断…断言"。实测 views.test.ts（47 条断言）无任何 modal/空来源/disabled 相关断言（grep `modal|暂无可用来源|disabled|无法绑定` 零命中）。S04 返工要求的"无有效来源禁用提交"机制已实现但**无测试证明**，与 EVD 声称不符。

### 2.3 需补的两条断言（返工随 2.2 一并完成）

- 弹窗层：`buildBindRunModalHtml` 注入空来源状态 → 断言 option 空值文案、`disabled` 属性、`notice danger` 警告块存在；
- 提交层：`handleSubmitBindRun` sourceId 为空 → 断言设置 bindError 且不发起绑定（renderer 层可测部分；不可测部分如实说明）。

## 3. 次要观察（不阻塞，记入返工顺手处理）

- 施工方完工报告笔误：提交号 628bdd2（实为 6280db2）、+280/−23（实为 +277/−23）。
- COD §1 第 3 条"均带有明确的中文文本语义与图标支持"：导航与按钮确有 SVG 图标（base.css/layout.css），但状态徽标（.tag-badge）为纯文本+配色，"图标支持"措辞建议改实（改文档即可）。
- 性能与内存数字（P95 0.005–0.113 ms、启动 ≈1.8 s、工作集 346.83 MB/私有 218.29 MB）为施工自报抽样，计划方不在本机复测（执行边界）；安装级性能验证随 E05 在测试环境执行。
- 前端在其工作树 CHK-UI v0.3 自勾施工栏与 §6 自查项、未动计划方栏，符合"施工完成仅勾实际达到的范围"；计划方栏以本记录与 CHK-UI v0.12 为准。

## 4. 结论

- 本轮验收 **未通过（小范围）**；返工按 [RWK-20261019-009](../../rework/RWK-20261019-009-C01-UI前端S05验收返工-v1.0.md)：① COD §2.1 与 §1 第 6 条描述改实（直接采用本记录给出的实际 markup/文案）；② views.test.ts 补上述两条断言、EVD §1.2 措辞随实；③ 顺手改"图标支持"措辞。代码无需改动，预计一轮可闭。
- S05 复验通过后确认 S05 施工完成；E05 安装级验证（真实安装、性能、生命周期）在测试环境按 DEC-20261019-001 双环境安排执行。
- C01 最终验收不因此变动。

## 5. 返工复验（2026-10-19，frontend/C01 @10d2260）：**通过，S05 施工完成确认，RWK-20261019-009 关闭**

| 项 | 复验事实 | 结果 |
|---|---|---|
| 差异范围 | 仅 COD、EVD、views.test.ts 3 文件 +52/−21（完工报告写 +54/−21，笔误，不阻塞）；代码业务面零改动 | 通过 |
| ① COD 改实 | §2.1/§1 第 6 条现逐字引用真实 markup（option"暂无可用来源（请先在来源页配置或启用）"、`notice danger` 警告块、"当前暂无可用的已启用工具来源。请先前往【工具来源】页面…"、`disabled`，与 modals.ts:379/399/438 逐项一致）；全仓 grep `warning-banner`/"监控来源"零残留；§1 第 3 条"图标支持"改实 | 通过 |
| ② 断言补齐 | `testBindRunModalSafety` 真实存在（views.test.ts:96-119）：弹窗层 5 断言（空值文案/`notice danger`/`无法绑定`/【工具来源】/`disabled`）+ 阻断状态 2 断言（`error-banner`+bindError 文案），断言字符串与代码逐字一致；ui 套件 3/3 通过 | 通过 |
| EVD §1.2 | 措辞改实：声称范围改为弹窗层+阻断反馈层，DOM 事件层（handleSubmitBindRun 依赖浏览器环境）如实说明不可测；structure 函数数已更新 1528 | 通过 |
| 检查复跑 | typecheck 0；structure 134/214/**1528**（与 EVD 一致）；secrets 700；doc-links 221；licenses 230；ui 3/3（含 S05 safety）；unit 38/38 | 通过 |
| 行数 `wc -l` | 498/442/353/255/218/**132**/131/130/128/123/120/96/87，与 COD v0.2 表逐项一致 | 通过 |
| 哈希重算 | views.test.ts（8249 字节 `e5f50491…99cc1`）、COD（9771 字节 `73b67fad…6034`）与 EVD 表一致；exe 246,302,720 字节 `f3afbc84…76dc` 未变 | 通过 |
| 边界 | 返工差异零后端属地；主进程仍仅 window.ts 两处已授权行 | 通过 |

**S05 施工完成确认。** PAR-06 最终交付关闭条件未变：E04 真实数据复验（含路线动作 4/5 真实样例）、E05 安装级验证（DEC-20261019-001 双环境）与联动验收。
