# 受限预加载
bridge.ts 只向页面公开共同约定登记的 70 个已批准服务操作，页面拿不到 ipcRenderer、来源凭证、任意通道或文件系统。每次调用由预加载自行生成请求编号并只发送到固定通道 `myprojecttool:request`；调用异常一律转成稳定失败，不把异常正文交给页面。可信来源判定与参数校验由主进程路由完成，页面自报的角色、路径或身份不参与判定。

此外还公开两个只用于主进程答复窗口的入口：`openAnswerSurface` 只把项目编号与问题编号交给主进程打开答复窗口，`onAnswerSaved` 只接收主进程发出的问题编号用于刷新，两者都不携带身份或能力。

answer.ts 是主进程答复窗口的独立预加载，只暴露 `getContext`、`listQuestions`、`readQuestion`、`submitAnswer` 四个方法，固定发送到 `myprojecttool:answer`。它不公开 ipcRenderer，也不提供项目编号以外的身份字段；主进程按真实窗口与包内 URL 核对来源后自行注入 `main-process` 身份和必要能力。
