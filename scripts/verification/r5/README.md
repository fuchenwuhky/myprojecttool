# C02 R5 核对脚本（隔离运行）

本目录只做 R5 交接（STA-20261026-003）的三件事：只读核对真实库页面、隔离目录性能测量、专用演练。
所有脚本都从仓库内 `build/tests` 加载编译后的服务与渲染层，界面证据一律取文本、不留截图；
数据目录必须由命令行传入，缺参数直接失败，避免误写正在使用的真实库。

| 文件 | 作用 |
|---|---|
| `renderer-harness.mjs` | 按 `apps/desktop/renderer/c02/index.html` 的顺序加载 23 个真实页面脚本，提供伪 DOM、`boot`、`capturePage`、`visibleText` |
| `service-runtime.mjs` | 在指定隔离目录打开真实数据库并装配真实派发入口；按 preload 同一份方法表建立桥接，另给带修订号的调用 |
| `read-pages.mjs` | 只读核对十一页：`--data <目录>`，可选 `--project <编号>`；输出每页是真实数据、空态还是未连接 |
| `measure.mjs` | 性能测量：已批准规模建样、启动到可操作、列表与详情各 100 次、实时来源从收到到页面可见；`--small` 只做脚本自测 |
| `drill.mjs` | 五项演练：切换、受阻、应用中断后重开、迟到、重复；每项记发生/接收/页面可见时间、归属与去重计数 |

运行方式（全部在 `D:/myprojecttool-worktrees/C02-BE` 下）：

```
node scripts/verification/r5/read-pages.mjs --data "<隔离副本目录>"
node scripts/verification/r5/measure.mjs --workspace "<临时工作目录>"
node scripts/verification/r5/drill.mjs --workspace "<临时工作目录>"
```

约定：

- `measure.mjs` 不带 `--small` 时才按已批准规模（100 任务 / 1000 阶段 / 100000 观察 / 5000 文档索引）建样，归档数值一律取批准规模。
- `read-pages.mjs` 只读：打开的是真实库的逐字节副本；真实库本身不被当前代码打开，避免把 schema 11 迁移成 18。
- 演练用的已确认会话按真实接收端顺序建立（开发现窗口 → 接收候选 → 绑定），不直接改写归属字段。
- 超范围的内容不写：安装、卸载、原厂调起、真实宿主操作都不在本目录任何脚本里。
