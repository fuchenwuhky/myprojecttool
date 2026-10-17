# C01 后端 H02-K 独立复核

| 项目 | 内容 |
|---|---|
| 文档编号 | EVD-20261017-009-C01-BE-H02K |
| 日期、角色 | 2026-10-17，Codex 计划方 |
| 固定对象 | `0699a0bf2d6d83c6e6e66f443b07bf8f2bfb7ca4`，backend/C01；工作树干净，与 GitHub 一致 |
| 对照 | [RWK v1.12](../../rework/RWK-20261015-003-C01-BE插件候选专项返工-v1.12.md)、[H02-J](../h02j-review/README.md) |
| 结论 | V05-L、B01、B03、T01 及 B02 原空行反例通过；B02 仍漏处理同层注释，**H03 暂不准入** |
| 接续 | [RWK v1.13](../../rework/RWK-20261015-003-C01-BE插件候选专项返工-v1.13.md)，路线/清单/证明 v0.17 |

## 1. 三类问题的本轮判定

| 类别 | 独立结果 | 判断 |
|---|---|---|
| 历史补偿 | [补偿检查 7/7](service/retry-results.json)：历史已停用、身份已撤销、失败标记 0 的状态，经真实 run.bind 派发后，配置不再有效、确认数清零、成功失效审计 1；原六项仍过 | **V05-L 通过**。数据库/实际配置均核对，不只看来源停用状态 |
| 备份恢复 | [原四项 4/4](delivery/backup-results.json)：占位明文不在备份中、空行条目完整移除、其他值保留、损坏密文在目标写入前被拒；源码使用当前用户 DPAPI，写后解密核对；完整单元包含错误目标、dry-run 和唯一批次测试 | **B01、B03 通过，B02 原空行反例通过**；同层注释残留见下一节，不能写为整个恢复准备已通过 |
| 测试漏检 | [故意保留旧结果](delivery/test-guard-results.json)时，当前测试退出 1，明确失败于“切换运行后旧快照必须已清空”；currentMissedMutation=false，两个隔离编译文件已逐字节还原 | **T01 通过**。正常源码完整套件通过；故障运行失败是预期反证，不是生产缺陷 |

原撤销 [6/6](service/revocation-results.json)、授权链 [11/11](service/authority-results.json)、服务 [7/7](delivery/service-results.json)、任职 [3/3](service/assignment-results.json)均保持通过。保留 H02-A 既有隔离修复和原 V04～V06 结论，不要求重做已通过修复。

完整单元 **38/38**、集成 **143/143，0 跳过**，各首轮通过：[单元](delivery/unit.log)、[集成](delivery/integration-first.log)。本轮新增的另一处配置读取重试仍保留原结果及调用计数断言，没有重现上轮删除业务断言的问题；不把施工方自报的环境失败当作已证实的生产缺陷。

类型检查通过；137 个产品/脚本/测试/桌面代码文件结构硬性违规 0，12 个函数超 40 行目标但未超 60 行上限；依赖核查 230 项、问题 0。检查及环境详见 [manifest](manifest.json)。

## 2. 唯一剩余阻碍：B02-C，同层注释令撤回提前结束

固定源码 `scripts/verification/plugin/restore-plugin-profile.mjs:39–49` 的 blockEnd 只跳过空行；第 46 行遇到缩进不深于项目起始行就结束。注释行不应决定 YAML 条目的归属，但顶格注释被当成条目结束。

合法性依据：[YAML 1.2.2 第 6.6 节](https://yaml.org/spec/1.2.2/#66-comments)明确允许非标量内容中的独立注释行不受结构缩进约束；第 6.7 节区分了后续结构的缩进要求与注释行。2026-10-17 核对，本例没有块标量，不属于其特殊例外。

独立脚本使用合法的三个条目，项目标识与配置之间放入注释。例如以下内容全部为合成占位数据：

```yaml
- id: other-plugin
  config:
    theme: light
- id: myprojecttool-c01-collector
  name: '@myprojecttool/c01-collector'
# project configuration follows
  config:
    sourceId: PLACEHOLDER_SOURCE
- id: provider
  config:
    label: PLACEHOLDER_PROVIDER
```

实际结果：项目 id/name 被删除，`config/sourceId` 留下，错误为 null、冲突数 0。残留块落在前一个插件与后一个条目之间，不能保证其他插件设置不受影响。恢复脚本没有正确完成撤回，也没有在不确定时安全拒绝。**P1，属于 v1.12 B02 已明确要求的“注释和邻接条目”边界。**

[两项边界检查](delivery/boundary-results.json)：普通缩进注释正例通过；同层注释反例失败。[复现脚本](delivery/check-restore-boundaries.mjs)核对全部非注释剩余行是否精确等于另外两个条目，并检查拒绝时所有目标是否保持原样；不只检查 id 字符串消失。没有使用第三方 YAML 解析器；未把配置可被某个特定解析器接受作为已执行结论。

本轮只发现并确认这个恢复残留，不把它扩展为加密备份失败、历史补偿失败或测试断言失败。所有配置为仓库外合成文件，未读取或修改真实 profile。

## 3. 候选与应用来源

插件打包输入相对 f380d17 未变，保留 **0.2.5**。独立重建明确使用 Windows CRLF 检出形式后，整个 tarball 逐字节一致：16349 字节，SHA-256 `174c79a5621fae0567a0e894e6fc7bdf3de55e3f5697ec3556df225c4619c508`；四文件一致，接收端 12 类允许/4 类拒绝通过。[包与接收结果](delivery/results.json)。

助手的 Git 原 LF 与 Windows CRLF 字节不同，已明确记录转换并核对：[换行证明](delivery/helper-line-endings.json)。原 LF 构建产物也保留在仓库外，不把换行差异写成源码不一致或原始字节一致。

应用声明来源 `f78fc8f` 至固定交付的服务/应用/锁文件输入不变；按同一 Forge/Vite 配置及该 clean 构建常量独立重建，entry.cjs **逐字节一致**：155722 字节，SHA-256 `a0bb24dfacc01a4b7c05b471b77e2e0324122b69125c93a6fe20dd201f34c3f8`；41 个服务源映射匹配。[重建记录](delivery/application-rebuild.json)。

交付 app.asar：19815796 字节，SHA-256 `481f3408328d70b32c6b0acf91a8f168d7ea4f3e00f91d250157e2b0bb3b3c09`；共同助手与候选相同，主程序及其余入口哈希见[目录包检查](delivery/application-inspection.json)。未启动或安装应用/插件。

## 4. H03 与下一步

**H03 暂不准入，直接阻碍仅为 B02-C。**先修注释与条目边界，或在无法确定边界时、任何目标写入前安全拒绝。保留加密、完整性、用户后续改动、普通空行/注释与 dry-run 正例。另将施工 COD-023 页首“V04～V06 进行中”与末节/新证明的完成状态对齐，属于文档一致性修正。

若只修改恢复准备脚本、测试及文档，应用和插件输入不变，可保留本轮已核验的应用与 0.2.5，提供输入未变和哈希核对即可；输入变更才重建相应产物，插件内容变化使用新未占用版本。

睡眠/唤醒、30 分钟观察和真实宿主行为是之后 H03 内容，不要求提前完成，不代勾。R04/R05、F09 整体与 C01 最终验收未关闭。原范围返工直接继续，不需要用户再次批准。

新增现金及模型验证调用 0；未安装、未恢复采集、未关闭 dsh，未改真实配置、前端或后端施工源码。[工具与环境](../COD-20261015-010-C01-BE验收工具与证据-v1.13.md)。上级：[验收目录](../README.md)。
