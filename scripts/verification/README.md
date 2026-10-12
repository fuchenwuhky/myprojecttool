# 测试入口
run-tests.mjs 按 unit、integration、installed、performance 分组启动 Node 自带测试运行器并传回真实退出码。所有 TypeScript 先通过根编译命令生成 build/tests；JavaScript 检查测试无需转换。unit 包括结构正反例、静态 PowerShell、凭证格式及已编译信封测试。其他组只收后续阶段已建立的真实测试，缺组返回 TEST_GROUP_NOT_READY，不算通过。

install-runtime.mjs 校验本次 Node 与精确直接依赖，实际加载 better-sqlite3 包内预构建文件并做内存事务，运行固定 Electron 下载助手，再根据已确认 x64 平台准备 Windows 打包包内的 7-Zip 资源；仅写 node_modules 生成资源。裸 npm ci 受项目 .npmrc 限制，不自动执行隐式第三方生命周期，也不代表此准备已执行。准备成功仍不能代替 S02 实际安装包里的 utilityProcess 与数据库验证。
