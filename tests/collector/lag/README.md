# 插件阻塞宿主隔离复现（F09 / H01）

本目录只做**隔离复现与前后对照**，不加载真实 dsh 宿主，也不接触真实采集数据。

| 文件 | 用途 |
|---|---|
| `config-boundary.test.ts` | 边界矩阵：过期／损坏配置、停用不回退、失败退避与恢复、高频事件成本 |
| `plugin-lag.test.ts` | 规模复刻（111 个运行目录、24 份配置、最新 40 个为空）、助手挂起时的事件循环心跳、事件路径纯内存、刷新单飞、指针优先与有界回退 |
| `stub-helper.ps1` | 纯 ASCII 助手测试桩：`unprotect` 直接回传文件内容的 base64；`stub-hang.txt` 指定挂起秒数；`stub-fail.flag` 制造失败；每次调用向 `stub-starts.log` 写 start/end 行，用于统计启动次数与并发 |

## 怎么跑

```powershell
npm run test:integration
```

用例会打印 `F09_EVIDENCE` 与 `F09_EVIDENCE_HEARTBEAT` 两行 JSON，作为前后对照的原始数据。

## 与真实助手的区别（不得混淆）

测试桩只复刻**调用契约与耗时行为**（标准输入请求、标准输出固定形状、可挂起、可失败），**不复刻 DPAPI 保护**。真实助手的加解密与目录加固仍由 `packages/collectors/windows/protect.ps1` 承担，其正确性由 `tests/service/collector` 下的用例覆盖。
