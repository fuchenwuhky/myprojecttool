# 后端第一轮独立验收证据

固定目标：`7596d61dd9c42d2007057832a3c42ca11904372d`。本目录与施工方原 EVD 分开，不覆盖原结果。

| 文件 | 用途 |
|---|---|
| `service-findings.json` | 7 个隔离场景的实际结果；不是通过报告 |
| `plugin-findings.json` | 原插件、模拟宿主回调、真实本机 HTTP 的断线与状态复现；不冒充真实 dsh |
| `live-readonly.json` | 真实数据库的有限字段只读核对，无原始会话正文或凭证 |
| `backend-history-scan.json` | 新增历史文本扫描及单独私钥头测试文字的误报分类；4 个二进制对象不在文本规则范围 |
| `manifest.json` | 上述结果/脚本与仓库外检查日志的完整性索引、环境和执行状态 |
| `reproduce-service.mjs` | 隔离复现 F01～F06/F08，所有数据为测试样例 |
| `reproduce-plugin.mjs` | 隔离复现 F07，另记录候选和观察类型；不启动或控制 dsh |

## 复跑方式

先在独立目录检出固定目标，执行 `npm run deps:install` 和 `npm run build:tests`。然后使用 Node 24.14.0，分别运行：

```text
node <本目录>/reproduce-service.mjs <独立检出目录> <仓库外输出目录>/service-findings.json
node <本目录>/reproduce-plugin.mjs <独立检出目录> <仓库外输出目录>/plugin-findings.json
```

脚本仅在测试子进程中去掉 PowerShell 模块路径环境差异，并用新建临时目录保存测试数据；不打印来源身份、不连接真实 dsh。返回 0 表示复现执行完成，必须对照预期/实际判断是否修复；它们是独立证明脚本，不代替正式回归测试。插件脚本会在本次编译产物旁补固定助手；重复运行先用新的独立编译目录，不覆盖既有文件。

测试库保留在新建临时目录供核对，不归档其中的运行身份。外部日志位于 `D:/myprojecttool-local/C01/acceptance/20261015-round1`，以 manifest 的哈希核对；只把脱敏选定结果入 Git，不递归上传测试数据目录。验收结论见[ACC](../ACC-20261015-001-C01-BE第一轮独立验收-v1.0.md)。
