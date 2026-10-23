# S4 系统级通知（COD-20261025-510）

| 字段 | 内容 |
|---|---|
| 文档编号 | COD-20261025-510-C02-BE-SystemNotify |
| 版本与日期 | 2026-10-24，Asia/Shanghai |
| 分支 | `backend/C02` |
| 依据 | DES-20261025-001 §6、CHK-20261025-001 S4 |
| 状态 | 系统通知通道打通；托盘角标未做 |

## 1. 实现

- 主进程（`apps/desktop/main/window.ts`）：`ipcMain.handle("c02:notify")` → `Notification.isSupported()` 后 `new Notification({title, body}).show()`，只取标题/正文；
- 契约 + preload：`notifyDesktop({title, body}) → Promise<boolean>`；
- 渲染层：消息中心打开时 `syncNotifications` 若新增 `created > 0`，调用 `notifyDesktop("有 N 条新的完成通知")`。

## 2. 实测

```text
window.myprojecttool.notifyDesktop({title:'C02 通知测试', body:'系统通知通道验证'})
→ {"shown":true}
```

（`shown:true` 表示主进程已接受并调用系统通知；Windows 通知中心是否可见取决于系统通知权限，属环境因素。）

## 3. 检查

typecheck 通过、单元 38/38、结构 0。

## 4. 未完成

1. 托盘角标未读数；
2. 通知点击直达具体记录（当前跳记录页）；
3. 历史导入时间窗（避免旧事件提醒）。
