# 插件包脚本

build-plugin.mjs 生成预构建插件包（单文件 ESM 入口、随包助手与 bundle patch）；check-plugin-package.mjs 在安装前校验包清单、
patch 行与入口导出形式（官方要求安装前做语法与清单校验）；prepare-plugin-install.mjs 为每次窗口生成唯一批次备份；
restore-plugin-profile.mjs 按批次只撤回本项目条目。构建与校验脚本不安装、不改 profile；
**备份与撤回脚本被显式调用时会写仓库外备份目录，撤回时还会改目标 profile**，不能把它们描述成完全只读。

## 备份与撤回（2026-10-17 起）

旧的“固定 `.bak` + 整文件覆盖 profile”做法已废弃：它会覆盖用户后来对模型、提供方和其他插件的修改，也把整份配置当明文保存。

| 步骤 | 命令 | 行为 |
|---|---|---|
| 备份 | `node scripts/verification/plugin/prepare-plugin-install.mjs [profile]` | 在仓库外 `%LOCALAPPDATA%\myprojecttool\C01\recovery\<批次>\` 建唯一批次，把四个配置文件用当前用户 DPAPI 加密后落盘（明文只在内存），写完立即解密回读核对可恢复；同批次已存在即拒绝，失败清理半成品且不留明文 |
| 撤回 | `node scripts/verification/plugin/restore-plugin-profile.mjs <批次目录> --profile <profile> [--dry-run]` | 先逐个核对密文与明文哈希、解密可用性与目标 profile，任一不符直接报错且**不改目标**；通过后只删本项目 bundle／依赖／patch 行，锁文件变化报冲突不写回 |

撤回顺序固定为：先停用来源并撤销身份、确认 `current-run` 指针不再给出旧许可，再撤回插件与条目；
不恢复旧身份或旧有效配置，历史观察不删除。合成 profile（含用户改过的 provider、后加的其他插件、变化过的锁文件、
块内空行与邻接条目）的验证见 `tests/quality/plugin-restore.test.mjs`。
