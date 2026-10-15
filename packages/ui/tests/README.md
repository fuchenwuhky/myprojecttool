# `packages/ui/tests` 自动化自测目录

本目录包含 `@myprojecttool/ui` 独立组件的自动化单元测试与协作规范核验脚本。

## 文件列表（直属自有代码 4 个，满足 $\le 5$ 限制）

1. `index.ts`：测试总执行入口；
2. `types.test.ts`：桥接接口契约与模拟器测试；
3. `views.test.ts`：五大业务视图渲染与 XSS 转义测试；
4. `structure.test.ts`：代码行数（$\le$ 500）、目录代码文件数（$\le$ 5）与编码凭证合规检查。
