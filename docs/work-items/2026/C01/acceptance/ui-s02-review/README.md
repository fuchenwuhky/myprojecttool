# C01 前端 S02 桌面渲染入口与真实桥接接入 · 计划方独立验收

| 项目 | 内容 |
|---|---|
| 验收对象 | frontend/C01 @ `3639977d54283eaa287998b201e560b96f921684`（含合并基线 `c461d39`、A 版风格系列 `85a8f7e`～`df031ff`、S02 接入 `3639977`；前端交付 COD-20261018-001、EVD-20261018-001）；返工复核固定 @ `883d30775a7230ba66bd60f8f9957fbf09e6ae00` |
| 验收日期 | 2026-10-18，计划方（Codex 计划智能体）；A 版视觉项 2026-10-18 18:59 经用户决定解除（[DEC-20261018-007](../../../../../decisions/DEC-20261018-007-C01界面风格选定A版-v1.0.md)）；返工复核同日 |
| 验收方式 | 只读核对与复算：分支/差异逐文件检查、检查与自测全部复跑、交付文档逐句对照实际代码 |
| 结论 | **通过（返工关闭）**：首轮未通过的两项均已清——① 文档失实经 883d307 全部更正（第 2 节逐项复核属实）；② A 版视觉经用户 18:59 决定采用（DEC-20261018-007）并已在交付文档对齐。**S02 施工完成确认**。代码本体与边界合规复算全部通过 |

## 1. 复算通过项

| 项 | 前端自报 | 计划方复算 | 结果 |
|---|---|---|---|
| 分支与远端 | 本地=origin、树干净 | 一致 | 通过 |
| 固定基线合并 | 合并 e42c0a7 | 合并提交 c461d39 在位 | 通过 |
| 边界合规（W07） | 只动授权范围 | `git diff e42c0a7..HEAD`：后端属地区域（service/contracts/collectors/preload/scripts/tests/diagnostic）零改动；`window.ts` 仅页路径+标题两处；`forge.config.mjs` 仅新增 product 渲染入口（makers/版本/插件清单未动） | 通过 |
| typecheck | 0 错误 | 复跑 0 错误 | 通过 |
| check:structure | issues:[] | 复跑 issues:[]；18 条 function-target 警告（目标 40 行，上限 60），其中前端自有 3 处 46～52 行 | 通过（附警告） |
| check:secrets / doc-links / licenses | 0 发现 / 0 断链 / 0 缺失 | 复跑一致 | 通过 |
| packages/ui 自测 | 3/3 通过 | 复跑 3/3 通过 | 通过 |
| 目录打包 | package:directory 成功 | 产物与 product 渲染输出在位 | 通过 |
| 接口合规 | 未自造方法 | 渲染层桥接仅调用协议 C01/1 内 18 方法的桥封装，无自造方法与通道；真实路径无 mock | 通过 |
| 冲突处理 | CONFLICT 弹窗保输入 | `events.ts:99` 处理存在 | 通过 |
| CSP 与沙箱 | 严格 CSP | product `index.html` CSP 存在；窗口沙箱参数未被改动 | 通过（CSP 描述见第 2 节失实项） |

## 2. 未通过项一：交付文档失实

| 失实内容 | 文档位置 | 实际代码 |
|---|---|---|
| 声称首屏保存用 `system.getProjectSettings` / `system.saveProjectSettings` | COD-20261018-001 §2.3、EVD-20261018-001 §3 | 协议 C01/1 无此方法；代码经 `bridge.saveProject/readProject` 走 `project.save` / `project.read` |
| 声称 `callerEvidence` 校验为 `senderUrl.toLowerCase().includes("/apps/desktop/")` | COD §2.1、EVD §2.2 | `router.ts` 实际为 sameWebContents + mainFrame + packagedUrl 三项全成立，且 packagedUrl 是 `frame.url === pathToFileURL(page).href` **精确等值**匹配 |
| 声称 CSP 含 `connect-src 'self'` | EVD §2.2 | 实际 CSP 无此项（`default-src 'self'` 覆盖，功能无碍） |
| 声称"全部自有函数 ≤45 行" | COD §3 | `packages/ui/src/views/` 三处 46～52 行（未超 60 上限，但表述失实） |

