# C02 本地浏览器测试壳

把 `apps/desktop/renderer/c02` 的生产页面原样送到浏览器，并用**隔离的合成测试库**装配真实服务派发入口，供前后端联调与大量数据下的页面效果复核。它不是正式 Web 产品，不是 Electron 的替代验证，只在 `127.0.0.1` 上运行。

## 1. 边界

- 只监听 `127.0.0.1`；`Host` 必须是 `127.0.0.1:<port>`，带 `Origin` 的请求必须与测试壳同源，其余一律 403。
- 只接受 `GET`、`HEAD`、`POST /rpc`、`POST /__shell/stop`；其他方法 405。
- `/rpc` 只转交 `Object.keys(bridge)` 白名单里的方法，白名单直接取自 `scripts/verification/r5/service-runtime.mjs` 的 `createBridge`，与 preload 方法表同源；参数必须是普通对象，修订号必须是非负整数。
- 不提供任意文件路径、任意服务方法、SQL 或命令执行入口；静态文件限定在渲染层目录内，按扩展名白名单返回，越界与未知扩展名都按 404 处理。
- 生产 `index.html`、生产默认数据、生产库路径、权限模型、能力清单都不改动；桥脚本与壳标记只在**服务时**注入，磁盘上的页面文件保持原样。
- 页面上下文固定为 `{ entry: "diagnostic-window", capabilities: DIAGNOSTIC_CAPABILITIES }`，与生产诊断窗口同一份授权，不放宽也不收紧。
- 只接受带 `c02-web-test.json` 标记（`kind` 为 `synthetic-test-data`）的合成测试根，且数据目录与项目根都必须落在该根之内，不得与仓库、真实应用数据目录重叠。

## 2. 启动与停止

先造数（见 `scripts/verification/web/data/README.md`），得到带标记的合成测试根 `<workspace>`，然后在**仓库根**执行：

```bash
# 启动；默认端口 8791，只监听 127.0.0.1
node scripts/verification/web/server.mjs --workspace <workspace>

# 停止；读取 <workspace>/shell.json 里的口令后请求 /__shell/stop
node scripts/verification/web/server.mjs --workspace <workspace> --stop
```

- 可选 `--data <库目录>`、`--project <项目根>` 覆盖标记里的默认目录，两者仍必须在该工作目录内。
- 启动成功后标准输出一行 JSON：`{"ok":true,"data":{"port":8791,"url":"http://127.0.0.1:8791","data":"…","project":"…"}}`。
- 停止或 `Ctrl+C` 走同一段收尾：关监听、关库、删除 `shell.json`；停止后端口不再处于 LISTEN。
- `--stop` 失败（例如进程已被强杀、`shell.json` 残留）时输出 `{"ok":false,…}`；此时按 `shell.json` 里的 `pid` 核实现场再决定是否手工清理，不要直接删库或删工作目录。
- 必须从仓库根启动：`openService` 用 `process.cwd()` 定位 `packages/collectors/windows/protect.ps1`，并需要已构建的 `build/tests/`。

## 3. 访问与浏览器

- URL：`http://127.0.0.1:8791/`（端口以启动输出为准）。
- 浏览器：Chromium／Chrome／Edge 等现代浏览器；页面右下角固定显示「本地浏览器测试壳 · 合成测试数据 · 仅 127.0.0.1:<port>」标记，用于和正式界面区分。
- 页面不需要 Electron 先行运行；`window.myprojecttool` 由 `/web-bridge.js` 生成，`chooseProjectDirectory` 等原生目录选择在浏览器里返回设计内失败，联调时按「不适用」记录。

## 4. 目录、库与日志

| 项 | 位置 |
|---|---|
| 合成测试根 | `<workspace>`（含 `c02-web-test.json`） |
| 测试库 | `<workspace>/data/C01 内部验证.sqlite`（`user_version=18`，由服务首次打开时迁移） |
| 测试项目根 | `<workspace>/project`（`.c01/`、`docs/`、`evidence/`、Git 仓库） |
| 采集器配置 | `<workspace>/collector-config`（由 `prepareConfigRoot` 生成） |
| 运行状态 | `<workspace>/shell.json`（含端口与停止口令；正常停止后删除） |
| 日志 | `<workspace>/logs/shell.log`（JSON 行，UTC 时间） |

日志字段：`started`／`stopping`／`stopped` 记生命周期；`rpc` 只记方法名、是否成功、错误编号与耗时，**不记参数内容**。

## 5. 相关文件

| 文件 | 作用 |
|---|---|
| `server.mjs` | 进程入口：参数解析、隔离核对、开库、监听、状态文件、收尾 |
| `routes.mjs` | 请求面：Host／Origin／方法／体积、静态文件、`/rpc`、状态与停止 |
| `bridge-script.mjs` | 生成浏览器端 `window.myprojecttool` 与壳标记注入 |
| `isolation.mjs` | 合成测试根标记与隔离边界守卫 |
| `data/` | 隔离造数生成器与计数清单（见该目录 README） |

## 6. 未覆盖

- 不验证 Electron 真窗口、缩放、安装/卸载，也不做 R5-02 性能阈值与 R5-04 演练。
- 不发布到局域网或公网，不写入真实凭据。
