# 插件资源与清理回归

沿用前轮三个计划方探针，仅固定源码更新为 160a033：check-resources 验证初读资源、单次结算和卸载等待；check-ownership 验证内部读、监听和真实计数；check-cleanup 验证超时、取消、异常、无效指针结束路径。对应 results.json、ownership-results.json、cleanup-results.json。

全部保持通过；插件输入未变化。参数为仓库路径与仓库外输出目录，每轮新建合成数据。退出码不替代逐项观察结果。上级：[结论](../README.md)。
