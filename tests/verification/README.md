# 本地测试壳测试
harness.test.mjs 为入口，汇总 shell-server.test.mjs 与 shell-isolation.test.mjs。shell-harness.mjs 只在系统临时目录建带标记的合成测试根，按需启动 `scripts/verification/web/server.mjs` 真实进程（空闲回环端口），结束时带口令停止并删除临时目录；不会读写真实数据目录、真实项目或生产入口。

shell-server.test.mjs 覆盖正向：入口页返回生产页面并注入壳桥与壳标记、桥方法表与 preload 同为 68 个且不多给、`/__shell/status` 方法与标记、真实派发 `getStatus` 可读；反向：非白名单方法、非本机 Host、外来 Origin、越界与未知路径、非 JSON 内容类型、超过 4 MiB 正文、`GET /rpc`、缺少口令的停止请求，逐条断言稳定错误编号。

shell-isolation.test.mjs 覆盖标记缺失、库目录越出测试根、测试根落在仓库内、目录名命中真实数据目录、标记里的项目根与传入不一致、生成器不覆盖无标记的非空目录，以及测试壳启动前被拒绝的两条路径。全部断言只看错误编号与退出码，不执行样例数据。
