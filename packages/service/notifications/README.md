# 消息与投递回执

`notify.ts` 只从已落盘的交付、生效验收与问题状态派生五类消息（待验收、通过、退回、受阻、待用户处理），按项目内来源键去重：重复事件、重开与历史导入都不会新增阶段通过；`session_end` 一类会话结束不算通过。已读只由用户标记写入。`receipt.ts` 由可信主进程登记显示、显示失败与点击，同一尝试的同一事件只记一次；显示或平台回执不等于用户已读。`scheduler.ts` 在服务就绪后固定间隔逐项目派生，单个项目失败只跳过自己。方法：`notifications.list`、`notifications.sync`、`notifications.read`、`notifications.receipt`。消息页与业务页的接线不在本阶段（新视觉未确认）。
