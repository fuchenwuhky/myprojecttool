# 授权链专项测试

本目录验证“可信授权 → 候选确认 → 配置导出 → 服务接收归属”四处一致（H02-H / G01～G03）。

- [grant-chain.test.ts](grant-chain.test.ts)：撤销授权不能登记、撤销后来源停用与接收拒绝、过期候选不得补认、声明式运行不得获得接收归属。
- 用例只走真实派发入口、真实 SQLite 与回环 HTTP；故障控制只改合成数据库中的 `revoked_at` 与两个到期字段，不改产品逻辑。
- 相关源码：`packages/service/permissions/scope.ts`（有效授权）、`packages/service/sources/revocation.ts`（撤销联动）、
  `packages/service/observations/discovery.ts`（确认入口窗口）、`packages/service/observations/observation.ts`（接收归属）。
