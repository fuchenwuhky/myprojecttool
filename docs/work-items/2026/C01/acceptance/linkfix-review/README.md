# C01 前端联动受阻排查修复 · 计划方独立复核

| 项目 | 内容 |
|---|---|
| 复核对象 | 联动受阻排查修复交付：frontend/C01 @ `152f36b`（COD-20261020-003 v0.1、EVD-20261020-003 v0.1，按 [STA-20261020-005](../../handoff/STA-20261020-005-C01-UI联动受阻排查交接-v1.0.md)，响应 [DEC-20261020-004](../../../../../decisions/DEC-20261020-004-C01联动受阻裁决与复跑要求-v1.0.md) 转 A） |
| 复核日期 | 2026-10-21，计划方（Codex 计划智能体） |
| 复核方式 | 只读核对与复算：分支/差异逐文件检查、四项修复逐条读码比对安全语义、静态检查与测试全量复跑、新 exe 与 app.asar SHA-256 重算、隔离副本与真实库只读交叉核验、真实宿主 dsh 进程核查 |
| 结论 | **通过**：交接要求五项全部落实，安全语义未放松；联动复跑由计划方重新协调（仍归后端施工方，见 [STA-20261020-006](../../handoff/STA-20261020-006-C01-BE联动复跑交接-v1.1.md)） |

## 1. 复核通过项

| 项 | 核对事实（均为计划方只读重算） | 结果 |
|---|---|---|
| 分支与差异 | frontend/C01 本地=origin=`152f36b`，工作树干净；交付 7 文件 +440/−34（4 代码文件 + 新回归测试 + COD/EVD），无后端属地文件 | 通过 |
| 隔离复现 | 真实数据目录只读复制至 `D:/myprojecttool-local/repro-data-20261020/C01 数据验证` 存在；副本库探针 104 条（真实库 100 条，+4 为复现写入副本）、观察 100040 条与真实库一致——复现确实针对副本；真实库探针仍 100、观察 100040/32 空值未变 | 通过 |
| 复现结论 | 用旧产物 asar 内 entry.cjs 对副本运行：开库、写探针、ingress 监听、`{"kind":"ready"}` 与 getStatus/project.read 正常返回（EVD §1.2 记录 savedProbeCount=104，与副本实测一致）——旧代码在副本上能发出 ready | 通过 |
| 根因一（主因） | `service-client.ts` 原 `call()` 在 `!this.available` 时 0ms 闪拒 `SERVICE_UNAVAILABLE`（diff 前 `if (!this.available) return Promise.resolve(failure(...))` 属实）；`events.ts` 收到失败后 `isOffline=true` 且全仓原无自动重试（新增 `scheduleOfflineRetry` 前无重试入口，diff 证实）；与 COD-040 现场（应用 20:15:42 启动、截图 20:17:07 仍离线）完全吻合 | 通过 |
| 根因二（隐患） | `source.ts` 原 `restoreEnabledSources` 循环内直接 `writeSourceConfig`、无局部 try/catch，异常可击穿至 `entry.ts` 顶级 catch 发 `unavailable` 而 ingress 仍监听——与 STA-20261020-005 §2 根因范围判定一致（该路径为隐患加固，真实运行是否实际触发未能也无须定论：两条候选路径均已修复） | 通过 |
| 修复一 单源降级 | `restoreSingleSource`（source.ts:54-73）：写配置失败时撤销刚签发身份（`revokeIdentities`+`rememberSecret(id, null)`）、来源置 `enabled=0/connection_state='unavailable'/config_invalidation_failed=1`、写 `source.configWrite`/`CONFIG_WRITE_FAILED` 审计、返回 false 不中断其他来源——**未放行、安全语义坚守** | 通过 |
| 修复二 顶层韧性 | `entry.ts:62-68`：`restoreEnabledSources` 独立 try/catch，未预料异常记 `source.restoreFailed`/`RESTORE_EXCEPTION` 审计后仍装配 deps 并发 `ready`——服务不再整体瘫痪 | 通过 |
| 修复三 就绪缓冲 | `service-client.ts`：`pending` 映射缓冲启动期请求（`sent` 标记防重复投递），`ready` 时 `flushPending()` 统一派发；`unavailable`/退出/`stop()` 时 `failPending()` 统一结算；5000ms 有界超时保留 | 通过 |
| 修复四 离线自愈 | `events.ts:114-123,130,132,150`：离线时 1000ms 单次定时器重试、成功即清除并拉全量、成功路径清除定时器；`catch` 路径同样调度重试 | 通过 |
| 回归测试 | `tests/service/collector/restart.test.ts` 新增"启动恢复时写配置失败安全降级并审计留痕且服务不崩溃"（32 行）：无效 helper 路径强制写失败，断言返回 0、来源禁用+unavailable+`config_invalidation_failed=1`、全部身份 `revoked_at` 非空、审计行存在——与代码逐字一致 | 通过 |
| 静态检查复跑 | structure 135 目录/214 文件/1535 函数 issues:[]（warnings 均为既有函数行数 41~59 条非阻塞）；secrets 713/0；doc-links 226/0；licenses 230/0；typecheck 0 | 通过 |
| 测试复跑 | 单元 **38/38**（0 失败 0 跳过）；UI 套件 3/3 组通过；集成 **144/144**（0 失败 0 跳过，含新增降级用例） | 通过 |
| 新产物哈希 | exe 246,302,720 字节 SHA-256 `fe369f82…7d812` 重算逐字一致；`resources/app.asar` 19,941,454 字节 SHA-256 `5848893f…d583` 计划方补记（旧 asar 19,936,695 字节，体积差异与代码增量相符）；构建时间 2026-10-21 00:14 早于提交 00:17，干净状态构建成立 | 通过 |
| 红线核查 | 真实库 100040/32、探针 100 未变；dsh 6 进程存活；复现与测试均未写入真实库（探针增量在副本）；未造数；exe 之外前端无真实环境触碰 | 通过 |

