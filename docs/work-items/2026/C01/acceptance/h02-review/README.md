# H01 H02 候选专项检查与独立复现

本目录由计划方保存 2026-10-15 的候选准入检查。结论：固定源码 `c39177fe7d942a83a370022492df3ecb5f9f52be` 存在五个独立复现问题，`0.2.0` 包来源记录另有一项不一致，当前不准进入 H03。原 C01 第一轮 ACC 仍有效，本次不是全周期第二轮验收。

| 文件 | 功能与边界 |
|---|---|
| [reproduce-runtime.mjs](reproduce-runtime.mjs) | 从 Git 固定提交只读提取四个源码文件，去除 TypeScript 类型后执行；构造独立目录与助手，不读写真实 dsh |
| [findings.json](findings.json) | 2026-10-15 23:18:52 的实际结果，含源码哈希及 H02-D01～D05；`requiredBoundaryPass=false` 表示原要求未达到 |
| [candidate-check.json](candidate-check.json) | 23:20:03 只读核验候选大小、哈希、四个包文件及源码中的构建版本 |
| [manifest.json](manifest.json) | 证据文件哈希、固定源码、检查范围及归档前验证结果 |

## 执行方式与结果

在项目目录执行：

```powershell
node docs/work-items/2026/C01/acceptance/h02-review/reproduce-runtime.mjs D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261015-h02-decision
```

本次 Node 为 v24.14.0，进程退出码 0，耗时约 6.9 秒。退出码表示五项预期缺陷全部被复现，**不表示产品通过**。固定源码仅去除类型，不改变实现。使用后端同提交的 ASCII 假助手和明确占位身份，不验证 DPAPI 或真实服务接收；没有装载候选包进入 dsh。

每次新建 `runtime-review-*` 目录；本次为 `D:/myprojecttool-local/C01/acceptance/20261015-h02-decision/runtime-review-Otqmfm`。只把测试进程的 `LOCALAPPDATA` 指向该目录，清除该测试进程继承的 `PSModulePath`；系统及真实应用环境未改。D05 仅临时替换测试进程内的文件函数，注入写失败，结束即恢复。

| 反例 | 实际结果 |
|---|---|
| 刷新中卸载 | 卸载标记为真，刷新结束后配置又可读 |
| 当前指针缺失或损坏 | 两种情况均加载旧有效配置 |
| 读取旧运行期间切换指针 | 返回旧来源，却判断快照未失效 |
| 删除当前指针 | 仍判断快照未失效，旧快照仍可读 |
| 健康文件连续写失败 | 20 次连续调用产生 20 次同步写尝试，未进入写失败退避 |

## 包与来源核对

本地 `D:/myprojecttool-local/C01/evidence/F09/myprojecttool-c01-collector-0.2.0.tgz` 为 13059 字节，SHA-256 为 `42776053f2884c8beff46f67fadfd2301a440a5c51741076fc54f53450b582a2`，与后端记录一致。包清单版本 `0.2.0`；`candidate-package.json` 记录源提交 `894aa72d5fe90dd3594ba84d32b534ed70c14afe`，但该提交 `build-plugin.mjs` 的版本常量为 `0.1.0`。当前源提交不足以按原脚本重建所述版本；没有据此推断实际包含哪些未提交修改或认定包被篡改。

## 结构与接续

本节点直属代码一个文件，不超过 500 行；仅负责专项反例，不进入产品构建。结果关联[专项 RWK](../../rework/RWK-20261015-003-C01-BE插件候选专项返工-v1.0.md)和[计划方裁决](../../../../../decisions/DEC-20261015-003-C01插件返工接续裁决-v1.0.md)。本目录与上述文档的 Git 提交为证据版本；受审源码版本另在结果中固定，二者不得混用。

完整性清单中的仓内文本哈希按 Git 保存的 LF 换行字节核对；Windows 工作目录可能自动转换为 CRLF，不能把换行差异误报为内容被篡改。

上级：[独立验收目录](../README.md)。
