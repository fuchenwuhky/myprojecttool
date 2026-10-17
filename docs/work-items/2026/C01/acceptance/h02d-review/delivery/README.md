# H02-D 候选来源与接收端证明

`check-delivery.mjs` 对比固定源码重建的 0.2.2 包，核对四个文件、Git 助手 blob、包导出，并直接向独立回环入口提交 12 种允许摘要及 4 种禁止摘要，检查 SQLite 记录和未绑定状态。结果见 [results.json](results.json)。

隔离源码根 `D:/myprojecttool-local/C01/acceptance/20261017-h02d/source-698a0b2`。使用 `git archive` 导出 packages/scripts/tests/apps 与根构建文件，借用后端现有 node_modules；恢复固定 Git LF 助手后执行 `node scripts/verification/plugin/build-plugin.mjs`。候选解包先核对文件清单均在 package 内，未安装或激活。

类型检查：`node node_modules/typescript/bin/tsc --project tsconfig.json`。受影响用例：`node --test --test-reporter=tap build/tests/tests/service/collector/gates.test.js`，由独立 Node 子进程清除 PSModulePath、指定临时 LOCALAPPDATA/TEMP/TMP。日志与最终计数见 [gates-tests.log](gates-tests.log)；其他检查及外部文件哈希见 [manifest](../manifest.json)。不是整套后端测试或宿主验证。

重跑比较命令（需先准备上述独立编译/重建/解包目录）：

```powershell
node docs/work-items/2026/C01/acceptance/h02d-review/delivery/check-delivery.mjs D:/myprojecttool-local/C01/acceptance/20261017-h02d/source-698a0b2 D:/myprojecttool-local/C01/evidence/F09/myprojecttool-c01-collector-0.2.2.tgz D:/myprojecttool
```

本脚本不读取真实身份文件，动态合成身份只在内存与仓库外加密配置存在。上级：[结论](../README.md)。
