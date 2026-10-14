# 插件包脚本
build-plugin.mjs 生成预构建插件包（单文件 ESM 入口、随包助手与 bundle patch）；check-plugin-package.mjs 在安装前校验包清单、patch 行与入口导出形式（官方要求安装前做语法与清单校验）；prepare-plugin-install.mjs 备份路线指定的四个非秘密配置文件并打印装载步骤。三者都不改动 dsh 配置、不安装任何东西。
