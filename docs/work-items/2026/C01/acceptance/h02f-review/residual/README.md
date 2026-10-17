# 资源与清理复验

- `check-resources.mjs`：初读跨轮资源占用、D08 单次结算、D09 卸载结束等待；结果 `results.json`。
- `check-ownership.mjs`：实际内部读跨轮共享、正常完成的监听回收、控制点与计数非零/归零；结果 `ownership-results.json`。
- `check-cleanup.mjs`：超时、取消、注入异常、无效指针四种结束路径的监听与资源清理；结果 `cleanup-results.json`。

固定源码 d60323c，依赖上级 fixture。调用方式：`node <脚本> D:/myprojecttool D:/myprojecttool-local/C01/acceptance/20261017-h02f`。各次创建新合成目录，不操作真实宿主。退出码 0 只表示取证完成，逐项 pass 才是观察结果。

三文件全部低于 500 行。资源槽位真实结束才释放；等待者退出不代表底层文件操作被取消。150ms/20ms 等是隔离探针参数，不新增产品性能门槛。上级：[独立结论](../README.md)。
