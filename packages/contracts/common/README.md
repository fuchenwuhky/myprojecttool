# 请求信封基础
protocol.ts 校验协议、UUID 请求编号、公开操作名、参数记录和可选非负修订，拒绝信封额外字段。函数只判形状，不建立身份、执行请求或确认保存。tests/contracts 的 TypeScript 样例编译后由 Node 测试运行器核验。
