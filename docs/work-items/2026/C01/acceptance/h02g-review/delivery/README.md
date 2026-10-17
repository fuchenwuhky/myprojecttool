# 包、原七个反例与套件结果

- check-delivery.mjs：固定 160a033 独立构建与原 0.2.4 对照，四文件哈希及 12 允许/4 拒绝摘要；结果 results.json。
- check-service.mjs：原七个服务反例全部通过，结果 service-results.json；不能代替新 service 节点的完整权限边界。
- integration-first.log：独立快照的首次完整集成运行，128/128，无跳过；施工方报告的两个历史不稳定用例本轮均通过。
- unit.log：同一快照单元 34/34。
- unit-snapshot-missing-fixture.log：首次单元启动漏带两个已有许可证 JSON 的环境失败；从同一固定提交补齐后才有上述 34/34，未改产品及测试代码。

运行快照：`D:/myprojecttool-local/C01/acceptance/20261017-h02g/source-160a033`。沿用现有依赖，不在施工目录构建或安装。应用数据和临时数据在隔离目录；进程内清除 PSModulePath，不改系统设置。上级：[结论](../README.md)。
