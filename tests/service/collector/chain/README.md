# 采集断链修复用例

- `renewal.test.ts`：G1a／G1b 配置层反例、G2 续期与失败重试、G4 无上下文只留一条可查原因、G5 按插件真实 `counters` 结构判链（计数增长不重复写、恢复翻转）。
- `plugin-repro.test.ts`：G1b 的真插件入口复现——空身份时 `counters.sent` 恒 0、`byReason.config` 增长，重写配置后恢复发送；健康文件用隔离的 `LOCALAPPDATA`。
- `fingerprint.test.ts`：G3 窄做法——两个数据目录实例各自采信自己的指针，一方停用不让另一方变成空身份；旧指针（无指纹）仍可回退。

全部在隔离工作区与临时配置根里跑，不读写 `%APPDATA%`／`%LOCALAPPDATA%` 真实目录（真插件用例临时改写本进程 `LOCALAPPDATA` 后恢复）。
