# 模拟数据模块 (`scripts/data/`)

本目录承载前端结构预览所需的模拟业务数据，拆分各独立项目以确保单文件不超过 500 行：

- `proj-alpha.js`：核心主项目（myprojecttool 第二周期 C02），含节点、阶段、工序树与记录等全量模拟数据。
- `proj-beta.js`：轻量电商演示项目，用于检验项目切换的干净度与无残留表现。
- `proj-chinese-space.js`：中文与空格路径容错专项示例项目。
- `mock-data.js`：聚合加载各项目数据并暴露全局 `MOCK_PROJECTS` 字典。
