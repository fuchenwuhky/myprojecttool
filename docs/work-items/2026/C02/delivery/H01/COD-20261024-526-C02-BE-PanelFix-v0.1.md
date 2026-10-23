# 面板记录完整性与展示修复（COD-20261024-526）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261024-526-C02-BE-PanelFix |
| 版本与日期 | 2026-10-23 21:0x，Asia/Shanghai |
| 分支 | `backend/C02` |
| 用户反馈 | Git 只有主分支；证据有记录仍显示“暂无数据”；节点图消失；多处“一点记录都没有” |

## 1. 问题与修复

| 问题 | 根因 | 修复 |
|---|---|---|
| Git 只显示 main | UI 只读当前分支，未提供分支选择 | `git.read` 用本地分支列表（含 `backend/C01`、`backend/C02`、`frontend/C01`、`c02-design-draft`、`codex/*`），Git 页加分支下拉，切换后按该分支取提交 |
| 证据页有数据仍显示“暂无数据” | 草案空态标题（h2）不在 `.empty-state-card` 内，未被隐藏 | 新增 `live-empty.js`：注入真实区块后隐藏同页“暂无/尚未”标题及其同级内容，保留承载真实数据的区块 |
| 节点图消失 | 只在启动时同步节点；切换项目后未同步，草案无节点即画空态 | `c02ReloadProjectData` 中先 `c02SyncDraftNodes` 再重绘页面 |
| 多处无记录 | 仓库型项目无数据库计划、无 `evidence/` 目录 | 计划页回退到 `docs` 下 plan 目录清单；证据页回退到 delivery 目录清单；Git 用仓库真实提交 |

## 2. 安装版实测（v0.1.0-internal.3）

```text
C01 内部验证项目：节点页 .line-node-card = 10，未出现“工序折线图暂无数据”
myprojecttool 仓库：证据页显示“仓库交付产物 · 76 个文件”，页面无“成品与证据暂无数据”
Git 页：分支下拉存在（backend/C01、backend/C02、frontend/C01、c02-design-draft、codex/*）
计划页：仓库计划书 9 个文件
```

## 3. 产物

| 文件 | SHA-256 |
|---|---|
| Setup.exe（0.1.0-internal.3） | `E2FACFBFE4C711751F3CCB6CEA3911087ABD69EC4055DDD437ACE50B9FB0FB13` |

安装目录：`%LOCALAPPDATA%\MyProjectToolC01Internal\app-0.1.0-internal3\`，安装退出码 0。

## 4. 仍待处理

1. `codex/*` 分支数量多，下拉较长（可按 `backend/`、`frontend/`、`main` 分组过滤）；
2. 2,923 条待核对处置；
3. 记录列表噪声过滤；
4. 卸载验证。
