# 交付与恢复准备复核

本目录 5 个脚本：check-service 保留 7 项服务检查；check-delivery 核对 0.2.5 及摘要接收；check-backup 重跑上轮 4 项合成备份/撤回；check-test-guard 在独立编译副本故意保留旧结果并验证当前测试能检出；check-restore-boundaries 检查两种合法注释布局下的完整撤回。

check-backup/check-restore-boundaries 的参数为隔离源码根、结果 JSON 路径；check-test-guard 的参数为隔离源码根、证据输出目录。check-service 参数同前；check-delivery 参数为隔离源码根、候选 tgz、计划方仓库根。示例：

```powershell
node docs/work-items/2026/C01/acceptance/h02k-review/delivery/check-restore-boundaries.mjs D:/myprojecttool-local/C01/acceptance/20261017-h02k-review/source-0699a0b D:/myprojecttool-local/C01/acceptance/20261017-h02k-review/boundary-results.json
```

边界探针比较完整非注释剩余行；不使用外部 YAML 解析器，不依赖安装软件。测试均在仓库外新建合成文件，备份是真实 DPAPI 密文，但输入只有占位数据。恢复函数只修改这些合成文件。

单元 38/38、集成 143/143 完整首轮通过，且先于故意错误注入执行。guard-current-mutant.log 的退出 1 是预期，说明 T01 已能检出错误；探针 finally 逐字节还原两个编译文件。仓库日志副本只去除行尾空白及末尾空行，原始输出在外部证据根。

应用读取、构建和包重建脚本见 manifest 的外部文件索引，未启动应用或插件。结果：[复核报告](../README.md)。
