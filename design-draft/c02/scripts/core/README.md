# 核心基座与共享辅助模块 (`scripts/core/`)

本目录承载前端核心状态、数据装载及 Markdown 解析器等基础服务：

- `mock-data.js`：聚合加载各项目数据并暴露全局 `MOCK_PROJECTS` 字典。
- `markdown.js`：轻量 Markdown 解析与受控 HTML 渲染入口。
- `markdown-serializer.js`：富文本 DOM 反向解析并转换为标准 Markdown。
- `content-view.js`：跨页面通用的状态格式化与节点图计算等纯辅助函数。
- `modals.js`：全局通用弹窗管理与各业务轻弹窗内容构造器。
