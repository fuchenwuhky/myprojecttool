# 共同约定与受限入口测试
harness.test.mjs 把已编译的请求信封用例和受限调用路由用例交给 Node 自带测试运行器。envelope.cases.ts 验证 C01/1 信封的形状、版本与修订；bridge-router.cases.ts 用受控替身验证可信窗口才被转交、伪造来源与未公开操作被拒绝且不执行写入。两者都不启动 Electron，也不代表安装产物或真实工具已验证。
