# Linux 版本与多智能体接入可行性评估（COD-036）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261020-036-C01-BE-LinuxPort |
| 版本与日期 | v0.1，2026-10-20，Asia/Shanghai |
| 触发 | 用户 2026-10-20 指示：“需要制作一个 Linux 版本，然后在本机 Linux 环境安装对应的 Linux 版本的各大智能体并做测试” |
| 性质 | **范围变更评估**（只读分析，未改代码）。原 C01 范围是 Windows 首发、只接 dsh；Linux 版与“各大智能体”接入均超出原范围，需计划方出方案、用户确认后才能施工 |
| 分支与提交 | `backend/C01`，本文所在提交见文末（基线 `fb28d66`） |

## 1. 结论

- 后端服务与采集器的**平台耦合点很少**：真正 Windows 专有的只有两处——`packages/collectors/windows/config-protection.ts` 调用 `powershell.exe` 做 DPAPI 保护，以及 `apps/desktop/main/bootstrap.ts`/`squirrel.ts` 的 Windows 安装壳与更新。
- 因此“Linux 版”可以拆成 **P0 服务/插件移植 → P1 桌面壳与打包 → P2 多智能体接入** 三段，前两段属移植，P2 是新产品范围。
- 本机 Linux（WSL2 Ubuntu 24.04）已具备 Node 24 与依赖；平台无关用例 9/9 通过，但 Windows 专有用例（DPAPI/PowerShell）在 Linux 无对应实现。

## 2. Windows 专有耦合清单

| 位置 | 用途 | Linux 替代方案（待定） |
|---|---|---|
| `packages/collectors/windows/config-protection.ts` | 调 `powershell.exe` 执行 `protect.ps1`，DPAPI 加密/解密配置 | A. 用户级密钥环（`secret-tool`/libsecret）；B. 本机密钥文件 0600 + AES-256-GCM；C. 仅 0600 明文（不推荐） |
| `packages/collectors/windows/protect.ps1` | 插件侧解密助手（随插件分发） | 对应的 Linux 助手（shell/Node），与 A 或 B 保持一致 |
| `apps/desktop/main/bootstrap.ts` | `resources/protect.ps1` 路径、Squirrel 安装校验、托盘图标 | Linux 打包（deb/AppImage/zip）与对应路径 |
| `apps/desktop/main/squirrel.ts` | Windows 安装器事件 | Linux 不需要；改为包管理器/启动器逻辑 |
| `apps/desktop/packaging/forge.config.mjs` | 仅 Squirrel maker | 增加 `maker-deb`/`maker-zip`，或先只做目录包 |
| `better-sqlite3` | 原生模块 | 有 Linux 预编译（Node 24），无需改代码 |
| 插件宿主 | dsh 桌面版（Windows） | Linux 侧用 dsh CLI/TUI 或 web，同一插件机制；本机尚未安装 Linux dsh |

## 3. 建议分阶段（需计划方与用户确认）

| 阶段 | 范围 | 产出 | 前置 |
|---|---|---|---|
| P0 服务与插件 Linux 移植 | 配置保护抽象为平台接口，新增 Linux 实现与助手；服务/采集器在 Linux 跑通时间、落盘、队列、授权/撤销等平台无关逻辑；补 Linux 单测 | Linux 可运行的 service + 插件包（不含桌面壳）；`npm run test:unit`/平台无关集成在 Linux 全绿 | 用户确认方案（密钥保护方式 A/B）、计划方立 LNX 工作项 |
| P1 桌面壳与打包 | Electron Linux 打包（deb 或 zip）、托盘、启动/退出、安装级验证 | Linux 内部安装包 + 安装级记录 | P0 完成 |
| P2 多智能体接入 | dsh 之外（Claude Code、Cursor、反重力、Codex 等）的采集适配 | 每个智能体一套接入方案与验证 | **单独规划**：各智能体扩展机制不同，工作量与风险需单独立项 |

## 4. 需要用户/计划方决定

1. **范围**：P0+P1（先做能跑能装的 Linux 版）是否足够？P2 是否本周期做、接哪几个智能体、优先级如何？
2. **密钥保护**：A 密钥环（需桌面环境与 `secret-tool`）还是 B 本机密钥文件 + AES-GCM（无桌面依赖，权限 0600）？建议 B 作为服务/CLI 默认，桌面环境可选 A。
3. **交付形态**：deb、AppImage、还是先 zip/目录包？
4. **验收口径**：Linux 结果与 Windows 结果是否互认？（建议不互认，分开留证）
5. **流程**：这是范围变更，请计划方立新的工作项与清单；施工方在批准前只做评估，不动产品代码。

## 5. 现在就能做且不越界的准备

- 本机 Linux 环境已就绪（Node 24.22.0、依赖 188 包、typecheck 通过、平台无关用例 9/9）。
- 可先把“配置保护”抽成平台接口的**设计草案**（不合并代码），供计划方评审。
