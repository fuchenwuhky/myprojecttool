# 桌面快捷方式与启动修复（COD-20261024-527）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261024-527-C02-BE-LaunchFix |
| 版本与日期 | 2026-10-23 21:1x，Asia/Shanghai |
| 分支 | `backend/C02` |
| 用户反馈 | 桌面快捷方式启动不了 |

## 1. 根因（两条）

1. **快捷方式目标为空/过期**：桌面 `.lnk` 的 `TargetPath` 为空；开始菜单 `.lnk` 指向旧版本目录 `app-0.1.0-internal1`（升级后该目录已不存在）；
2. **自检后自动退出**：`ready()` 里普通启动且自检通过时 `await quit()`，从资源管理器双击会开了就关（此前仅靠 `--c01-keep-alive` 或带调试参数启动才常驻）。

另外排查中发现：我的终端环境有 `ELECTRON_RUN_AS_NODE=1`，用 `Start-Process` 直接起 exe 时会按 Node 运行并立即退出——这是**测试方法问题**，不是产品缺陷；从资源管理器双击不受影响。

## 2. 修复

- 快捷方式统一指向稳定入口 `%LOCALAPPDATA%\MyProjectToolC01Internal\MyProjectToolC01Internal.exe`（Squirrel stub，升级后仍有效），并设置图标与工作目录；
- `bootstrap.ts`：普通启动**保持窗口常驻**，只有显式规模验证（`--c01-scale=…`）且未加 `--c01-keep-alive` 时才自动退出；
- 版本升至 `0.1.0-internal.4` 并重新安装。

## 3. 验证

| 项 | 结果 |
|---|---|
| 版本目录 | `app-0.1.0-internal4` |
| 安装命令 | `Setup.exe --silent`，退出码 0 |
| Setup 哈希 | `24504FD83308451462FE7AAB73FE94FBE5962A799890D707CD585F28C8919B7E` |
| 直接启动 app 目录 exe（清空 ELECTRON_RUN_AS_NODE） | 5 个进程常驻，CDP 可读，`__c02Data.live=true`、projects=2 |
| **桌面快捷方式启动** | 启动成功，5 个进程常驻 |

## 4. 说明

- 快捷方式改成 stub 后不再随版本失效；
- 若双击仍无窗口，请检查是否被杀软拦截或旧实例残留（托盘“彻底退出”后再试）。
