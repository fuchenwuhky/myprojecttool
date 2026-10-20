# C01 后端 LNX-P0（服务与插件 Linux 移植）· 计划方独立复核

| 项目 | 内容 |
|---|---|
| 复核对象 | LNX-P0 修复与交付：backend/C01 `4d42c5b`+`0cc2cb7`+`cd07bf5`+`410d7ae`（基线 `d57fdc0`）；施工方 COD-037、EVD-039（backend/C01 `cd07bf5` 工作树 `docs/work-items/2026/C01/delivery/H02/`） |
| 复核日期 | 2026-10-20，计划方（Codex 计划智能体） |
| 复核方式 | 只读核对与复算：分支/差异逐文件检查、机制端到端代码核对、交付哈希重算、Windows 检查全量复跑（含重建 build/tests 后复跑集成）、WSL 内 Linux 检查由计划方亲自复跑、密钥证据用例核对、边界只读核查 |
| 结论 | **复核通过，LNX-P0 关闭**：配置保护平台化与 B 方案密钥实现真实；两平台检查结果复跑一致；哈希逐字一致；边界自证属实。下一步：计划方下达 LNX-P1 交接（STA-20261020-002） |

## 1. 复算通过项

| 项 | 核对事实（均为计划方只读重算/复跑） | 结果 |
|---|---|---|
| 分支与差异 | backend/C01 本地=`origin/backend/C01`=`410d7ae`，工作树干净；`d57fdc0..cd07bf5` 共 11 文件，全部在 LNX-P0 范围（crypto 模块三件、config-protection.ts、crypto 测试三件、quality 测试两件平台跳过标注、交付文档两件、H02 README），零前端文件、零真实配置 | 通过 |
| 平台化机制 | `config-protection.ts` 四个导出（protect/unprotect/unprotectAsync/harden）按 `process.platform !== "win32"` 分派；Windows 走原 DPAPI 助手路径原样保留；Linux 进程内 AES-256-GCM，函数签名与返回结构不变 | 通过 |
| B 方案密钥实现 | `aes-gcm.ts`：MAGIC `C01A1` + IV(12) + TAG(16) + 密文，AES-256-GCM，密钥 32 字节，错误分类稳定（KEY_INVALID/CIPHERTEXT_INVALID/CIPHERTEXT_UNSUPPORTED/DECRYPT_FAILED），不打印密钥或明文；`keyfile.ts`：目录 0700、文件 0600、32 字节、拒绝链接与过宽权限、O_EXCL 不覆盖、`C01_SECRET_KEY_FILE` 测试覆盖 | 通过 |
| 原助手边界保留 | Linux 侧保留：目标必须在配置根内（精确前缀+分隔符）、拒绝符号链接、临时文件+改名原子写入、配置文件 0600、运行目录 0700、harden 限配置根直接子目录 | 通过 |
| 平台跳过标注 | quality 两件（harness/plugin-restore）9 处 skip 均 `process.platform !== "win32"` 条件，断言本体未删改，符合交接"不删改断言只标注范围"；`aes.test.ts:11` `skipWindows` 标注"Linux AES 路径用例" | 通过 |
| 交付哈希 | 6 件交付文件（aes-gcm.ts 2543、keyfile.ts 2925、config-protection.ts 10412、aes.test.ts 4723、harness.test.mjs 6960、plugin-restore.test.mjs 7752 字节）SHA-256 与 EVD-039 逐字一致 | 通过 |
| Windows 复跑 | typecheck 0；单元 **38/38**（复跑）；`build:tests` 重建后完整集成 **158 用例 = 157 通过 + 0 失败 + 1 跳过**（跳过者经源码核对为 `aes.test.ts` Linux AES 路径用例）；structure issues:[]（96 目录/145 文件/1177 函数）；secrets findings 0；doc-links 153 文件 0 断链 | 通过 |
| Linux 复跑（计划方 WSL 亲跑） | `~/c01-be` 三文件哈希与 Windows 工作树逐字一致（72e7ca57…/8aa77c27…/44593e06…）；typecheck OK；单元 **29 通过 / 9 跳过 / 0 失败**（9 项 Windows 专有）；crypto + time + spool **14/14**、0 失败 0 跳过 | 通过 |
| 密钥证据 | roundtrip=true、密文前缀 `C01A1`、`key-mode=600 key-bytes=32`、服务侧 0600/0700/不含明文，均为 aes.test.ts 用例断言且在本轮 14/14 中；密钥与明文未打印未入库（代码核对 + secrets 0 findings） | 通过 |
| 边界核查 | dsh 宿主 6 进程在；盘上插件 0.2.7（index.js `8fd4cc22…` 前缀）未变；DB 只读：null 行仍 32、总数仍 100040；未登记 TEST-SRV-002；LNX-P1/P2 未动 | 通过 |

## 2. 观察（不阻塞）

- `config-protection.ts` 新增两条 function-target 警告（46/43 行，目标 40、上限 60），未超限，structure issues 仍为空。
- 结构计数较 R04 基线（94/142/1161）增至 96/145/1177，增量即本轮新文件，可解释。
- 集成 158 = 原 153 + 新增 4 项加解密/密钥用例 + 1 项仅 Linux 用例在 Windows 跳过；原 153 项全部保持通过，无既有用例丢失。

## 3. 结论与下一步

- **LNX-P0 复核通过并关闭**（2026-10-20，backend/C01 @410d7ae）：满足 STA-20261020-001 §2 全部证明要求。
- 下一步：计划方下达 **LNX-P1 桌面壳与打包交接**（STA-20261020-002，deb+zip、托盘、启停、安装级验证）；LNX-P2-E 六家评估可与 LNX-P1 并行（前置同为 P0 复核通过，见 PLN-20261020-001）。
- 口径不变：Linux 与 Windows 分开留证、不互认；真实链路维持 Windows，Linux 真实链路并入 LNX-P1 安装级。
