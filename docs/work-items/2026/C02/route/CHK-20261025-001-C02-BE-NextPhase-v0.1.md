# 下一阶段施工清单（CHK-20261025-001）

| 字段 | 内容 |
|---|---|
| 文档编号 | CHK-20261025-001-C02-BE-NextPhase |
| 版本与日期 | 2026-10-24，Asia/Shanghai |
| 对应 | PLN-20261025-001、DES-20261025-001、DEC-20261025-001 |
| 分支 | `backend/C02` |
| 状态 | 施工图待用户确认；确认后逐项勾选 |

## S1 项目创建与初始化

- [ ] `project.createAndInit`：校验名称/目录、生成 `.c01`（project/roles/nodes）、写 `docs/collaboration/` GOV 副本（含 source/sha256/syncedAt）、按选项写 `templates/` 与 README
- [ ] `project.initExisting`：对已登记项目补初始化，已有文件记 skipped，不覆盖
- [ ] 目录已有 `.c01` → 拒绝并提示“接入已有项目”
- [ ] `templates.list/apply`：内置前端页面/COD-EVD/计划模板
- [ ] 向导页：名称、原生目录选择、选项勾选、文件清单预览、结果页
- 验收：空目录创建后列文件清单与哈希；重复创建输出 skipped；越界路径被拒

## S2 文档馆浏览

- [ ] `docs.tree`：分类（decisions/plan/delivery/acceptance/handoff/route/collaboration/templates/other）+ 数量
- [ ] `docs.list`：路径/大小/更新时间/标题首行
- [ ] `docs.read` 复用并限 300KB；白名单扩展名
- [ ] `docs.search`：文件名 + 正文命中，返回片段
- [ ] P11 页面：左树/中列表/右渲染；搜索框；签名徽章位
- 验收：分类数量与磁盘一致；随机 3 份文档正文与文件哈希一致

## S3 文档编辑

- [ ] `docs.save`：路径校验、`.bak` 备份、写审计（前后 sha256/字节数）
- [ ] 编辑 UI：Markdown 源 + 实时预览；保存前显示 diff 摘要
- [ ] 只允许 `docs/`、`templates/` 下 `.md/.json/.txt/.log`
- [ ] 不自动 Git 提交；提供“保存并提交”开关（默认关）
- 验收：保存后哈希变化、`.bak` 存在、审计可查、越界与超限被拒

## S4 完成通知

- [ ] 完成判定：dsh 完成类事件；三家会话末事件完成 + 静默 10 分钟；手动标记兜底
- [ ] `notification` 表 + event_key 唯一索引去重
- [ ] 主进程系统通知 + 托盘角标；渲染层消息中心（未读/已读/跳转）
- [ ] 历史导入不产生通知
- 验收：模拟完成事件 5 秒内出现通知；同事件不重复；历史扫描 0 通知

## S5 智能体签名

- [ ] `agent_signature` 表与 `signature.create/list`
- [ ] 签名内容：agent/tool/model/source/session/assignment/task/起止时间/产出哈希/signature_hash
- [ ] 文档尾部签名块（HTML 注释，不破坏渲染）；记录页“签名”列；文档馆徽章
- [ ] 重复写入被拒；更正另起一条并引用原签名
- 验收：一次真实任务签名含产出路径与 sha256，页面可核验

## 通用要求（每阶段）

- [ ] COD + EVD 文本成对，推送 `origin/backend/C02`
- [ ] typecheck、单元、结构、doc-links、secrets 全绿
- [ ] 目录 ≤5 文件、单文件 ≤500 行、函数说明齐全
- [ ] 不改主分支历史、不覆盖项目文件、不跨项目写
