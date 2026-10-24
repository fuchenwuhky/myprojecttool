# 渲染层

`c02/` 是 Electron 窗口加载的页面；`diagnostic/` 是内部诊断页（Vite 构建产物入口）。

## 来源与许可

- 页面结构与视觉方向来自本仓库 `frontend/C01` 分支 `c02-design-draft` @ `e225baa`（已认可草案）。
- CSS 由该草案 `styles/base.css`、`styles/views.css` 按原有规则边界切分并按页面归组，声明与取值未改写。
- `c02/scripts/` 下的页面脚本按草案信息架构重新实现，接入本地服务真实数据，不是草案脚本的逐字节副本。
- 无第三方素材、字体或图标文件；图标为页面内联 SVG，无外部许可依赖。
