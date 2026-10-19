# C01 后端 RWK-010（ISS-006 事件时间）候选修复 · 计划方独立复核

| 项目 | 内容 |
|---|---|
| 复核对象 | RWK-010 修复与候选：backend/C01 @ `771b4ea`（+`d19d68c`，基线 `cda555a`）；候选 `@myprojecttool/c01-collector@0.2.7`（施工方 COD-033、EVD-037，backend/C01 `771b4ea` 工作树 `docs/work-items/2026/C01/delivery/H02/`） |
| 复核日期 | 2026-10-19，计划方（Codex 计划智能体） |
| 复核方式 | 只读核对与复算：分支/差异逐文件检查、宿主安装件只读复证、修复代码端到端核对、候选哈希与 manifest 重算、检查与测试全量复跑、边界只读核查（非安装轮，按 DEC-20261019-004 §2 顺序本论在换装窗口之前） |
| 结论 | **候选复核通过**：根因运行态证据复证属实、修复真实且不伪造时间、测试全量复跑属实、候选 0.2.7 来源与哈希一致可复现；**未安装**（0.2.6 保持运行）；下一步按计划方提请用户确认换装窗口后进入安装级验证 |

## 1. 复算通过项

| 项 | 核对事实（均为计划方只读重算） | 结果 |
|---|---|---|
| 分支与差异 | backend/C01 本地=origin=`d19d68c`，工作树干净；`771b4ea`+`d19d68c` 共 13 文件，全部在 RWK-010 范围（projection/time.ts 新增、entry.ts、build 脚本、time/gates 测试、spool 测试归 transport/、交付文档四件），零前端文件、零真实配置 | 通过 |
| 根因运行态复证 | 计划方整文件只读检索安装件 `app.asar`：`deepFreeze({ type, seq: SessionSeq(this.log.length), time: Date.now(), data: … })` 构造处与 `SessionEventMap` 声明 `{ type: K; seq: SessionSeq; time: number; … }` 均命中——宿主给 epoch 毫秒数字属实，与 COD-033 §1 一致（此前计划方 asar 抽查同结论）；ISS-006 定性"类型未对齐、非宿主未提供时间"成立 | 通过 |
| 修复机制 | `projection/time.ts` `toIsoTime`：数字须有限、整数、epoch 毫秒落在 2000-01-01～2100-01-01 区间内才 `toISOString()`；字符串只放行严格 ISO 8601 UTC；其余一律 null，**无当前时间/估算回退**；`entry.ts readEventTime` 改用 `toIsoTime`、`occurredAt===null` 时累加 `timeUnavailable` 健康计数（只诊断、不影响发送）；投影层严格 ISO 校验不变；候选包内 grep 到 `toIsoTime`/`timeUnavailable`/区间常量，修复真实入包 | 通过 |
| 测试 | typecheck 0；structure 94 目录/142 文件/1161 函数 issues:[]；secrets 395/0 findings；doc-links 147 文件 0 断链；时间单元 4/4（数字毫秒、严格 ISO 透传、NaN/Infinity/负/秒级/越界/浮点为 null、缺失与异型为 null）；采集器整组（显式文件清单方式，10 文件）**66/66** 0 跳过；单元 **38/38**；完整集成（service+collector）**153/153** 0 跳过（148→153＝新增时间 4 条＋gates 端到端 1 条，无既有用例丢失） | 通过 |
| 端到端新用例 | gates.test.ts 新增：数字 `time` 事件经插件入库后 `occurred_at` 为同刻 ISO 且与取得时间同量级（<24h），与 RWK-010 §1 要求逐条对应 | 通过 |
| 候选 0.2.7 | tarball 18890 字节 SHA-256 `842864412ecea7…5183438` 重算一致；manifest `sourceCommit=771b4ea…`、`rebuiltAfterCommit: true`；包内 package.json 471 字节 `1791cb1f…`、index.js 48192 字节 `8fd4cc22…`、protect.ps1 `6230872b…9bb3` 未变、cordis.patch.yml `785e90fc…` 全部与 manifest 逐字一致；证据在 `D:/myprojecttool-local/C01/evidence/R07/20261019-0.2.7/`；可复现性（两次构建+提交后重建一致）采信施工方记录，重算值与其一致 | 通过 |
| 边界合规 | 未安装 0.2.7：盘上 `.dsh/profiles/desktop` 插件仍为 0.2.6（package.json 0.2.6、index.js 46804 字节 `93fbb60e…f8e732d` 未变）；未动真实宿主配置；历史 null 行未回溯；ISS-006 状态改"已修复待安装级验证"如实 | 通过 |

## 2. 观察（不阻塞）

- `tests/collector/spool.test.ts` 归入 `transport/` 子目录并新增 5 行 README，属顺手的测试目录整理，用例本体未删改（内容仅路径相关 4 行变化）；集成总数增量可完全由新增用例解释。
- 交付文档（ISS-006/COD-033/transport README）首行新增 UTF-8 BOM，无内容影响。
- 施工方排障临时脚本 `probe-pkgs.mjs`（截图所见）未进入提交，工作树干净。

## 3. 结论与下一步

- **候选复核通过**（2026-10-19，backend/C01 @771b4ea+ d19d68c，候选 0.2.7）：ISS-006 修复在代码与候选层面成立，满足 DEC-20261019-004 与 RWK-010 §4 的候选交付条件。
- 下一步（按 DEC-20261019-004 §2）：计划方向用户提请**换装窗口**；获批后施工方按 RWK-010 §2 执行安装级验证（备份→换装 0.2.7→≥3 条真实事件 `occurred_at` 非空且 ISO、与取得时间同量级→H03 要点/绑定切换/默认并发 1 轮/去重与落盘回归），计划方再对安装级结果复核；通过后方可关闭 ISS-006 与 RWK-010。
- 历史 `occurred_at` 为空的 32 行不回溯、不伪造，维持用户决定。
