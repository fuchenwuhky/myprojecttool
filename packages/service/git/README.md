# 只读 Git 信息

\log.ts\ 用 execFile 直接调用 git（不经 shell）读取分支、当前分支与最近提交；分支名有白名单校验，非仓库返回 isRepo=false。
