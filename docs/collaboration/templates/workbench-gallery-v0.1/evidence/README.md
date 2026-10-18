# 实际画面与检查记录

| 项目 | 内容 |
|---|---|
| 文档编号 | EVD-20261018-001 |
| 版本 / 日期 | v0.1 / 2026-10-18 |
| 对象 | 本模板 v0.1，源码与截图 SHA-256 见 manifest.json |
| 环境 | 本机 Windows；Playwright CLI 独立 Chromium 会话；127.0.0.1:8473 静态预览 |
| 状态 | 下列模板检查完成；风格等待用户选择 |
| 维护角色 | Codex 计划方 |

## 已完成检查

| 项目 | 实际结果 | 原始记录 |
|---|---|---|
| 12 个页面组合 | 1440×1000 下逐页截图、逐页查看；没有图片加载失败或页面脚本异常 | [pages.json](pages.json) |
| 窗口适配 | 1280×720、900×700、390×844 的三套四页共 36 个组合；另查 5 个素材分类，整页溢出 0 | [responsive.json](responsive.json) |
| 预览操作 | 15 项通过，涵盖搜索、待确认、清空、空/离线、详情、历史只读、关贴图、区块代码 | [interaction.json](interaction.json) |
| 键盘与主要文字颜色 | 13 项观察通过；跳过导航、详情焦点循环、关闭返回原按钮、入口数量等 | [keyboard.json](keyboard.json) |
| 对比度 | 三套各查正文/底色、次要文字/浅灰、警告文字/底色，均至少 4.5:1；最低约 4.90:1 | 同上 |
| 素材画面 | 三张贴图与字体样张、32 图标；24 区块按 6 类逐类截图检查 | [library.json](library.json)、screenshots |
| 结构 | 代码目录、500 行上限、JS 函数参数/复杂度/嵌套/说明检查通过 | [structure.json](structure.json) |

结构检查使用已有项目检查器 scripts/quality/structure.mjs（本机保留的 source-1e821cc 快照），针对 scripts、pages、styles、tools/verification 四个实际目录，不改它的规则。两个顺序式浏览器复查入口为 44 个有效代码行，超过 40 行目标但低于 60 行上限，警告如实保留；没有降低规则。Python 准备脚本另做语法、函数说明和物理行数核对，未宣称旧检查器支持 Python。

## 本轮发现并修正

- 文档贴图的尺寸规则影响内部小图标：限制为直接图片子节点。
- 文档详情内跳转未更新标题；切页可能保留旧详情：统一打开与路由关闭逻辑。
- 跳过导航链接误触发首页路由：改为只聚焦主内容。
- 窄窗口隐藏表头文字使整个页面溢出：给表格滚动容器设置定位上下文。
- 单按钮详情的 Tab 可能离开页面：补充首尾控件循环并验证返回焦点。
- 素材区块同排底部不齐、窄窗口比例数字分行：分别调整弹性排列和数字行内显示。

已修复项之后执行对应复查，未把第一次失败算成通过。浏览器临时输出放在仓库忽略目录 output/playwright 和 .playwright-cli；入库的是本目录选定的示例画面和记录。

## 查看画面

| 风格 | 总览 | 工作计划 | 工作记录 | 文档与证明 |
|---|---|---|---|---|
| A 清晰 | [图](screenshots/clear-overview.png) | [图](screenshots/clear-plan.png) | [图](screenshots/clear-records.png) | [图](screenshots/clear-documents.png) |
| B 书页 | [图](screenshots/paper-overview.png) | [图](screenshots/paper-plan.png) | [图](screenshots/paper-records.png) | [图](screenshots/paper-documents.png) |
| C 精密 | [图](screenshots/precise-overview.png) | [图](screenshots/precise-plan.png) | [图](screenshots/precise-records.png) | [图](screenshots/precise-documents.png) |

[模板目录](screenshots/library-pages.png)、[贴图与字体](screenshots/library-assets.png)、[空状态](screenshots/state-empty.png)、[离线](screenshots/state-offline.png)、[待确认详情](screenshots/detail-pending.png)。

## 未覆盖与不可推论

未做完整辅助技术认证、实际操作系统缩放矩阵、完整浏览器兼容认证、生产性能验收或安卓安装包验证。检查静态样例不能证明后端、工具接入、数据库、安全权限或正式功能完成。页面只用虚构内容；没有读取真实服务数据。

截图与素材哈希仅用于定位版本，不能充当用户视觉确认。每次修改源文件后，按受影响范围更新截图及 manifest.json。

本包 .gitattributes 将文本检出固定为 LF；PNG/JPG/WOFF2 保持二进制。manifest.json 记录除自身以外的包内文件原字节 SHA-256，避免 Windows 换行转换使同一源码校验不一致。
