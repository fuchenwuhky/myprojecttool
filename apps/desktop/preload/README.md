# 受限预加载
bridge.ts 仅公开 getStatus，只发送固定 system.getStatus 信封。页面不能取得 ipcRenderer、来源凭证、任意消息或文件系统。调用异常只返回稳定状态。
