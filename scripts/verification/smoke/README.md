# 冒烟补充取证

`renderer-smoke.mjs` 里放不下的场景放这里，仍复用同一套伪文档与伪桥，证据只用文本。

| 文件 | 职责 |
|---|---|
| `scan-entry.mjs` | 设置页「重新扫描并读取」入口：点一次真实入口函数，核对触发入参、点击前后的账本与页面文字、弹窗原文；成功路径与缺表失败路径各一组。 |

依赖由主脚本注入（`createHarness`、`buildBridge`、`boot`、`capturePage`、`settle`、`run`、`ok`、`scanLedgerFixture`、`today`），本模块不自行建沙箱。
