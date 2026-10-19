# ISS-006 事件时间缺失修复（COD-033）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261019-033-C01-BE-EventTime |
| 版本与日期 | v0.1，2026-10-19，Asia/Shanghai |
| 依据 | RWK-20261019-010、DEC-20261019-004、[ISS-20261019-006](ISS-20261019-006-C01-BE-OccurredAt-v0.1.md) |
| 分支与提交 | `backend/C01`；`771b4ea`（基线 `cda555a`）；候选在该提交上重建，哈希与提交前一致 |
| 结论 | 根因已用宿主安装件只读核实并修复；单元/集成全过；候选 0.2.7 已构建、可复现；**未安装**，等计划方复核后申请窗口 |

## 1. 运行态根因（只读证据）

| 证据 | 内容 |
|---|---|
| 宿主安装 | `C:/Users/35539/AppData/Local/Programs/DeepSeek Harness/resources/app.asar`；dsh 运行时 `@deepseek-ai/dsh-desktop-runtime` 0.2.1-rc.2 |
| 类型声明 | `dsh/node_modules/@deepseek-ai/dsh-agent-preset-registry/lib/typert.host.js` 第 741 行：`SessionEvent<T …> = { … seq: SessionSeq; time: number; data: … }` |
| 事件构造 | `dsh/node_modules/@deepseek-ai/dsh-session/lib/types/index.js` 第 653–659 行：`const event = deepFreeze({ type, seq: SessionSeq(this.log.length), time: Date.now(), data: dataSnapshot, … })` |
| 旧插件 | `readEventTime` 只接受 `typeof value === "string"`，数字一律返回 null；投影层只收严格 ISO，最终把 null 原样入库 |
| 结论 | 类型对齐问题：宿主给 epoch 毫秒数字，插件按字符串读，导致 `occurred_at` 长期为空；不是宿主没提供时间 |

上述两条证据可用 `node` + `@electron/asar` 在安装件上重复读取，不依赖本机缓存或推断。

## 2. 修复

| 文件 | 变化 |
|---|---|
| `packages/collectors/dsh/projection/time.ts` | 新增 `toIsoTime(value)`：数字按 epoch 毫秒校验（有限、整数、2000-01-01 至 2100-01-01）后转 ISO 8601 UTC；字符串只放行严格 ISO；其余一律 null，不用当前时间或估算值替代 |
| `packages/collectors/dsh/plugin/entry.ts` | `readEventTime` 改用 `toIsoTime`；新增 `timeUnavailable` 健康计数，投影结果为 null 时累加，作为缺失可观测信号（不改变是否发送） |
| `scripts/verification/plugin/build-plugin.mjs` | 候选版本 `0.2.6` → **`0.2.7`** |
| `tests/collector/time.test.ts` | 新增：数字毫秒→ISO、严格 ISO 透传、NaN/Infinity/负数/秒级/越界/浮点/非 ISO 字符串为 null |
| `tests/service/collector/gates.test.ts` | 新增端到端：数字 `time` 事件入库后 `occurred_at` 等于预期 ISO，且与取得时间同量级 |

边界保持：投影层仍做严格 ISO 校验；历史 null 行不回溯、不改写。

## 3. 自测

| 检查 | 结果 |
|---|---|
| 类型检查 / 结构 / 凭证 / 文档链接 | 全过（issues 0、findings 0、broken 0） |
| 时间单元用例 | **4/4** |
| 采集器整组（含新端到端） | **66/66** |
| 单元 | **38/38** |
| 完整集成（并发 2） | **153/153**，0 跳过 |

## 4. 候选 0.2.7

| 项 | 值 |
|---|---|
| 包 | `@myprojecttool/c01-collector@0.2.7` |
| tarball | 18890 字节，`842864412ECEA7F867AF3278A55012465741F172E9B8F60BA422AC6BC5183438` |
| 可复现 | 连续两次构建字节与哈希一致 |
| 包含文件 | `package.json`（0.2.7）、`index.js` 48192 / `8FD4CC22…4F98`、`protect.ps1` 7274 / `6230872B…9BB3` 未变、`cordis.patch.yml` 未变 |
| 证据 | `D:/myprojecttool-local/C01/evidence/R07/20261019-0.2.7/`（包 + manifest） |

## 5. 边界与待办

- **未在本机安装 0.2.7**：按 RWK-010 第 2 节，计划方复核通过后由计划方向用户确认换装窗口；当前 0.2.6 继续运行接管采集。
- 历史 `occurred_at` 为空的行保持现状，不回溯、不伪造。
- 安装级验证要覆盖：≥3 条真实事件的新观察 `occurred_at` 非空且为 ISO、与取得时间量级一致；H03 要点、绑定切换、默认并发 1 轮、去重与落盘回归。
- 未执行项不勾选；是否关闭 ISS-006 由计划方复核判定。
