# 交付与恢复准备复核

本目录 4 个脚本，均不安装候选、不启动应用、不读取真实 profile。

| 文件 | 用途与边界 |
|---|---|
| check-service.mjs | 保留原 7 项服务检查，合成数据库与请求 |
| check-delivery.mjs | 固定 0.2.5 包与四文件、明确 CRLF 检出形式，接收端白名单及无归属记录；不调用插件入口 |
| check-backup.mjs | 输入隔离源码根及结果路径，只创建合成 profile；核对保护、空行条目移除、其他字段保留和备份损坏拒绝 |
| check-test-guard.mjs | 输入隔离源码根及输出目录；只修改已编译的独立副本，注入保留旧结果错误，比对现有/恢复原断言的测试，finally 还原并校验字节 |

后两项示例：

```powershell
node docs/work-items/2026/C01/acceptance/h02j-review/delivery/check-backup.mjs D:/myprojecttool-local/C01/acceptance/20261017-h02j/source-f380d17 D:/myprojecttool-local/C01/acceptance/20261017-h02j/backup-results.json
node docs/work-items/2026/C01/acceptance/h02j-review/delivery/check-test-guard.mjs D:/myprojecttool-local/C01/acceptance/20261017-h02j/source-f380d17 D:/myprojecttool-local/C01/acceptance/20261017-h02j
```

测试故意错误仅用于证明断言是否有效，不能与生产缺陷混为一谈。完整单元/集成运行在注入之前，结果分别为 36/36、143/143；本目录日志副本仅去除行尾空白及末尾空行，原始日志在仓库外保留并由 manifest 记录哈希。restore-mutant 日志只输出布尔断言，避免把合成身份内容写入报告。

应用读取、独立构建及换行重建脚本在仓库外证据根，由 manifest 索引；应用从未启动。判定：[H02-J](../README.md)。
