# tests/collector/refresh

配置刷新停住的隔离用例（RWK-20261102-001 §2.4）。

- `refresh-stop.test.ts`：三条行为——空身份仍安排下一次刷新、未确认会话事件触发有界刷新且配置补上后事件可入队、成功刷新后清掉过期的 `IDENTITY_MISSING`。
- 运行：`npm run build:tests` 后 `node --test build/tests/tests/collector/refresh/refresh-stop.test.js`；随 `npm run test:integration` 一并执行。
- 只用临时目录与 `tests/collector/lag/stub-helper.ps1`；不读真实配置根，不接触真实库。
