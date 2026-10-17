# 服务与撤销复核

固定源码 `0699a0bf2d6d83c6e6e66f443b07bf8f2bfb7ca4`。本目录 5 个脚本沿用 H02-J：fixture 提供合成服务环境；check-retry 验证历史补偿和原六项；check-revocation/check-authority/check-assignment 保留原 6/11/3 项。

每个检查脚本以 Node 运行，参数依次为：独立源码根、结果 JSON 路径。示例：

```powershell
node docs/work-items/2026/C01/acceptance/h02k-review/service/check-retry.mjs D:/myprojecttool-local/C01/acceptance/20261017-h02k-review/source-0699a0b D:/myprojecttool-local/C01/acceptance/20261017-h02k-review/retry-results.json
```

先从固定 Git 导出并编译，保护助手使用 Git LF 原件。fixture 只调整本测试进程的 LOCALAPPDATA/TEMP/PSModulePath，使用合成项目和受保护文件。测试锁由自有 PowerShell 子进程施加并正常释放。必须读取每项 pass，不能只看进程退出码。所有当前结果均通过。

没有实际宿主或应用重启；详细范围见 [复核报告](../README.md)。上级目录：[H02-K](../README.md)。
