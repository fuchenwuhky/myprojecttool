# H02-L 撤回与交付检查

本目录直属 4 个脚本，均为计划方检查工具，不安装插件或操作真实 profile。

| 脚本 | 对象与参数 |
|---|---|
| check-restore-boundaries.mjs | 原缩进注释、顶格注释两例；隔离源码目录、结果 JSON 路径 |
| check-backup.mjs | 原加密备份、空行完整移除、其他值保留、损坏拒绝四项；参数同上 |
| check-positions.mjs | 前/中/后位置，顶格注释、空行、邻接内容、用户后续设置、四文件 dry-run；参数同上 |
| check-artifacts.mjs | 固定 1548f01 与此前应用/插件输入、交付字节核对；路径在脚本内固定，无参数 |

前两个沿用 H02-K 的检查逻辑，仅换固定提交与隔离目录；位置检查使用合法简单 YAML 序列，精确比较应保留的全文，包括外侧注释和空行。没有外部 YAML 解析器，不宣称覆盖任意 YAML 写法。所有 DPAPI 输入为合成占位数据。

复现示例：

```powershell
node docs/work-items/2026/C01/acceptance/h02l-review/recovery/check-positions.mjs D:/myprojecttool-local/C01/acceptance/20261017-h02l-review/source-1548f01 D:/myprojecttool-local/C01/acceptance/20261017-h02l-review/positions-results.json
```

测试进程单独清除 PSModulePath、使用隔离临时目录；系统环境与执行策略未改。生成的备份只在仓库外。产物只解包读取，不执行插件入口。[本轮判定](../README.md)。
