# R0 独立复核纯文本证据

| 字段 | 内容 |
|---|---|
| 归属 | ACC-20261024-001 的证据索引，v1.0，2026-10-24，Asia/Shanghai |
| 维护 | 本会话 Qoder 桌面计划智能体；工具 Qoder Desktop；模型未取得可核验标识 |
| 状态 | 独立复核结束，R0 不通过；文本已落盘，尚未提交/推送 |
| 依据与范围 | [ACC](../ACC-20261024-001-C02-BE-R0独立复核-v1.0.md)及获批 R0；固定 b104ea1，不是安装级或 UI 通过证明 |

## 1. 文件及取用

- [manifest.json](manifest.json)：23 份原始材料的字节数/SHA-256、受控本地存储地址及仓库文本副本标记；清单不自载自身哈希。`gitTextCopy` 仅表示工作树有文本副本，不表示已提交或远端已有备份。
- [integrity.json](integrity.json)：完整提交、远端查询结果、干净工作树、46 条 EVD blob 重算、七份不可变批准快照和施工原始日志核对。
- [results.json](results.json)：独立执行的具体命令、Node 路径、工作目录、起止时间、退出码。
- [typecheck.log](typecheck.log)、[build-tests.log](build-tests.log)：均为空文件，是否成功以 results.json 的退出 0 为准，不从空日志单独推断。
- [structure.log](structure.log)、[quality-audit.json](quality-audit.json)：原脚本输出与绕过其 prototypeDebt 跳过分支后的直接检查；不是改动规则后的检查。
- [doc-links.log](doc-links.log)、[licenses.log](licenses.log)、[unit.log](unit.log)、[integration.log](integration.log)：固定后端快照的原始输出；集成失败没有改写。
- [file-probes.json](file-probes.json)：F01～F10，隔离文件/真实 SQLite 的结果。
- [migration-probes.json](migration-probes.json)：M01～M06，第二次独立夹具执行的原始结果；第一次控制台观察与第二次一致。
- [delivery-r0-final.log](delivery-r0-final.log)：施工方原始质量日志副本，不是计划方重测结果。
- [source-secret-scan.log](source-secret-scan.log)：后端当前文本与六提交历史扫描，未打印凭证内容。
- [document-check.json](document-check.json)：本轮 20 份规划文档的链接/敏感信息检查、最终文件大小/hash，以及原始证据副本和七份批准快照复核；不属于原始 23 份材料，不回写 manifest。

受控本地完整材料位于 `D:/myprojecttool-local/C02/r0-review-20261024-b104ea1`，已实际复制并计算清单；访问依赖本机文件权限，没有新增访问限制。它不是异地备份，换机复核需先取得该目录并按 manifest 核对。目录包含原始 source.tar、run-review.cjs、file-probes.mjs、migration-probes.mjs、quality-audit.mjs、归档脚本及三份施工交付文档。没有复制 node_modules 或真实数据库。

归档副本修正：初次校验发现两份 integrity.json 仅 `at` 不同，归档脚本分别生成了 `2026-10-24T06:44:00.705Z` 与 `2026-10-24T06:44:00.716Z`。仓库副本改为 manifest 对应的受控本地原件字节；原不一致副本保留在上述外部目录的 `integrity-before-copy-repair.json`（15113 字节，SHA-256 `4a781f87f15d65980ccc466018ecf9e0a8c6644ea5f69feb704637579d9ddcae`），不计入原始 23 份清单。未改测试输出、施工证据、批准快照或原 manifest；最终一致性见 document-check.json。

关键材料：source.tar 为 4546560 字节，SHA-256 `d0dba4d62b8fc4bf8a94e3397238df83a2323f8250097947266c7d42be9c1e24`；file-probes.mjs 为 8023 字节，SHA-256 `734ad187b6d7585f4321de0dc1a4400d9dee43a32cc57b42434fa5e76a45331c`；migration-probes.mjs 为 5089 字节，SHA-256 `b5b8cc4fb92d293655e7dc8771411c5f964aa0bf9115510eaf22112c94a473db`。其他文件逐项见清单。

这些独立诊断脚本不属于交付产品代码，没有改扩展名伪装生成产物；本目录仅收文本输出与索引。施工方修复后应将相应回归用例纳入自身受质量检查的测试代码，不能只引用仓库外探针当作已完成常规测试。

## 2. 重现方式与解释边界

1. 先核对固定源码 `b104ea158b76b4cc080f202ba02c8f00fda4881c` 和 manifest；只在新建隔离目录工作，不在已归档目录原地重跑或覆盖旧证据。
2. 将 source.tar 解包到新目录的 source 子目录，把所需诊断脚本复制到新目录顶层。复用兼容现有依赖，记录实际 Node/依赖版本；本轮为 Node v24.14.0，SQLite 使用真实隔离数据目录。不要在真实工作树或安装目录运行写探针。
3. 运行 `node run-review.cjs` 可按 results.json 的顺序重现类型、结构、链接、许可证、编译、单元、集成调用。脚本包装进程最终退出 0 不等于全部命令通过，必须逐项读 results.json；本轮 integration 明确退出 1。新输出自动使用排他创建，不能借删除旧输出继续覆盖。
4. 编译完成后分别运行 `node file-probes.mjs`、`node migration-probes.mjs`，完整保存各自标准输出和退出码。脚本仅生成/清理自己的夹具；部分注入直接调用保存/迁移函数，恢复及多数正常入口使用实际 dispatch。脚本正常退出意味着观察完成，不意味着 expected 字段满足。
5. `node quality-audit.mjs` 使用原结构检查器直接检查八个跳过文件，并读取固定旧提交 e225baa 的声明来源；脚本中的后端 Git 路径需在复核副本核实可用，不能改原归档文件。没有旧 Git 对象时只能重验结构，不能宣称来源比对完成。
6. 查看 F06 时确认注入真的发生于 rename 后、stage SQL 前；查看 F07 时确认 data 的内容而不止 ok；F04 要确认撤回发生在重开之前，且重开同一个 dataDirectory。迁移 M05 的 C02_GOV_DIR 指向自建夹具，不复制真实项目资料。

现有链接测试若创建连接失败，必须明确阻断或平台未执行，不得省略断言后称通过。复核没有强制终止真实宿主、恢复采集、启动已安装产品、图像证据或安装测试；UI 状态仅据静态源码，不能代替后续真实界面验证。

上级：[验收目录](../README.md)。
