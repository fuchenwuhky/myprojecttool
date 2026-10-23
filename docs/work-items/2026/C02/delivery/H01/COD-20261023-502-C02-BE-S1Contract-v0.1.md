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

## 2. `.c01` 目录规范（已由计划方 2026-10-23 定稿，见 §6；本节的 plan.json/records.jsonl 提案作废）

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


## 6. 计划方三项答复与合同修订（2026-10-23：PLN v0.1 §5、DES v1.1 §5.1、CHK v0.3 §4/§5）

### 6.1 `.c01` 三文件名（答复 1）

- 定稿：`.c01/project.json`（项目与周期登记）、`.c01/roles.json`（任职登记、开工上报写入）、`.c01/nodes.json`（节点清单、状态与归属，开工/交付时更新）。
- 计划文本放 `plans/`（Markdown 文件）；原始记录仍存库内 observation，不设独立 JSON 记录。
- 写操作白名单只写 `roles.json`/`nodes.json`，字段按 PLN §5 末款；`project.json` 由登记流程生成。
- 修订：本文件 §2 与 §1 中 `plan.json`/`records.jsonl` 的提案作废，接口参数不变。

### 6.2 扫描范围（答复 2）

- 只扫**已登记且已打开的项目根**，范围永不超出项目根，不做全盘扫描。
- 扫描对象：`<项目根>/.c01` 三文件的结构与字段校验；另扫 `plans/handoff/delivery/acceptance/evidence/<节点编号>/` 子目录的规范符合性与引用核对（对不上、字段不合规、引用缺失 → 进待核对并写明原因，PLN §5）。
- 桥层不得暴露任意路径读取能力；P06 证据预览受读白名单约束，另行按白名单约束。

### 6.3 项目切换验收证据（答复 3）

除 DOM/DevTools 转录外，必须含**接口级与库只读证据**（A01「来回切换无残留、数据一致」须由服务/库证明）：

1. `project.list` 与 `project.setCurrent` 桥接口响应转录（切换前后当前项目指针、渲染层控制台可读）；
2. 切换后 `node.tree` 等接口响应显示数据已切到新项目；
3. 库只读对照：两个项目各自的节点/记录计数与归属，切换前后各一次；
4. 无效项目 id 注册/切换的错误输出示例 + 已登记项目列表不变；
5. 各页 DevTools 转录证明筛选、搜索、选中项、页签无残留并全量跟随新项目。
