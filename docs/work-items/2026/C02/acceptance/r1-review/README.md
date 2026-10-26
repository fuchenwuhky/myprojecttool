# C02 后端 R1 独立复核证据

复核对象是 `backend/C02` 行为源码 `30512376c5f3978a936d99e59b431949c0b94224`。顶端 `a7cd8ec` 只追加交付文档。结论见 [ACC-20261024-003](../ACC-20261024-003-C02-BE-R1独立复核-v1.0.md)。

| 文件 | 内容 |
|---|---|
| [structure.log](structure.log) | 结构门。问题列表为空，17 条函数目标警告，最长 58 行 |
| [typecheck.log](typecheck.log) | 类型检查，退出码 0 |
| [secrets.log](secrets.log) | 密钥扫描，670 个版本，没有发现 |
| [licenses.log](licenses.log) | 许可，260 个包，缺文本 0 |
| [doc-links.log](doc-links.log) | 文档链接，238 个文件，断链 0 |
| [unit.log](unit.log) | 单元 38/38 |
| [r1-target.log](r1-target.log) | 七个 R1 文件编译后重跑，31/31 |
| [integration.log](integration.log) | 完整集成 240 项，239 过，0 失败，1 个 Linux AES 跳过 |
| [renderer-smoke.log](renderer-smoke.log) | 渲染冒烟，`ok:true` |

Node v24.14.0。没有使用 `--test-force-exit`。没有操作真实宿主、真实数据库或安装包。
