# C02 S1 接口签名清单与 .c01 规范（草案 v0.1）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261023-502-C02-BE-S1Contract |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 依据 | STA-20261023-001 §2.4、CHK v0.3 §3 S1、PLN v0.1、DES v1.1、COD-20261023-047 |
| 状态 | 草案（S1 合同），供计划方复核；实现随后提交 |

## 1. 接口签名清单（新增/变更）

| 方法 | 参数 | 返回 | 错误分类 |
|---|---|---|---|
| `project.register` | `{ name, rootPath, c01?: { write: boolean } }` | `{ project: { id, name, rootPath, createdAt }, files: string[] }` | `VALIDATION_FAILED`、`SCOPE_DENIED`、`CONFLICT_VERSION` |
| `project.list` | `{}` | `{ items: [{ id, name, rootPath, createdAt, isCurrent }] }` | — |
| `project.setCurrent` | `{ projectId }`（信封 `expectedRevision?`） | `{ projectId, isCurrent: true }` | `SCOPE_DENIED`、`NOT_FOUND` |
| `directory.scan` | `{ projectId }` | `{ identified: number, pending: [{ path, reason }] }` | `SCOPE_DENIED`、`LIMIT_EXCEEDED` |
| `observation.assign`（S4 合同，同 COD-047 修订） | `{ projectId, observationId, planRevisionId, stageId, assignmentId }`（信封 `expectedRevision?`） | `{ observationId, stageId, pendingReview: false, revision }` | `SCOPE_DENIED`、`CONFLICT_VERSION`、`VALIDATION_FAILED` |

说明：

- 所有写方法由服务端强制校验项目/目录归属，页面不得绕过；
- `expectedRevision` 走请求信封，与 `setSourceEnabled`/`bindRun` 现有约定一致；
- `observation.assign` 只改归属与 `pending_review`，不改 `occurred_at`、`duplicate_count`；审计 `observation.assign`。

## 2. `.c01` 目录规范（提案，待计划方确认）

```
<项目根>/.c01/
  project.json   项目元数据（id、名称、创建时间、目录规范化路径、规范版本）
  plan.json      计划与阶段（当前计划版本、阶段列表、阶段状态）
  records.jsonl  追加式记录流（观察摘要、上报、证据索引；只追加不改写）
```

- 读写：仅服务端读写；页面只经 `project.*` 接口；
- 校验：存在性、JSON 可解析、必需字段齐全、`records.jsonl` 每行独立 JSON；
- 非法文件进入“待核对”而不是静默忽略；
- 扫描边界：只扫描项目根下 `.c01`，不做全盘扫描。

## 3. 项目切换隔离（S1 验收口径）

`project.setCurrent` 成功后：

1. 服务端会话状态切换到目标项目（不做跨项目读）；
2. 前端清空 `state` 中项目相关数据并重新拉取（计划、来源、观察、角色、任职）；
3. 证据：接口返回 + 切换后各只读接口的项目归属 + DOM 转录（顶栏项目名）。

## 4. 对 COD-20261023-047 的采用/修订

采用：`observation.assign` 字段、错误码、幂等、审计要求。
修订：`expectedRevision` 移到请求信封；审计 action 固定 `observation.assign`；明确不改时间与重复计数（理由见上）。

## 5. 待确认（随 S1 复核）

1. `.c01` 三文件命名是否按本提案；
2. “扫描识别”是否限定项目根内 `.c01`；
3. 项目切换验收是否需要 DOM 转录之外的接口证据。
