# 授权、撤销与任职复验

- fixture.mjs：从仓库外固定快照导入真实服务，建立隔离库、受保护配置和回环 HTTP；输出不含身份值。
- check-authority.mjs：沿用上一轮 11 项正反例，本轮 11/11 通过。
- check-revocation.mjs：启用、拒绝事务、HTTP 撤销和同上下文恢复；6 项观察中 2 过、4 败，归为 V01～V03。
- check-assignment.mjs：当前绑定的合法迟到、自然到期后新事件、提前结束优先，3/3 通过。

调用为 `node <脚本> D:/myprojecttool-local/C01/acceptance/20261017-h02h/source-5e91d06 <仓库外输出路径>`。必须按 pass 字段判断，取证退出 0 不等于全部通过。只用合成数据；不执行真实主机或真实睡眠。结果分别见 authority-results.json、revocation-results.json、assignment-results.json。上级：[结论](../README.md)。
