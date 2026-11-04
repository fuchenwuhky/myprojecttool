# 采集断链修复用例

`renewal.test.ts` 覆盖 STA-20261104-002 的 G1／G2／G4／G5：

- G1a：过期配置被插件判为 `CONFIG_EXPIRED`，服务侧没有重写记录；
- G1b：空身份配置判为 `IDENTITY_MISSING`，重写后才恢复可采；
- G2：临期续期使 `issuedAt` 变新、`expiresAt` 后延（仍 12 小时），未临期不写；
- G2 失败：写配置抛错时审计留 `CONFIG_RENEW_FAILED`，修好后同一时点仍能续；
- G4：无上下文时续期与启动恢复各留一条 `COLLECTOR_CONTEXT_MISSING`，成功路径不多写；
- G5：健康汇总写进既有审计表（`collector.health`），数值变化才新写，断链→恢复时 `result` 由 failed 变 succeeded。

全部在隔离工作区与临时配置根里跑，不读写 `%APPDATA%`／`%LOCALAPPDATA%` 真实目录。
