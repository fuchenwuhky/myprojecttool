# 核心基座与共享辅助模块 (`scripts/core/`)

本目录承载渲染层的状态装载与基础服务，不含业务数据：

- `markdown.js`：轻量 Markdown 解析与受控 HTML 渲染入口。
- `markdown-serializer.js`：富文本 DOM 反向解析并转换为标准 Markdown。
- `content-view.js`：跨页面通用的状态格式化与节点图计算等纯辅助函数。
- `graph-labels.js`：工序折线图的阶段标签、图例条目与阶段提示。
- `modals.js`：全局通用弹窗管理与各业务轻弹窗内容构造器。
