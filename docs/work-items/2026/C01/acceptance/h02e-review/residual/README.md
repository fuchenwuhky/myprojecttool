# H02-E 资源归属与反例

- [check-resources.mjs](check-resources.mjs)：重跑上轮初读跨轮上限、内部读迟到单次结算、卸载结束等待；三项具体探针本轮通过，见 [results](results.json)。
- [check-ownership.mjs](check-ownership.mjs)：放行初读并扣住内部读以检验完整调用链，检查完成后取消监听数量，并核实 readGate / pointerReadsInFlight 是否真的使用；三项未通过，见 [ownership-results](ownership-results.json)。

所有根目录均由上级 fixture 新建，真实文件函数计数保持到实际完成；每项释放所控任务并恢复标准库。gate 验证只是设置公开测试字段，未修改产品实现。脚本退出码与产品 pass 分开。上级：[复核结论](../README.md)。
