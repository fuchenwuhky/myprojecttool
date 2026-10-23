# 下一阶段验收证明（EVD-20261025-001）

| 字段 | 内容 |
|---|---|
| 文档编号 | EVD-20261025-001-C02-BE-NextPhaseAudit |
| 对应 | PLN-20261025-001、DES-20261025-001、CHK-20261025-001、DEC-20261025-001 |
| 版本与日期 | 2026-10-24，Asia/Shanghai |
| 分支 | `backend/C02` |
| 验收口径 | 网页版 http://127.0.0.1:8770/index.html（不打包） |
| 形式 | 文本证据（DOM 转录、命令输出、哈希、库查询） |

## 1. 九页审计（对运行版强制重载）

```text
project-select :: len=739   blocks=[c02-project-select]      visibleEmpty=[]
workbench      :: len=599   blocks=[c02-workbench-page]      visibleEmpty=[]
nodetree       :: len=575   blocks=[c02-nodes-page]          visibleEmpty=[]
raw-records    :: len=7024  blocks=[c02-records-page-done]   visibleEmpty=[]
artifacts      :: len=14833 blocks=[c02-artifacts-page]      visibleEmpty=[]
plans          :: len=527   blocks=[]（模板渲染计划）         visibleEmpty=[]
git            :: len=4502  blocks=[c02-git-page]            visibleEmpty=[]
team           :: len=429   blocks=[c02-team-page]           visibleEmpty=[]
settings       :: len=1313  blocks=[c02-settings-page]       visibleEmpty=[]
```

## 2. 新面板审计

```text
文档馆：8 个分类，50 行（默认分类），点行开正文
搜索：“开工” → 50 条命中，含文件名与正文片段
消息中心：未读 0 / 共 1（已全部已读）
智能体签名：1 条
新建项目面板：可打开
```

## 3. 各阶段证据

| 阶段 | 证据 |
|---|---|
| S1 初始化 | `createAndInit` 在 `D:/myprojecttool-local/C02/init-test` 建出 10 个文件（.c01、GOV 副本、3 套模板）；同目录再建 → CONFLICT_VERSION；向导 UI 建出“向导测试项目”；`project.remove` 移除两个测试项目，剩余 2 个真实项目 |
| S2 文档馆 | 分类 8 / 列表 515（全量索引）/ 搜索 50 命中 / 点行正文 408–1355 字符 |
| S3 编辑 | 两次保存：`prevSha bf399d20 → newSha c403aa28`，备份 `docs/collaboration/_c02-edit-test.md.bak`（磁盘存在）；越界 `../evil.md` → INVALID_INPUT；UI 源/预览/保存均存在；测试文件已删 |
| S4 通知 | `sync` 首次 created=1（`event_msg · task_complete`），再次 created=0（唯一键）；消息中心未读 1→0；`notifyDesktop` 返回 `{shown:true}` |
| S5 签名 | 签名写入 ok，`signatureHash 40cb692900f5…`；重复写入 CONFLICT_VERSION；签名面板 1 条；文档正文底部徽章“签名：dsh · deepseekv4.1flash · 40cb692900f5…” |

## 4. 检查

typecheck 通过；单元 38/38；结构 issues 0；doc-links 222/0；secrets 0。

## 5. 未完成（已知）

1. 托盘未读角标（S4 附加项，非 CHK 必需）；
2. 记录页签名徽章（签名按产出文件维度，需先定记录↔产出映射）；
3. 文档尾部签名块自动追加（DES 标注为可选，未做）；
4. 打包（按用户要求暂缓）。
