# 浏览器复查

脚本交给 Playwright CLI 的 run-code --filename 执行：capture-pages.js 截取 12 组合与素材页；interaction.js 验证 15 个操作；responsive.js 检查窄窗口；keyboard.js 检查焦点与主要文字颜色；capture-library.js 记录区块分类与异常状态。它们是模板操作复查，不是业务验收。

从仓库根目录运行 CLI；先将静态服务的根设为本模板目录，用 Python 的 http.server 8473 --bind 127.0.0.1 启动。随后在独立 Playwright 会话打开 http://127.0.0.1:8473。示例：

```powershell
npx --yes --package @playwright/cli playwright-cli -s=ui-template-qa run-code --filename docs/collaboration/templates/workbench-gallery-v0.1/tools/verification/interaction.js
```

截图先写到仓库的忽略目录 output/playwright，确认后复制入 evidence/screenshots。若改变端口，修改三个脚本中的预览地址。命令成功不等于所有断言通过，应同时检查返回内容中的 issues/errors。
