# C01 后端 RWK-010（ISS-006 事件时间）候选修复 · 计划方独立复核

| 项目 | 内容 |
|---|---|
| 复核对象 | RWK-010 修复与候选：backend/C01 @ `771b4ea`（+`d19d68c`，基线 `cda555a`）；候选 `@myprojecttool/c01-collector@0.2.7`（施工方 COD-033、EVD-037，backend/C01 `771b4ea` 工作树 `docs/work-items/2026/C01/delivery/H02/`） |
| 复核日期 | 2026-10-19，计划方（Codex 计划智能体） |
| 复核方式 | 只读核对与复算：分支/差异逐文件检查、宿主安装件只读复证、修复代码端到端核对、候选哈希与 manifest 重算、检查与测试全量复跑、边界只读核查（非安装轮，按 DEC-20261019-004 §2 顺序本论在换装窗口之前）；安装级轮另按 STA-20261019-003 §3 只读复核（见 §4） |
| 结论 | **候选复核通过、安装级复核通过，ISS-006 与 RWK-010 关闭**（2026-10-19）：0.2.7 已接管真实采集、0.2.6 留档不启、0.2.5 留档约定不变；历史 32 条 null 不回溯 |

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

## 4. 安装级复核（2026-10-19，通过）

| 项目 | 内容 |
|---|---|
| 复核对象 | ISS-006 换装验证：backend/C01 @ `a524854`+`b3f5453`（基线 `771b4ea`）；施工方 COD-034、EVD-038（backend/C01 `a524854` 工作树 `docs/work-items/2026/C01/delivery/H02/`） |
| 前提 | 用户已批准换装窗口（DEC-20261019-005）；交接 STA-20261019-003 已下达 |
| 方式 | 计划方只读核验：分支状态、盘上插件与留档哈希重算、备份批次存在性、SQLite 只读交叉核验（better-sqlite3 readonly）、spool 目录、宿主进程清单；未执行任何写入 |

### 4.1 逐项核对（均计划方只读重算）

| 项 | 核对事实 | 结果 |
|---|---|---|
| 分支与交付 | backend/C01 本地=`origin/backend/C01`=`b3f5453`，工作树干净；`a524854`（安装与验证）+`b3f5453`（修正交接引用并记录验证提交）与报告一致；COD-034/EVD-038 在交付目录 | 通过 |
| 盘上插件 0.2.7 | `.dsh/profiles/desktop/node_modules/@myprojecttool/c01-collector`：package.json 版本 **0.2.7**；`index.js` 48192 字节 SHA-256 `8FD4CC22CDC351081B13C3A809CF9854FBFBD2C43A4AFCEDDC5F70B01C844F98`＝候选 manifest 逐字一致；`protect.ps1` 7274 字节 `6230872BAC…9BB3` 未变；`cordis.patch.yml` 保留 | 通过 |
| 0.2.6 留档 | `D:/myprojecttool-local/C01/evidence/R07/20261019-0.2.6-archive/`：tarball 18355 字节 `855310C5…490CBFE`＝候选 0.2.6 哈希；`package/index.js` 46804 字节 `93FBB60EA4B6…F8E732D`＝换装前盘上哈希 | 通过 |
| 备份批次 | `20261019-132922483-b5b9` 存在：cordis.patch.yml、package.json、pnpm-lock.yaml、pnpm-workspace.yaml 四文件＋manifest.json（"四文件 DPAPI 密文＋清单"表述一致），可回退 | 通过 |
| 事件时间（核心） | 换装后 4 条真实事件只读核验：seq 249/266/283/300 的 `occurred_at` 均为 ISO 8601 UTC（13:32:00.713Z/13:32:38.217Z/13:32:51.768Z/13:33:00.955Z），与 `received_at` 偏差 **32/12/12/599 ms**（与 COD-034 §2 逐字一致），绑定 `45a8ae0b…`、`pending_review=0`、`duplicate_count=0`；施工方报 `timeUnavailable` 0 次，计划方以 4/4 非空 ISO＋换装后新增空值 0 条交叉印证 | 通过 |
| 历史空值不回溯 | 全库 `occurred_at IS NULL` 仍 **32** 条（与换装前一致）；`occurred_at` 非空（ISO）行 **100008** 条，总观察 100040＝规模测试 100001＋真实 39，增量完全可解释；`duplicate_count>0` 为 **0**（全库零重复对） | 通过 |
| 落盘/去重回回归 | seq 317：停接收端 100 秒期间 1 条事件落盘（380 字节），重启后补送入库——`occurred_at` 2026-10-19T13:34:21.484Z 为 ISO，`received_at` 13:36:23.802Z（偏差 122318 ms≈122 秒，属离线延迟，如实），`duplicate_count=0`、`pending_review=0`；spool `pending.jsonl` 现 **0 字节**（落盘清空） | 通过 |
| 绑定切换 | 旧区间 `45a8ae0b…` `effective_to`＝新区间 `3a1de4ba…` `effective_from`＝2026-10-19T13:36:51.379Z；运行 `a3645c65…` `revision`＝**4**（修订 3→4 成立）；plan_stage `954dbef7…` ordinal 2（即第三段）；切换后首条 seq 335 `binding_id` 为 NULL、`pending_review=1`（载荷带旧绑定版本进待核对，既有受限行为、预期过渡，非缺陷）；第二条 seq 352 归属 `3a1de4ba…`、`pending_review=0`、`duplicate_count=0`、`occurred_at` ISO、偏差 **11 ms**；全库待核对 8 条＝此前 7 条＋seq 335 | 通过 |
| 默认并发复跑 | 施工方目标时序用例单独 1 轮 **23/23**（DEC-20261018-006 口径，避免本机整套抖动），采信施工方记录 | 通过 |
| 红线核查 | 真实宿主 dsh 未关闭：`DeepSeek Harness.exe` 6 个进程仍在（PID 46756/42496/50044/17712/5856/48076）；只操作插件与接收端进程；无数据库写入/历史回溯（32 条 null 原样）；未安装其他组件 | 通过 |

### 4.2 观察（不阻塞）

- 健康快照懒刷新（重启后短暂显示 config 不可读、收到下一条事件即恢复）为施工方如实说明，属既有行为；不影响入库结果，以 4/4 非空 ISO 与新增空值 0 条交叉印证。
- COD-034 结论行写"偏差 11–599 ms"（含绑定切换条 seq 352 的 11 ms），§2 表"12–599 ms"专指 4 条核心事件，两处口径相容、不构成失实。
- EVD-038 哈希表全部重算一致（0.2.6 tarball/0.2.6 index.js/0.2.7 tarball/0.2.7 盘上 index.js/两版 protect.ps1）。

### 4.3 结论

- **安装级复核通过**（2026-10-19）：ISS-20261019-006 修复在真实环境成立——新观察 `occurred_at` 非空且为 ISO 8601 UTC、与取得时间同量级，`timeUnavailable` 未出现；落盘补送、去重、绑定切换与并发回归不受影响；历史 32 条 null 行未回溯。
- **ISS-20261019-006 与 RWK-20261019-010 关闭**：0.2.7 保持运行接管真实采集，0.2.6 留档不启（`D:/myprojecttool-local/C01/evidence/R07/20261019-0.2.6-archive/`），0.2.5 留档至 C01 最终验收后统一处置留证的约定不变；C01 最终验收须按 DEC-20261019-004 披露历史 null 行。
- 后端专项人工验证预算（C01 全周期 ≤6 条安装级人工命令）由施工方按实自计，本清单步骤计入；本轮计划方仅只读核验，新增现金和模型调用 0。
