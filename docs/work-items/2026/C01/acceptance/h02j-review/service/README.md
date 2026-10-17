# 服务与撤销复核脚本

固定源码 `f380d178e8c8985532bfe26d960f1e81e38fa806`；本目录 5 个脚本。

| 文件 | 用途 |
|---|---|
| fixture.mjs | 在仓库外构造合成项目、数据库、运行目录与服务依赖 |
| check-revocation.mjs | 保留上轮 V01～V03 撤销与正常路径检查 |
| check-authority.mjs | 授权、确认、接收归属的 11 项检查 |
| check-assignment.mjs | 当前绑定任职的 3 项补查 |
| check-retry.mjs | 原 V04～V06 六项观察，以及历史误报成功、无失败标记的普通请求补偿 |

执行前从固定 Git 导出源码、复用依赖并运行 TypeScript 编译；保护助手使用 Git 原 LF 字节。脚本顶部固定隔离目录为 `D:/myprojecttool-local/C01/acceptance/20261017-h02j/source-f380d17`，不传入真实项目或 profile。依次以 Node 运行检查文件，结果保存在本轮仓库外根，再把脱敏结果归档至此。执行时仅清除测试 Node 子进程的 PSModulePath，不改全局环境。

retry-original-results.json 是扩展历史用例前的原 6 项结果；retry-results.json 是包含同 6 项及新增历史路径的完整结果。检查必须看 pass 字段，不能只看进程退出码。文件占用仅作用于合成加密文件，子进程经标准输入正常释放；不控制真实宿主。

判定：[H02-J](../README.md)；环境与工具：[COD v1.12](../../COD-20261015-010-C01-BE验收工具与证据-v1.12.md)。
