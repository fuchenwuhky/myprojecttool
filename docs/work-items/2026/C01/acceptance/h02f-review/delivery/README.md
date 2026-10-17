# 包来源与服务前置检查

- `check-delivery.mjs`：独立构建与候选逐字节比较、四文件/锁文件哈希、惰性导出检查，以及真实回环 HTTP/SQLite 的 12 允许 + 4 拒绝摘要探针。结果 `results.json`。
- `check-service.mjs`：第一轮七个业务反例，当前源码五过两败，结果 `service-results.json`。仅使用新建合成数据，不输出来源身份。
- `gates-tests.log`：施工方门禁用例在独立快照重跑，8/8，通过范围不含 F04/F05。
- `pool-tests.log`：施工方资源用例独立重跑，5/5；控制点有效性另由计划方探针验证。

固定编译目录 `D:/myprojecttool-local/C01/acceptance/20261017-h02f/source-d60323c`；包参数为 F09 外部目录的 0.2.4，仓库参数为 `D:/myprojecttool`。check-service 的第二个参数为外部结果 JSON 路径。

测试 Node 子进程使用隔离 LOCALAPPDATA/TEMP/TMP，进程内删除 PSModulePath；服务探针自行建立临时数据。没有修改系统环境，没有执行真实插件安装。上级：[独立结论](../README.md)。
