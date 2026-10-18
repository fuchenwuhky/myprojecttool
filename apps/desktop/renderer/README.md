# 桌面渲染层入口

本目录为 MyProjectTool C01 桌面客户端的渲染层主入口。
通过 Electron 安全沙箱与上下文隔离，基于预加载桥接通道 `window.myprojecttool` 与主进程及本地业务服务通信。

## 目录结构

- `index.html`: 渲染进程 HTML 宿主页面，配置安全 CSP 与 DOM 容器。
- `style.css`: 渲染进程样式入口，引入 `@myprojecttool/ui` 基础规范与页面样式。
- `bridge.d.ts`: 全局 `Window.myprojecttool` 桥接类型声明。
- `main.ts`: 渲染层主脚本，装配并启动客户端应用程序。
- `app/`: 内部状态管理、桥接适配器、界面渲染调度与事件交互绑定。
