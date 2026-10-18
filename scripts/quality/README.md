# 质量检查
structure.mjs 从项目根扫描自有目录和代码，按 policy.json 检查每目录 5 文件、每文件 500 行、函数目标 40／上限 60、嵌套 3、复杂度 10、参数 4 与相邻说明。TypeScript/JavaScript 使用精确版本 Babel；PowerShell 使用系统语法树，解析不可用即失败。说明准确性、职责及是否压缩规避仍须人工复核。

排除来源：.git 是 Git 元数据；node_modules 由唯一锁文件和 npm ci 生成；build/tests 由 npm run build:tests 生成；dist、out 是后续 Vite／Forge 构建产物；.cache 只允许工具缓存。根 package-lock.json 由 npm 解析生成，禁止手改。排除路径精确限项目根；手写夹具、迁移、配置、助手和测试不排除。不得把自有业务代码放入排除目录。

secrets.mjs 默认扫描全部 Git 管理及未忽略新文件；--range 起点提交..终点提交逐一检查完整文件版本和提交说明。输出只有分类、位置和计数；自动未命中不能代替人工复核。secret-rules.mjs 只对明确无效占位值放行。

后续出现尚无解析支持的执行语言会阻断，不报告检查成功。根 package.json 含执行命令，计直属代码数与物理行。纯数据 JSON 不计执行代码。
