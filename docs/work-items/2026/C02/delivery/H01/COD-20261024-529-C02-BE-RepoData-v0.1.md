# 仓库项目数据接入（COD-20261024-529）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261024-529-C02-BE-RepoData |
| 版本与日期 | 2026-10-23 21:4x，Asia/Shanghai |
| 分支 | `backend/C02`（本次仅数据与文档变更，无应用代码改动） |
| 用户反馈 | 各个页面还是显示没有数据 |

## 1. 原因

`myprojecttool 仓库` 项目登记后没有采集来源，也没有数据库任务/计划；它的 10 万+ 采集记录属于另一个项目（`C01 内部验证项目`），所以仓库项目各页显示 0/空态。

## 2. 处理（真实数据，非造数）

| 动作 | 结果 |
|---|---|
| 为仓库项目登记采集来源 | `source.register`（toolName `Qoder / Codex 会话`，entryKind `agent-log`，未限定根目录），sourceId `5c7463d0…` |
| 一键接入最近智能体 | `agent.autoConnect`：qoder +12、codex +2911、gemini +0、dsh 健康文件已探测 |
| 项目记录数 | **2,923**（待核对 2,923，新导入未绑定） |
| 项目节点 | 写入 `D:/myprojecttool/.c01/nodes.json`，3 个节点（页面与接口真实化 / 智能体采集接入 / 安装包构建与安装验证） |
| 计划页 | 仓库计划书 9 个文件（docs 下 plan 目录） |
| 证据页 | 仓库交付产物 76 个文件（docs 下 delivery 目录） |
| Git 页 | 真实提交 + 分支下拉（backend/C01、backend/C02、frontend/C01、c02-design-draft、codex/*） |

边界说明：`D:/myprojecttool` 是计划方仓库，本次只在其中新增 `.c01/nodes.json` 这一个产品数据文件（项目根规范），未改代码、未切分支、未提交。

## 3. 实测

```text
workbenchSummary: records 2923 / pending 2923
节点页：.line-node-card = 3，无“工序折线图暂无数据”
记录页：真实记录表格（发生时间/类型/摘要/状态）
```

## 4. 仍缺

1. 成员页：仓库项目没有角色与任务，新建任职会提示“缺少任务”；
2. 2,923 条待核对未归属；
3. 来源未启用（`setSourceEnabled` 对无根来源返回 SCOPE_DENIED，需产品层决定来源准入策略）。
