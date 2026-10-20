# Linux 侧环境就绪（S0，COD-035）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261020-035-C01-BE-LinuxEnv |
| 版本与日期 | v0.1，2026-10-20，Asia/Shanghai |
| 依据 | PLN-20261019-001 第 3 节 S0、DEC-20261019-001（双环境口径） |
| 分支与提交 | `backend/C01`，本文所在提交见文末（基线 `b3f5453`） |
| 结论 | Node 24 与项目依赖已在 WSL 用户目录就绪；**平台无关部分可跑**，Windows 专有部分（DPAPI/PowerShell/桌面宿主）在 Linux 不可用 |

## 1. 环境

| 项 | 值 |
|---|---|
| 发行版 | WSL2 Ubuntu 24.04.4 LTS（x86_64，内核 6.6.87.2-microsoft-standard-WSL2） |
| Node | **24.22.0**，用户级安装于 `~/.local/node24`，PATH 写入 `~/.profile` 与 `~/.bashrc` |
| npm | 11.19.1 |
| 源码 | 从主仓库导出提交 `b3f5453` 到 `~/c01-be`（不在 `/mnt/d` 上建依赖，避免污染 Windows 工作树） |
| 依赖 | `npm ci` 安装 188 个包；设 `ELECTRON_SKIP_BINARY_DOWNLOAD=1`（Linux 侧不跑 Electron） |
| 权限 | 全程用户级，未使用 sudo、未改系统包、未登记 TEST-SRV-002、未写入凭证 |

## 2. 验证结果

| 检查 | 结果 |
|---|---|
| `npm run typecheck` | 通过 |
| 平台无关用例（`time.test` + `transport/spool.test`） | **9/9 通过**（时间转换、落盘队列） |
| `npm run test:unit` | 29/38，**9 个失败全部依赖 Windows**：撤回/备份/损坏备份/dry-run 四项（DPAPI + `powershell.exe`），以及五个 PowerShell 结构检查用例 |

失败原因：这些用例调用 `powershell.exe` 与 DPAPI；WSL 无 PowerShell，也不存在 Windows 凭据保护。不是代码在 Linux 上的回归。

## 3. 对路线图 S2/S3/S4 的影响（需要计划方确认口径）

- 本机 Linux 侧可以验证**平台无关部分**：时间字段转换、有界落盘与补送、队列退避、协议投影等；
- 无法验证**真实链路**：Windows 应用（Electron + DPAPI + better-sqlite3 Windows 二进制）、dsh 桌面宿主与插件真实采集、安装级生命周期；
- 因此“绑定切换/接收端离线恢复/ISS-006 Linux 侧复验”若按真实宿主口径，需要一台 Windows 环境；若按平台无关口径，可在 Linux 用测试用例覆盖并注明范围，不宣称与 Windows 结果互认。

请计划方在 S2 交接中明确采用哪种口径；在此之前不把 Linux 侧判为已验证。

## 4. 现场与边界

- Windows 工作树未改动；依赖只装在 WSL 家目录 `~/c01-be`。
- 未安装 0.2.7 到任何 Linux 环境（Linux 无 dsh 桌面宿主）。
- 未注册 TEST-SRV-002，未读取或写入任何凭证。
