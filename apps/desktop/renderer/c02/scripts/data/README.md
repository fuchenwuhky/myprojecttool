# 项目视图存储

`project-store.js` 保存由本地服务写入的项目行，初始为空；页面据此渲染空态，不内置示例项目。

- `c02EmptyProject()`：无项目时的全空字段壳。
- `c02ResetProjectStore()`：每次重新读取前清空，避免旧项目残留。
- `c02PutProject()`：写入一个真实项目行，可同时标记为当前项目。
- `c02StoreCurrentId()` / `c02StoredProject()`：读取当前项目 id 与指定项目行。
