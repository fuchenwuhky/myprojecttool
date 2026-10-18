# 素材与复查工具

prepare-assets.py 下载固定提交的公开图标与字体，并生成子集。需要 Python、fontTools、brotli；源码字库缓存在系统临时目录 workbench-design-assets，不进入项目。首轮解析公开 main，后续读取 assets/upstream.json 的固定 SHA；失败状态明确写为 preparing，不能当作素材完成。脚本不读取本机认证、不执行下载内容。

verification 下是 Playwright CLI 的浏览器复查脚本。普通预览不需要运行任何工具或安装依赖。复查只针对静态模板，不连接正式应用。