影响：安全边界与接口事实被错误描述，后续施工与审计会被误导。违反"不失实文档"硬性要求。**更正前 S02 施工完成不予确认。**

## 3. 未通过项二：A 版视觉未经用户确认 → 已解决（DEC-20261018-007）

- 用户 2026-10-15 17:06 批准的是五页简洁草案（`c38b505`）。其后前端在 `85a8f7e`～`df031ff` 把正式页面改为模板库 **A 版清晰风格**。
- 模板库（计划方分支 `codex/ui-template-library-20261018`，`9490a47`）明确标注 A/B/C 为"**待用户选择的视觉候选**"，A 仅"最接近已确认基线"，未经用户选定。
- EVD-20261018-001 把"视觉基线"写成已批准草案，与实际 A 版实现不符（与第 2 节同类失实）。
- ~~处置选项由用户决定~~ **用户已于 2026-10-18 18:59 决定采用 A 版（[DEC-20261018-007](../../../../../decisions/DEC-20261018-007-C01界面风格选定A版-v1.0.md)）**：A 版成为 C01 已确认视觉基线，视觉项解除；EVD 基线表述失实仍随第 2 项一并更正。

## 4. 流程备注

- 前端直接改写了计划方维护的 UI 清单 v0.3：所改仅限施工自查列、执行事实与等待解除记录，计划方复核列保持空白，纪律可接受；后续清单升版由计划方接管（见 CHK-UI v0.4）。
- 前端在交接后推进速度快、边界遵守好；本轮问题集中在文档真实性与视觉确认程序，不在代码能力。

## 5. 首轮结论（未通过）与返工安排

- 首轮验收 **未通过**；返工按 [RWK-20261018-005](../../rework/RWK-20261018-005-C01-UI前端S02验收返工-v1.0.md)：更正两份文档失实（必做、小量）；视觉风格待用户决定后执行。

## 6. 返工复核（2026-10-18，固定 883d307）：通过，S02 施工完成确认

前端返工提交 `883d30775a7230ba66bd60f8f9957fbf09e6ae00`（本地=origin=该 SHA，树干净）。计划方只读复核：

| 复核项 | 结果 |
|---|---|
| 返工范围 | `3639977..883d307` 仅 5 个文档（COD-20261018-001、DES v0.9、design/README、EVD-20261018-001、CHK v0.3 注记）；`packages/`、`apps/` 零改动；`backend/C01..HEAD` 差异仍只有 window.ts 两处授权行 | 通过 |
| 失实①方法名 | COD §2.3/§4、EVD §3/§4 已改为 `project.read`/`project.save`（经 `bridge.readProjectSnapshot`/`bridge.saveProject`）+ `system.chooseProjectDirectory`；与 `protocol.ts` 实有方法、bridge.ts 封装逐一相符 | 通过 |
| 失实②callerEvidence | COD §2.1、EVD §2.2 已改为三项证据全成立 + `packagedUrl` 精确等值（`frame.url === pathToFileURL(page).href`，引 `router.ts`/`window.ts`）；与 window.ts:28 实码逐字相符 | 通过 |
| 失实③CSP | EVD §2.2 已按实改为四条指令并说明 `default-src 'self'` 覆盖；与实际 `index.html` CSP 一致 | 通过 |
| 失实④函数行数 | COD §3 已改为"全部 ≤60、个别 46～52"并列明三处；与复跑 structure 输出中前端自有三条警告（records.ts:55=52、setup.ts:56=50、sources.ts:37=46）一致 | 通过 |
| A 版基线对齐 | DES v0.9、design/README、COD、EVD 均登记 A 版为已确认基线（依据 DEC-20261018-007），插图维持移除（`df031ff`～`3639977`） | 通过 |
| 更正记录 | COD §4、EVD §4 均附日期、依据、逐项更正点 | 通过 |
| 检查复跑 | typecheck 0 错误；structure 134/213/1465 issues:[]（18 条警告一致）；secrets 693/0；doc-links 215/0；licenses（前端报告 230/0）；packages/ui 自测 3/3 | 通过 |
| 引用可达性 | 更正文引用的 DEC-20261018-007、RWK-20261018-005 均在本主分支（合并后引用完整成立） | 通过 |

- **S02 施工完成确认**；E02 真实数据复验与整步关闭仍属后续联动/测试环境阶段。
- C01 最终验收不因此变动。
