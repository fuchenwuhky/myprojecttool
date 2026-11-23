# dsh 受限插件本体
entry.ts 是本项目 dsh 侧插件的唯一入口，按本机安装版本核实的官方写法编写：`inject` 只声明会话服务，`apply` 内用 `ctx.on` 订阅 `session/created` 与 `session/event`，不注册管理接口、不调用批准、验收或 Git 操作。它只读取会话 header 的编号、规范化目录、创建时间与父会话标记，事件只取种类、顺序、时间与工具类别；工具名只用于映射固定类别，绝不复制事件 data 全体，也不记录提示词、回答正文、参数、输出、命令文本、环境变量与认证头。已确认会话才投影事件，未确认会话只上报最少元信息作为候选；候选与观察都发到本机回环入口，使用受保护配置里的端口与身份，身份不写入日志或参数。事件发送经有界队列异步完成，不阻塞宿主；队列把白名单载荷按事件身份写入 `../transport/spool.ts` 的有界落盘文件（最多 500 条 / 4 MiB），插件启动时读回补送，接收端恢复后不丢已采集事件，接收端按事件身份去重。

模块划分：`runtime.ts` 维护插件运行时内存快照、配置刷新、代次校验与事件计数；`health.ts` 承载健康诊断记录文件的限频落盘与单飞写保护；`retry.ts` 负责失败退避定时器调度。

打包方式：`node scripts/verification/plugin/build-plugin.mjs` 用锁定版本的 Vite 把本目录与 projection／transport／config／windows 的依赖打成一个 ESM 文件，连同受审阅的 `protect.ps1` 与 `dsh.bundle.patch` 清单生成预构建 tarball；装载由 dsh 官方插件入口完成，不由本项目脚本改动 profile。
