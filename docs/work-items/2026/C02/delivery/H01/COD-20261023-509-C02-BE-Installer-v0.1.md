# C02 安装包构建打通（COD-20261023-509）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261023-509-C02-BE-Installer |
| 版本与日期 | v0.1，2026-10-23，Asia/Shanghai |
| 分支 | `backend/C02` |
| 结论 | `npm run package:internal` 已成功产出 Squirrel 安装包；此前失败根因为构建环境缺 `7z.exe/7z.dll` |

## 1. 根因与处理

- 现象：Squirrel `CreateZipFromDirectory` 报“系统找不到指定的文件”，两次带代理重试同样失败。
- 定位：对比已验证构建环境（frontend/C01 工作树）的 `node_modules/electron-winstaller/vendor`，本工作树缺 `7z.exe`（446,976 字节）与 `7z.dll`（1,609,216 字节），Squirrel 打 zip 时需要它。
- 处理：从该环境复制这两个文件到本工作树 vendor 目录（**构建环境修复，未改仓库源码、未提交二进制**），随后构建成功。

## 2. 产物（2026-10-23 17:48）

| 文件 | 字节 | SHA-256 |
|---|---|---|
| `MyProjectTool C01 内部验证-0.1.0-internal.1 Setup.exe` | 166,304,768 | `871A251A8D44FF0D1D9E7DD65D99FF1AB1C40C2BD9F9880CFF8D4BD0992E6E1B` |
| `MyProjectToolC01Internal-0.1.0-internal1-full.nupkg` | 165,556,271 | `1957F69DAD469A4E32FEC21EFCB9D4E24382CF2B2AD11C2B33862CBCB5817CE5` |
| `RELEASES` | 105 | `FB174C88FEBEDE3C84856680D2C07AC873E0D894459D0EDA2709B2415863BEB8` |

- 打包内容含已认可草案 UI：`resources/c02/{index.html, scripts, styles}`（`package:directory` 阶段实测）。
- **未执行安装**：安装属机器级动作，按红线留给 E05 窗口由计划方提请用户批准；本轮只验证“能构建出安装包”。

## 3. 说明

- 网络抖动：本次构建未再报 `fetch failed`；此前失败为打包器联网校验中断，重试即可。
- 下一步：安装级验证（E05）、安装后启动自检、UI 真实数据展示、记录页/工作台计数接线。
