# C02 草案辅助工具目录

本目录工具只用于本地验证和截图，不参与草案运行。

- `capture.cjs`：历史 31 项截图工具；本轮信息重排的证据使用下述脚本，不覆盖历史截图。
- `verify-ui.cjs`：Node 内置模块连接无头 Edge，验证演示交互并记录 CSS 视口布局；生成 `V17-ui-checks.json` 与 `V17-*.png`。截图同时写入草案及交付目录。

在 C01-UI 工作树根运行：

```sh
python -m http.server 8765 --bind 127.0.0.1 --directory design-draft/c02
```

保持服务器运行，另一个终端执行：

```sh
node design-draft/c02/tools/verify-ui.cjs
```

要求 Windows、Node 24 和默认安装路径的 Edge。脚本仅关闭自己创建的浏览器；使用临时用户目录，不访问常用浏览器会话。1600/1280/854/640 均为 CSS 视口宽度，不等同真实浏览器缩放测试；合成组合输入事件不等同人工中文输入法验证。
