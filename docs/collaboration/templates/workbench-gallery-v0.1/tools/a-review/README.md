# A 版专用贴图复查

capture.js 由 Playwright CLI 的 run-code 执行，采集本地静态预览的三套四页及素材画面，返回脚本/资源/整页溢出结果。usage.js 检查 A 页实际引用、详情、窄窗、关闭/加载失败贴图。library.js 在截图入库后复查 12 个缩略图与 11 张素材加载。

仅使用 `http://127.0.0.1:8474` 的模板，不访问业务服务。临时截图写工作树忽略目录 output/playwright，选定证据复制到 evidence/a-update。该目录与原 tools/verification 分开，保留旧轮检查脚本和结果。
