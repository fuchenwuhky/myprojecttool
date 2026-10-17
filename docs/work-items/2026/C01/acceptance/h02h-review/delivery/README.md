# 交付来源与回归

check-service.mjs 沿用原七个服务探针，7/7 通过；check-delivery.mjs 核对重建插件四文件、包哈希和受限接收，均通过。调用参数沿用上一轮 COD，快照改为 5e91d06；脚本内固定提交已更新。

application-inspection.json 是对目录包的只读核查；application-rebuild.json 保存声明来源常量、40 个源映射文件和服务 bundle 独立重建比较。只验证目录包内容和服务 bundle，不宣称重建整个安装程序或启动成功。

unit.log 为一次 34/34，integration-first.log 为一次 132/132，均无跳过。产品采集源码未变；以前的独立故障注入结果保留为历史，不伪称本轮逐项再跑。上级：[结论](../README.md)。
