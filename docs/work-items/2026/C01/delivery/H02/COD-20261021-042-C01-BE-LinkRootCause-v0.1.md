# 真实联动候选链根因（COD-20261021-042）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261021-042-C01-BE-LinkRootCause |
| 版本与日期 | v0.1，2026-10-21，Asia/Shanghai |
| 依据 | STA-20261020-006、DEC-20261020-004 |
| 分支 | backend/C01 @`5bccb47`（本轮无代码改动） |
| 结论 | 候选链断在“发现窗口未开 + 许可根不匹配”，两者都不是代码缺陷，需用户/计划方定操作口径 |

## 1. 已证实的事实

| 证据 | 内容 |
|---|---|
| 复现 | 手工按插件格式 POST `/v1/session-candidate`（端口 55326、身份头 `x-c01-source-identity`、身份取自当前配置）→ `403 {"error":"SOURCE_UNVERIFIED"}` |
| 代码 | `discovery.ts:52-56`：无发现窗口或已过期即 `fail("SOURCE_UNVERIFIED")` |
| 开窗入口 | `source.ts:51`（注册来源带 `discoverySeconds`）与 `source.ts:95`（启用来源带 `discoverySeconds`）；前端 UI 源码中搜不到任何 `discoverySeconds` 调用 |
| 当前来源 | `79689aa7…`：`allowed_root=D:\myprojecttool-local\C01\real-session`、`discovery_expires_at=2026-10-19T08:15:02Z`（已过期）、`connection_state=unverified` |
| 当前会话 | cwd = `D:\myprojecttool`，不在上述许可根内 |
| 身份 | `source_identity` 最近一条 `created_at=2026-10-21T07:52:24Z`、`revoked_at=null`（身份本身有效） |
| 插件 | `byReason.candidate-failed`、`failed=2`，与手工复现一致 |

## 2. 为什么不继续盲试

- 开窗需要产品操作（注册/启用来源并传 `discoverySeconds`），前端界面没有该入口；
- 即使开窗，当前会话 cwd 与许可根不符，观察仍会被拒；
- 改库或直接改配置属“改真实数据/配置”，需用户批准，不在施工方自主范围。

## 3. 可执行方案

| 方案 | 内容 | 谁来做 |
|---|---|---|
| A | 在 dsh 中把工作区切到 `D:\myprojecttool-local\C01\real-session` 并在那里新开会话；由计划方确认发现窗口由哪一步打开（可能要经“注册来源”流程） | 用户开工作区 + 计划方定流程 |
| B | 在“工具关联”里注册一个新来源：允许根 = 当前工作目录，注册时带 `discoverySeconds`；随后候选/确认/事件即可走通 | 用户批准后由施工方执行 |
| C | 由计划方重新界定联动口径（例如允许在 real-session 工作区执行本轮复跑） | 计划方 |

## 4. 边界与现状

- 库未变（100040 行 / 32 空值）；未造数；未改配置；未关 dsh；前端进程 5 个、接收端端口 55326。
- 三段时间线、写操作闭环、页面显示均未执行，不写成通过。

## 5. 方案 B 复核（2026-10-21 16:15）

- 用户批准注册新来源后，用 CDP 读取“工具关联”页全部按钮：工作计划、工作记录、项目文件夹、成员与分工、工具关联、启用此来源×3、停用此来源、确认关联。
- **界面没有“新增/注册来源”按钮**，也没有“登记会话/开始发现”入口；discoverySeconds 在 UI 源码中无调用。
- 结论：B 在当前产物上也无法执行——开窗能力只有服务端函数，UI 未接入。需要前端补入口（或服务端在启用来源时给默认发现时长），属前端/计划方范围。
