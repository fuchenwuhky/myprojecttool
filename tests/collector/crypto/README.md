# 平台加密用例

`aes.test.ts` 验证 Linux 侧配置保护（B 方案）：

- AES-256-GCM 往返与随机 IV；
- 错误密钥、篡改、未知格式与截断输入都被拒绝；
- 密钥文件首次创建为 32 字节、权限 0600，重读一致；
- 权限过宽的密钥文件被拒绝；
- 服务侧 `writeProtectedConfig`/`readProtectedConfig` 走 AES，配置文件 0600、运行目录 0700、文件内容不含明文（Linux 限定，Windows 走 DPAPI 助手）。

用例只使用临时目录，不触碰真实配置根与真实密钥。
