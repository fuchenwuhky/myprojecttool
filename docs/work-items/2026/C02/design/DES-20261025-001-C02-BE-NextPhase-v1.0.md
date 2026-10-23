# 下一阶段施工图（DES-20261025-001）

| 字段 | 内容 |
|---|---|
| 文档编号 | DES-20261025-001-C02-BE-NextPhase |
| 版本与日期 | 2026-10-24，Asia/Shanghai |
| 对应计划 | PLN-20261025-001 v0.1 |
| 决定依据 | DEC-20261025-001 |
| 状态 | **待用户确认施工图**；确认后直接开工 |
| 范围 | 项目初始化、协作约定/模板下发、文档馆、完成通知、智能体签名 |

## 1. 总体结构

```
主进程(main)  ——  通知桥(Notification/Tray)  ——  IPC 通道
   │
服务进程(service) —— 项目/文档/签名/通知 业务与 SQLite
   │
渲染层(renderer/c02) —— 向导页、文档馆(P11)、消息中心、记录页签名列
```

- 文件类操作（初始化项目、保存文档、写签名块）在**服务进程**执行，统一做路径校验与审计；
- 系统通知与托盘在主进程，通过 IPC 推送 `notification.created`，渲染层只消费；
- 编辑器在渲染层，保存走 `docs.save`。

## 2. 数据模型（新增表，schema 版本 +1）

```sql
CREATE TABLE agent_signature (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, task_id TEXT, assignment_id TEXT,
  source_id TEXT, session_ref TEXT, agent TEXT NOT NULL, tool TEXT NOT NULL, model TEXT NOT NULL,
  started_at TEXT, finished_at TEXT NOT NULL, artifacts_json TEXT NOT NULL,
  artifacts_hash TEXT NOT NULL, signature_hash TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE notification (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL, kind TEXT NOT NULL,
  source_id TEXT, session_ref TEXT, event_key TEXT NOT NULL, title TEXT NOT NULL,
  body TEXT, target_page TEXT, created_at TEXT NOT NULL, read_at TEXT
);
CREATE UNIQUE INDEX idx_notification_event ON notification (event_key);
```

## 3. 接口（新增，写入/读取分离）

| 接口 | 方向 | 入参 | 出参/行为 |
|---|---|---|---|
| `project.createAndInit` | 写 | name, rootDir, remoteUrl?, options{agreement,templates,examplePlan} | 建目录结构、写 `.c01`、GOV 副本、模板；登记并设为当前；返回 `created[]` 文件清单 |
| `project.initExisting` | 写 | projectId | 对已登记但缺 `.c01` 的项目补初始化，不覆盖已有文件 |
| `templates.list` | 读 | — | 内置模板清单（id/名称/文件数/版本） |
| `templates.apply` | 写 | projectId, templateId, targetDir? | 复制模板到项目 `templates/`，返回写入清单 |
| `docs.tree` | 读 | projectId | 分类树（decisions/plan/delivery/acceptance/handoff/route/collaboration/templates/other） |
| `docs.list` | 读 | projectId, category?, query? | 文件清单（路径/大小/更新时间/标题首行） |
| `docs.read` | 读 | projectId, path | 正文（≤300KB，白名单扩展名） |
| `docs.save` | 写 | projectId, path, content | 备份原文件、写新内容、返回前后 sha256 与字节数、写审计 |
| `docs.search` | 读 | projectId, query, limit | 文件名 + 正文命中（返回片段） |
| `notifications.list` | 读 | projectId, unreadOnly? | 通知列表 |
| `notifications.markRead` | 写 | projectId, id? / all | 标记已读 |
| `signature.list` | 读 | projectId, taskId? | 签名列表（含哈希） |
| `signature.create` | 写 | projectId, taskId, assignmentId, sourceId, sessionRef, agent, tool, model, startedAt, finishedAt, artifacts[] | 生成并入库签名；可选把签名块追加到指定文档 |

## 4. 项目初始化（S1）文件规格

