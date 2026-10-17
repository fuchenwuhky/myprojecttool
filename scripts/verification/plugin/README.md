# 插件包脚本

build-plugin.mjs 生成预构建插件包（单文件 ESM 入口、随包助手与 bundle patch）；check-plugin-package.mjs 在安装前校验包清单、
patch 行与入口导出形式（官方要求安装前做语法与清单校验）；prepare-plugin-install.mjs 为每次窗口生成唯一批次备份；
restore-plugin-profile.mjs 按批次只撤回本项目条目。四个脚本都不改动 dsh 配置、不安装任何东西。

## 备份与撤回（2026-10-17 起）

旧的“固定 `.bak` + 整文件覆盖 profile”做法已废弃：它会覆盖用户后来对模型、提供方和其他插件的修改。

| 步骤 | 命令 | 行为 |
|---|---|---|
| 备份 | `node scripts/verification/plugin/prepare-plugin-install.mjs [profile]` | 在仓库外 `%LOCALAPPDATA%\myprojecttool\C01\recovery\<批次>\` 建唯一批次，复制四个非秘密文件并记 SHA-256；同批次已存在即拒绝，不覆盖旧备份 |
| 撤回 | `node scripts/verification/plugin/restore-plugin-profile.mjs <批次目录> --profile <profile> [--dry-run]` | `package.json` 只删本项目的 bundle 与依赖；`cordis.patch.yml` 只删本项目那一行及其缩进块；锁文件与备份不一致时报冲突并**不写回** |

撤回后仍需按 S04 记录在应用内停用来源、撤销身份，并确认指针不再给出旧许可；不恢复旧身份或旧有效配置。
合成 profile（含用户改过的 provider、后加的其他插件、变化过的锁文件）的验证见 `tests/quality/plugin-restore.test.mjs`。
