# 业务运行入口
entry.ts 在真实 Electron utilityProcess 中启动单一保存者；只处理自己的父进程固定状态请求及自身退出，异常只传稳定分类。没有监听外网或访问其他工具。