```
<rootDir>/
  .c01/
    project.json      { id, name, createdAt, cycles:[{id,label}], directory, remoteUrl }
    roles.json        { roles: [] } 或按勾选写入内置角色
    nodes.json        { nodes: [] } 或按模板生成
  docs/
    collaboration/GOV-0001-协作约定-v<ver>.md   （只读副本，头部含 source/sha256/syncedAt）
  templates/
    frontend/         （前端页面模板）
    delivery/         （COD/EVD 模板）
    plan/             （计划模板）
  README.md           （项目入口：名称、当前周期、约定位置、模板位置）
```

规则：目录已存在同名文件 → 跳过并记 skipped；`.c01` 已存在 → 拒绝并提示“接入已有项目”。

## 5. 文档馆（S2/S3，P11）

- 布局：左分类树（含数量）+ 中列表（路径/大小/更新/标题）+ 右正文渲染；
- 顶部：搜索框（文件名+正文，命中高亮）；
- 编辑：点击“编辑”切换为“Markdown 源 + 实时预览”双栏；保存前显示 diff 摘要（+N/-M 行）；
- 保存：`.bak`（同名 `.bak` 覆盖上一份）+ 审计（action=docs.save，前后 sha256）；不自动 Git 提交；
- 安全：`docs.save` 只接受 `docs/` 与 `templates/` 下 `.md/.json/.txt/.log`，拒绝符号链接越界；
- 大文件：>300KB 只读预览，不给编辑。

## 6. 完成通知（S4）

- 采集侧在“实时新增”事件时判断完成信号：
  - dsh：插件事件 `task_complete`/会话结束；
  - Qoder/Codex/Gemini：会话最后事件为完成类且静默 ≥10 分钟；
- 生成 `notification`（event_key = sourceId+sessionRef+eventSequence 或 sessionRef+lastEventTime），唯一索引去重；
- 服务进程通过 IPC 通知主进程 → `new Notification()` + 托盘角标 +1；
- 渲染层消息中心（右上角铃铛）：未读列表、点击跳转记录/文档并标记已读；
- 批量导入（脚本/一次性扫描）不产生通知，仅实时通道产生。

## 7. 智能体签名（S5）

- 触发：任务完成、文档交付、证据产出；
- 签名内容：agent、tool、model、sourceId、sessionRef、assignmentId、taskId、startedAt/finishedAt、artifacts[{path,sha256,bytes}]、signature_hash（对上述规范化 JSON 的 sha256）；
- 落盘：`agent_signature` 表；可选文档尾部签名块：

```md
<!-- agent-signature
id: <uuid>
agent: dsh / deepseekv4.1flash
task: <taskId>
session: <sessionRef>
finished: <ISO>
artifacts: path#sha256, ...
signature: <sha256>
-->
```

- 页面：记录页“签名”列（有无 + 点击查看）；文档馆正文底部显示签名徽章；签名只追加，更正另起一条并引用原签名。

## 8. 分阶段与自验

| 阶段 | 交付 | 自验证据 |
|---|---|---|
| S1 | createAndInit / initExisting / templates | 新建空目录后文件清单+哈希；重复创建 skipped 输出 |
| S2 | docs.tree/list/read/search + P11 浏览 | 分类数量与磁盘一致；打开 3 份文档哈希一致 |
| S3 | docs.save + 编辑 UI | 保存前后 sha256、`.bak` 存在、审计可查、越界路径被拒 |
| S4 | 完成通知 + 消息中心 | 模拟完成事件 → 通知 5 秒内出现、唯一索引去重、历史导入不触发 |
| S5 | signature.create/list + 页面徽章 | 签名含产出哈希、页面可核验、重复写入被拒 |

## 9. 兼容与迁移

- schema 版本 +1，新增两表，不改既有表；老库自动建表；
- 既有项目（C01 项目、仓库项目）可手动执行 `initExisting` 补 `.c01`/约定/模板；
- 现有页面不变，新增 P11 与消息中心入口。

## 10. 风险与不做

- 系统通知权限失败 → 降级消息中心；
- 编辑器不做富文本（第一版），避免一次做重；
- 不自动提交 Git、不跨项目写、不覆盖已有文件；
- 签名不写外部服务，仅本地库与项目文件。
