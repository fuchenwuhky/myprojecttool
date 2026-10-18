# 开发过程监控软件

本项目暂用仓库名 `myprojecttool`，用于帮助个人开发者看清 AI 开发进度、阶段文档、开发证明和 Git 状态。Windows 首版监控本机，安卓随后通过手机流量受控访问这台电脑。电脑保存主数据，交付完整可安装软件。第一周期按用户安排前后端并行；后端完成固定基线交接，前端接续已有设计并按用户选定 A 风格开展独立工程与真实接入。当前后端事实见 [S09 交付记录](docs/work-items/2026/C01/delivery/S09/DEL-20261014-001-C01-BE-后端交付记录-v0.1.md) 与 [STA-20261018-001](docs/work-items/2026/C01/handoff/STA-20261018-001-C01-UI后端固定版本交接-v1.0.md)。

入口编号 `IDX-ROOT-0001`，版本 v1.6，日期 2026-10-13。由本项目当前的 Codex 计划智能体维护，依据[前后端并行与风格待确认](docs/decisions/DEC-20261013-001-前后端并行与风格待确认-v1.0.md)记录事实。状态变化通过 Git 留存，不能据此改写已批准范围。

## 当前状态

| 项目 | 状态 |
|---|---|
| 协作流程 | 用户已确认，见协作约定及决定记录 |
| 产品定位 | v0.3；以用户认可的 v0.2 为基础，合入电脑服务端方向 |
| 业务需求 | v0.3；首版限本机，后续安卓需真实手机流量访问 |
| 平台与软件形态 | Windows 首发，安卓随后；首选 Electron 加后续 Capacitor，待 C01 验证固化 |
| 进度采集 | 优先验证 DeepSeek Harness 桌面版本的会话事件与阶段绑定；未宣称已接通 |
| 总体计划 | v0.1 已批准；C01～C04 完成 Windows，C05 安卓；批准依据见 DEC-20261012-001 |
| 阶段计划 | 后端及共同约定 v0.1 已批准；UI 按补充形成 v0.2，用户授权本次直接编路线 |
| 业务施工路线和开工许可 | 两端材料已批准；当前 UI 清单 v0.2 落实并行，独立工作提前，冲突和依赖项等待 |
| 后端工作位置 | `backend/C01`；`D:/myprojecttool-worktrees/C01-BE`，接班后从 S01 开始 |
| 当前后端基线 | 已固定交接 e42c0a7，服务、数据与协议完备，待 TEST-SRV-001 及最终联动验收 |
| 前端工作位置 | `frontend/C01`；`D:/myprojecttool-worktrees/C01-UI`，执行 packages/ui 独立工程与 A 版真实接入 |
| UI 风格和页面草案 | 用户选定 A 清晰风格（DEC-20261018-006），按 STA-20261018-006 统一五页与素材 |
| 仓库策略 | [个人 GitHub 私有仓库](https://github.com/fuchenwuhky/myprojecttool)为主记录；企业仓库按用户决定不启用 |
| 初始化与同步事实 | 以项目初始化记录和实际 Git 状态为准 |

## 从这里阅读

1. [协作约定](docs/collaboration/GOV-0001-协作约定-v1.1.md)：谁能做什么，两次审批、角色变化、分支、返工和证据要求。
2. [前端并行提示词](docs/work-items/2026/C01/handoff/STA-20261013-001-C01-UI并行开工提示词-v1.0.md)与[清单 v0.2](docs/work-items/2026/C01/route/CHK-20261012-002-C01-UI-v0.2.md)：接续设计、视觉确认、独立界面工作及后端等待；[交接目录](docs/work-items/2026/C01/handoff/README.md)保留两端各自安排。
3. [产品定位](docs/product/POS-0001-产品定位-v0.3.md)与[业务需求](docs/product/BRD-0001-业务需求-v0.3.md)：产品边界及具体要求。
4. [已批准总体计划](docs/plans/MPL-0001-总体计划-v0.1.md)与[批准记录](docs/decisions/DEC-20261012-001-总体计划批准与C01规划授权-v1.0.md)：总体范围与明确授权；原总体计划保留待审时的文件快照。
5. [现行阶段计划](docs/work-items/2026/C01/plan/README.md)与[实施条件核查](docs/research/RES-20261012-001-C01实施条件核查-v0.1.md)：范围、界面补充、接入依据及必须实际验证的条件。
6. [已有前端材料核对](docs/research/RES-20261013-001-C01已有前端材料核对-v1.0.md)与[本轮交接检查](docs/revisions/EVD-20261013-001-C01前端并行交接检查.json)：来源、修正事项、文档与同步事实；初始建仓见[初始化记录](docs/initialization/INI-0001-项目初始化记录-v1.0.md)。

## 本项目当前分工

| 角色 | 用户指定的执行组合 | 当前职责 |
|---|---|---|
| 计划与验收 | 本会话的 Codex 计划智能体 | 维护计划、建立分支、验收和集成 |
| 后端施工 | dsh 搭配 deepseekv4.1flash | 已获开工授权，核对交接后按 S01～S09 施工 |
| 前端施工 | 反重力搭配 Gemini3.8flash | 先接续已有设计，视觉确认后做独立 UI；共享工程和实际联动等待对应后端交接 |

这是开发本产品时的当前安排，可由用户增加或临时调整，不是面板产品的固定角色列表。产品分别记录职责、执行者、工具、模型、环境和任务任职，换人不改写历史，也不自动继承权限。名称按用户指定原样登记，尚未证明第三方接入能力或下发业务施工指令。

## 目录

```text
myprojecttool/
├── README.md                 项目入口与当前状态
├── AGENTS.md                 所有智能体开工前的阅读入口
├── .gitignore                不进入 Git 的本地内容范围
├── .gitattributes            文本文档行尾约定
├── package.json／package-lock.json 精确依赖与唯一锁定
├── apps/desktop/             Windows 内部壳：main／preload／diagnostic／packaging
├── packages/contracts/      请求信封、稳定错误与结果、项目与计划、身份与来源、运行与历史、页面入口清单
├── packages/service/        utilityProcess 业务进程：结构迁移、可信入口、对象范围、请求结果、更改历史与各业务模块
├── scripts/                 质量、依赖准备、测试与证明入口
├── tests/                   信封与路由、真实 SQLite 集成、安装产物检查
└── docs/
    ├── README.md             文档总索引
    ├── collaboration/        协作约定与空白表单
    ├── decisions/            已确认决定及其依据
    ├── initialization/       从空目录建立项目的执行记录
    ├── plans/                总体计划与后续周期入口
    ├── product/              产品定位和业务需求
    ├── research/             外部调研与现状评估
    ├── revisions/            文档修订记录和检查证明
    └── work-items/           按年份和周期保存阶段计划及后续交付
```

目录按功能划分。当前包含主进程与壳（`apps/desktop`）、接口协议（`packages/contracts`）、业务服务与存储（`packages/service`）、采集与插件（`packages/collectors`）、独立前端界面（`packages/ui`）及工程脚本与测试；计划方主分支当前归档文档，业务施工在各自分支。业务目录遵守每目录最多 5 个直属代码文件、每个手写代码文件最多 500 行的要求。

## 工程基础的实际使用

在工程目录执行 `npm run deps:install`，按锁文件准备包并核验官方预构建资源。项目 .npmrc 禁用隐式第三方安装脚本；裸 `npm ci` 不能代表 Electron 运行时已准备。此设置只属于本工程，不改全局工具；准备动作及首次失败见 S01 COD／EVD。

`npm run typecheck`、`npm run check:structure`、`npm run test:unit`、`npm run test:integration`、`npm run check:secrets`、`npm run check:doc-links` 检查当前基础。`npm run check:licenses` 保留实际包／上游原文，并对正式 SPDX 声明关联固定标准正文及原始元信息；缺少有效声明、正文或完整性不符时仍失败。`npm run package:internal` 生成 Windows x64 内部安装包，`npm run package:directory` 只生成未打包目录；`npm run verify:installed` 检查当前用户真实安装后的软件，未安装时直接失败。performance 测试组尚未施工，缺少真实测试时返回非零。

安装版本公开一个固定内部验证模式：以 `--c01-verify` 启动后，它在自己的数据目录核对实际 Electron／Node／SQLite、受限桥暴露面、导航与新窗口拒绝、单实例让位、关窗入托盘后后台仍可读，并用页面入口真实建立或读回最小合法对象（目录授权、项目、任务、计划、角色、任职、来源与运行绑定），把脱敏结果写回该数据目录，最后正常收尾。启动它的进程环境必须与普通用户一致；若环境里存在 `ELECTRON_RUN_AS_NODE`，Electron 会退化成 Node，图形主进程不会启动。仓库外受控证明位置见交接说明。

用户已改为前后端并行；当前风格未确认，产品 UI 代码等待视觉确认，后端依赖和冲突部分等待计划方对应交接。最终真实联动标准不变。旧版文件保留供追查，当前状态以最新决定为准。独立目录共享账号和 Git 仓库资料，不能宣称角色已受权限强制隔离；主分支保护最后核查为 2026-10-12 未启用，本轮未改权限。
