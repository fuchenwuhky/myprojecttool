# 全量数据验收证明（EVD-20261024-002）

| 字段 | 内容 |
|---|---|
| 文档编号 | EVD-20261024-002-C02-BE-FullDataAudit |
| 对应 | PLN-20261024-001、COD-20261024-533 |
| 版本与日期 | 2026-10-23 23:5x，Asia/Shanghai |
| 版本 | `0.1.0-internal.10`（安装版） |
| 形式 | 文本证据：逐页审计输出、数据计数、安装哈希 |

## 1. 九页审计（对安装版运行实例，headless 强制重载）

```text
project-select :: len=739   blocks=[c02-project-select]      visibleEmpty=[]
workbench      :: len=600   blocks=[c02-workbench-page]      visibleEmpty=[]  summary=真实汇总/刷新
nodetree       :: len=575   blocks=[c02-nodes-page]          visibleEmpty=[]
raw-records    :: len=7024  blocks=[c02-records-page-done]   visibleEmpty=[]
artifacts      :: len=14833 blocks=[c02-artifacts-page]      visibleEmpty=[]
plans          :: len=527   blocks=[]（模板自身渲染计划列表与正文） visibleEmpty=[]
git            :: len=4502  blocks=[c02-git-page]            visibleEmpty=[]
team           :: len=429   blocks=[c02-team-page]           visibleEmpty=[]
settings       :: len=1313  blocks=[c02-settings-page]       visibleEmpty=[]
```

结论：9/9 页面无可见空态；计划页由模板渲染（不再需要注入块）。

## 2. 数据核对（仓库项目 `7ec159e3…`）

| 指标 | 值 | 来源 |
|---|---|---|
| 记录总数 | 2,923 | observation |
| 类型分布 | tool_activity 2917 / session_start 6 | observation.kinds |
| 会话分布 | 1720 / 1191 / 12 | observation.sessions |
| 任务 / 阶段 | 1 / 3 | task、plan_stage |
| 角色 / 任职 | 1 / 1（后端施工 在职 1） | role、assignment |
| 来源 | 1（启用 0） | source |
| 文档 | plan 9 / delivery 57 / acceptance 144 / decisions 39 / handoff 26 / route 104 / other 136 | docs.index |
| Git 分支 | 92（main 1 / backend 2 / frontend 1 / c02 设计 1 / codex 87） | git.read |

## 3. 安装产物

| 文件 | SHA-256 |
|---|---|
| Setup.exe（0.1.0-internal.10） | `7D922CFB1A754278FA500B11CB8412D02C806316A9D3D1E7D1365D7A83E166C3` |

`Setup.exe --silent` 退出码 0；安装后实测记录页 `已加载 100 / 共 2923 条`、证据页真实清单、可见“恢复示例”按钮 0。

## 4. 检查

typecheck 通过；单元 38/38；结构 issues 0；doc-links 203/0；secrets 0。
