# 合成测试数据的写入步骤

`data/` 下的造数逻辑按“先登记、再落盘、最后装载事实”拆成五个文件，每个文件只做一段。

| 文件 | 作用 |
|---|---|
| `project.mjs` | 通过真实合同登记项目、角色与来源；不直接写这几张表 |
| `work.mjs` | 任务、计划版本、任职（含结束任职与继任） |
| `files.mjs` | `.c01` 三文件、文档馆、节点证据目录 |
| `timeline.mjs` | 初始化仓库、按日提交、建三个分支并切回 main |
| `git.mjs` | git 命令封装：固定作者、固定时间、按路径清单提交 |

## 顺序

1. `registerProject` → `seedRoles` → `seedSources`
2. `seedTasks` → `seedPlans`（取回阶段编号）
3. `buildNodes` + `writeDotC01`（阶段转节点）
4. `writeDocs` → 首批证据 → `project.scan` → 补齐证据
5. `commitTimeline`（main 按日提交，三个分支各两次提交）
6. `docs.save` 三个版本 + 一次过期修订（预期 `CONFLICT_VERSION`）→ 提交改版
7. `project.scan`（第二次）→ 任职、观察事件、问答、通知 → `docs.index`
8. `counts.mjs` 取六种口径并写计数清单

## 约定

- 所有时间由 `data/seed.mjs` 的固定起点推算，不读系统时间，保证同种子可复现。
- 文档、问答与通知避开三个无数据日；证据目录与任职可以落在相邻日。
- git 只写仓库本地配置（作者、禁用签名），不改本机全局配置。
- 失败按稳定编号抛出，不吞掉子命令或服务的错误原文。