## 2. 数字出入核对（均不阻塞，以复核复跑值为准）

| 位置 | 施工方自报 | 计划方复跑/复算 | 说明 |
|---|---|---|---|
| 会话汇报"8 files changed +570-0" | 8/+570-0 | 提交实际 7 文件 +440/−34 | 会话统计口径≠git 提交统计，以提交为准 |
| COD §4 secrets/doc-links | 711 版本/224 文件 | 713 版本/226 文件 | COD 成稿早于末轮复跑，以复跑为准 |
| 施工会话汇报 secrets/doc-links | 713/226 | 一致 | — |
| events.ts 行数 | COD 未声明 | 497 行（≤500 达标） | — |

## 3. 观察（不阻塞）

- **真实运行故障路径未定论也不需要定论**：隔离复现证明旧代码对当前数据副本能正常发 `ready`，故 COD-040 现场离线最可能是根因一（0ms 闪拒+无重试）单独所致；根因二为真实隐患且已加固。两条候选路径现均被覆盖，复跑结果将最终验证。
- **"有界重试"措辞**：`scheduleOfflineRetry` 实际为离线期间每 1000ms 一次的轮询直至恢复（单定时器、成功自清除），并非严格有界次数；本地 IPC 代价可忽略，行为合理，仅措辞与实现略有出入，不计失实。
- 回归用例覆盖到 `restoreEnabledSources` 层；`entry.ts` 顶级 catch（`source.restoreFailed`）为 5 行兜底，未有直接断言，覆盖率缺口可接受。
- 新 exe 与旧 exe 体积同为 246,302,720 字节但哈希不同（Electron 启动器经 rcedit 重写），实际业务代码差异在 app.asar 体积与哈希中体现，已分别登记。

## 4. 结论

- **联动受阻排查修复复核通过（2026-10-21，frontend/C01 @152f36b）**：STA-20261020-005 关闭，新构建产物登记为联动复跑指定前端产物（exe 246,302,720 字节 `fe369f82…7d812`，asar 19,941,454 字节 `5848893f…d583`）。
- 下一步：计划方下达 [STA-20261020-006](../../handoff/STA-20261020-006-C01-BE联动复跑交接-v1.1.md)，后端施工方按 DEC-20261020-004 严格时序用新 exe 复跑联动；通过并复核后计划方提请 E05 真实安装窗口（P1）。
