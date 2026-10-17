# H02-E 包、接收端与施工用例重跑

固定源码独立快照：`D:/myprojecttool-local/C01/acceptance/20261017-h02e/source-ea4bd0a`。从 Git archive 提取 packages/scripts/tests/apps 及根构建文件，借用既有 node_modules；保存导出的助手字节，以同一提交的原始 Git LF blob 恢复后构建，不改施工工作树。

`check-delivery.mjs` 对比 0.2.3 包与四文件哈希、apply / sessions 导出，并经真实回环 HTTP 和 SQLite 验证 12 种白名单及 4 种禁止摘要、合法无归属记录待核对；结果见 [results](results.json)。未调用候选包 apply。

独立执行命令：

```text
node node_modules/typescript/bin/tsc --project tsconfig.json
node scripts/verification/plugin/build-plugin.mjs
node --test --test-reporter=tap build/tests/tests/collector/lag/pool/read-pool.test.js
node --test --test-reporter=tap build/tests/tests/service/collector/gates.test.js
```

测试使用各自进程的临时 LOCALAPPDATA/TEMP/TMP，并在 Node 父进程删除 PSModulePath 后启动测试子进程；没有修改系统变量/执行策略。日志：[pool 三项](pool-tests.log)、[服务八项](gates-tests.log)。pool 三项虽通过，readGate 没有调用且在途计数恒为 0，所以不能作为完整资源上限证明。

在上述编译/构建/解包完成后，从项目根运行：

```powershell
node docs/work-items/2026/C01/acceptance/h02e-review/delivery/check-delivery.mjs D:/myprojecttool-local/C01/acceptance/20261017-h02e/source-ea4bd0a D:/myprojecttool-local/C01/evidence/F09/myprojecttool-c01-collector-0.2.3.tgz D:/myprojecttool
```

未运行全部后端自测或真实宿主验证。工具版本、文件哈希和外部日志位置在 [manifest](../manifest.json)，合成身份只在内存与仓库外保护文件中存在。上级：[复核结论](../README.md)。
