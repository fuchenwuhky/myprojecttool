# 包与服务入口补充检查

本节点属于 [H02-C 独立复核](../README.md)，唯一代码文件 `check-delivery.mjs`：比较已解包候选与独立重建，检查入口导出；再在隔离 SQLite 和回环 HTTP 上验证接收端实际行为，不装入 dsh。

先在独立源码快照编译 TypeScript、按上级说明构建、将候选四个常规文件解包至 `candidate-extract/package`，随后执行：

```powershell
node docs/work-items/2026/C01/acceptance/h02c-review/supplement/check-delivery.mjs D:/myprojecttool-local/C01/acceptance/20261017-h02c/source-cfc4cd9-78753287 D:/myprojecttool-local/C01/evidence/F09/myprojecttool-c01-collector-0.2.1.tgz D:/myprojecttool
```

[results.json](results.json) 保存脱敏事实；[h02b-tests.log](h02b-tests.log) 是重跑施工方七项用例的通过日志；[h02b-first-attempt.log](h02b-first-attempt.log) 保留首次环境差异导致的失败。入口用例命令为 `node --test --test-reporter=tap build/tests/tests/service/collector/gates.test.js`，由 Node 包装进程清除自身继承的 `PSModulePath` 后启动，`LOCALAPPDATA`、`TEMP`、`TMP` 均指向该独立快照新目录。未修改执行策略或全局环境。

只存稳定结果、哈希与合成文本，不存真实身份。测试数据留在仓库外受保护目录，不作为可迁移模板。构建日志、初次 CRLF 产物及所有材料哈希见上级 manifest；未添加安装或联网动作。
