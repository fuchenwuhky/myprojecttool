const PROJ_ALPHA_BASE = {
    id: 'proj-alpha',
    name: 'myprojecttool (开发过程面板)',
    shortName: 'myprojecttool',
    rootPath: 'D:/myprojecttool',
    repository: 'https://github.com/example/myprojecttool.git',
    defaultBranch: 'c02-design-draft',
    currentCycle: '第二周期 (C02)',
    cycleStructure: '年度规划 > 2026 > C02 周期',
    currentStage: 'S01 页面架构与视觉草案',
    lastOpened: '刚刚 (2026-10-21 20:25)',
    status: 'active',
    collectorStatus: {
      connected: true,
      pluginVersion: 'v0.2.7',
      port: 41062,
      latencyMs: 1,
      lastHeartbeat: '2026-10-21 20:25:12'
    },
    directoryCompliance: {
      status: 'valid_with_notice',
      scannedPaths: 48,
      validPaths: 47,
      pendingPaths: 1,
      noticeMessage: '发现 1 个脱离节点的未登记交付文件，已自动标为待核对。'
    },
    // 周期层级结构 (A05: 补充四级层级中的项目与周期)
    cycles: [
      {
        id: 'cycle-c02',
        name: '2026年度 / 第二周期 (C02: 架构与草案)',
        period: '2026-10-21 ~ 2026-10-23',
        status: 'in_progress',
        statusLabel: '当前活跃',
        stageIds: ['stage-s01', 'stage-s02']
      }
    ],
    // 阶段层级结构
    stages: [
      {
        id: 'stage-s01',
        name: '阶段 S01: 需求主体与页面架构草案',
        cycle: 'C02',
        cycleId: 'cycle-c02',
        period: '2026-10-21 ~ 2026-10-22',
        status: 'in_progress',
        statusLabel: '进行中',
        nodeIds: ['C02-PLN-001', 'C02-UI-001', 'C01-BE-LINK-002']
      },
      {
        id: 'stage-s02',
        name: '阶段 S02: 只读复核与用户逐页确认',
        cycle: 'C02',
        cycleId: 'cycle-c02',
        period: '2026-10-22 ~ 2026-10-23',
        status: 'pending',
        statusLabel: '未开始',
        nodeIds: ['C02-PLN-002', 'C02-BE-001']
      }
    ],
    // 折线图主干与分支连线定义 (x >= 180px，预留左侧 160px 专属泳道标签区)
    graphLines: [
      { type: 'solid', points: '180,60 350,310', label: '主干工序流' },
      { type: 'branch', points: '180,60 290,185 420,60', label: '后端并行联动复跑分支' },
      { type: 'future', points: '350,310 420,60 500,185', label: '未来计划执行流' }
    ],
    // 看板与节点数据
    nodes: [
      {
        id: 'C02-PLN-001',
        title: '编制 C02 需求与逐页信息架构',
        graphPos: { x: 180, y: 60, cardX: 180, cardY: 82 },
        period: '2026-10-21',
        stageId: 'stage-s01',
        stageName: '阶段 S01: 需求主体与页面架构草案',
        role: 'planner',
        roleName: '计划方',
        roleColor: 'planner',
        assignee: 'Codex 计划智能体',
        model: 'Codex-2026 (GPT-4 / Claude / 自研)',
        appointmentId: 'ROL-PLN-001',
        timeline: {
          planStart: '2026-10-21 14:00',
          planEnd: '2026-10-21 18:00',
          actualStart: '2026-10-21 14:15',
          actualEnd: '2026-10-21 17:30',
          progressPercent: 100
        },
        status: 'completed',
        timeBucket: 'past',
        isCurrent: false,
        summary: {
          received: '用户关于保留独立原始记录页、Git 提交列表、AI 自动登记、C01 照常收口的指示',
          delivered: 'DEC-20261021-003、BRD v0.4 (REQ-026~034)、DES-20261021-001、STA-20261021-001',
          evidenceHash: '3da3694f826d9c4...'
        },
        inputs: [
          { type: '用户指示', title: 'DEC-20261021-003 决策与范围确认', path: 'docs/decisions/DEC-20261021-003-v1.0.md', canPreview: true, previewContent: '# DEC-20261021-003 决定\n页面信息架构与新需求已由用户确认；C01 照原路径收口；保留独立原始记录页。' },
          { type: '业务需求', title: 'BRD v0.4 业务需求规格', path: 'docs/product/BRD-0001-业务需求-v0.4.md', canPreview: true, previewContent: '# BRD v0.4 业务需求规格\n新增 REQ-026~034，覆盖项目选择、工作台看板、节点树、成员与分工等。' }
        ],
        outputs: [
          { type: '架构设计', title: 'DES-20261021-001 C02 逐页设计要求', path: 'docs/work-items/2026/C02/design/DES-20261021-001-v1.0.md', size: '12.4 KB', sha: 'a872f9103bc218de498f3c7e01b392a8741e98d2e8b2410a563f8104e101ab29' },
          { type: '交接通知', title: 'STA-20261021-001 前端草案交接', path: 'docs/work-items/2026/C02/handoff/STA-20261021-001-v1.0.md', size: '3.8 KB', sha: 'b561c8901ad9821ef603a1103cc78921df010293021938a102948210381029aa' }
        ],
        relatedRecords: ['REC-20261021-01', 'REC-20261021-02'],
        relatedPlanId: 'PLN-20261021-001'
      },
      {
        id: 'C02-UI-001',
        title: '制作 9+1 页面完整可点击草案与视觉验收',
        graphPos: { x: 350, y: 310, cardX: 300, cardY: 332 },
        period: '2026-10-21',
        stageId: 'stage-s01',
        stageName: '阶段 S01: 需求主体与页面架构草案',
        role: 'frontend',
        roleName: '前端施工',
        roleColor: 'frontend',
        assignee: '反重力',
        model: 'Gemini 3.8 Flash',
        appointmentId: 'ROL-UI-002',
        timeline: {
          planStart: '2026-10-21 20:00',
          planEnd: '2026-10-21 23:59',
          actualStart: '2026-10-21 20:23',
          actualEnd: '执行中',
          progressPercent: 90
        },
        status: 'in_progress',
        timeBucket: 'present',
        isCurrent: true,
        summary: {
          received: 'STA-20261021-001、DES-20261021-001、CHK-20261021-001 前端交接文件',
          delivered: 'design-draft/c02/ 完整独立可点击草案、多场景自检、页面截图、COD/EVD 交付物',
          evidenceHash: '在途生成中...'
        },
        inputs: [
          { type: '交接工单', title: 'STA-20261021-001 前端页面草案交接', path: 'docs/work-items/2026/C02/handoff/STA-20261021-001-v1.0.md', canPreview: true, previewContent: '# STA-20261021-001 交接\n从 frontend/C01 @152f36b 新建分支 c02-design-draft；草案放入独立目录 design-draft/c02/。' },
          { type: '逐页要求', title: 'DES-20261021-001 C02 页面信息架构与逐页要求', path: 'docs/work-items/2026/C02/design/DES-20261021-001-v1.0.md', canPreview: true, previewContent: '# DES-20261021-001 设计要求\n覆盖 9 个一级页面 + 1 个二级页面，集中回答现在谁在哪一步、依据是什么、谁在做、换项目是否干净。' },
          { type: '草案清单', title: 'CHK-20261021-001 C02 UI 页面草案清单', path: 'docs/work-items/2026/C02/route/CHK-20261021-001-v0.1.md', canPreview: true, previewContent: '# CHK-20261021-001 草案清单\n检查项包含通用项 G01~G11、逐页项 P01~P11、目录规范 D01~D04、红线 X01~X05。' }
        ],
        outputs: [
          { type: '草案入口', title: 'design-draft/c02/index.html 本地无需服务直接运行', path: 'design-draft/c02/index.html', size: '28 KB', sha: '81f83b0e82bdaf0b1f3ed856148564c53633fbd7221c12d3ae08886af5e89dfe' },
          { type: '交付报告', title: 'COD-20261021-001 前端草案交付报告', path: 'docs/work-items/2026/C02/delivery/COD-20261021-001.md', size: '6.2 KB', sha: '在途' },
          { type: '视觉截图', title: 'EVD-20261021-001 逐页渲染自检图集', path: 'docs/work-items/2026/C02/delivery/EVD-20261021-001.md', size: '1.8 MB', sha: '在途' }
        ],
        relatedRecords: ['REC-20261021-03', 'REC-20261021-04'],
        relatedPlanId: 'PLN-20261021-001'
      },
      {
        id: 'C01-BE-LINK-002',
        title: 'C01 真实联动复跑与文本取证 (STA-006 v1.1)',
        graphPos: { x: 290, y: 185, cardX: 240, cardY: 207 },
        period: '2026-10-21',
        stageId: 'stage-s01',
        stageName: '阶段 S01: 需求主体与页面架构草案',
        role: 'backend',
        roleName: '后端施工',
        roleColor: 'backend',
        assignee: 'dsh',
        model: 'deepseekv4.1flash',
        appointmentId: 'ROL-BE-001',
        timeline: {
          planStart: '2026-10-21 16:00',
          planEnd: '2026-10-21 21:00',
          actualStart: '2026-10-21 16:30',
          actualEnd: '执行中',
          progressPercent: 75
        },
        status: 'in_progress',
        timeBucket: 'present',
        isCurrent: false,
        summary: {
          received: 'STA-20261020-006 v1.1 后端联动复跑交接，严格文本化取证要求',
          delivered: '运行日志转录、DevTools 状态文本、服务自检文本（无截图）',
          evidenceHash: '8b57638... 运行中'
        },
        inputs: [
          { type: '复跑交接', title: 'STA-20261020-006 v1.1 BE 联动复跑交接', path: 'docs/work-items/2026/C01/handoff/STA-20261020-006-v1.1.md', canPreview: true, previewContent: '# STA-20261020-006 v1.1\n后端联动复跑：新产物离线自动重试约 1s，界面状态按 DEC-20261021-002 纯文本化取证。' },
          { type: '决定文件', title: 'DEC-20261021-002 后端证据不留截图决定', path: 'docs/decisions/DEC-20261021-002-v1.0.md', canPreview: true, previewContent: '# DEC-20261021-002\n后端施工方的 COD/EVD 一律文本化取证，不留位图截图；前端视觉不受影响。' }
        ],
        outputs: [
          { type: '文本日志', title: 'backend-link-report.log 进程自检转录', path: 'docs/work-items/2026/C01/evidence/link-run.log', size: '86.2 KB', sha: 'c483a9921b10aef021876412abef010293847291038471928371029384710293' }
        ],
        relatedRecords: ['REC-20261021-05'],
        relatedPlanId: 'PLN-20261012-001'
      },
      {
        id: 'C02-PLN-002',
        title: '前端草案只读复核与用户逐页确认',
        graphPos: { x: 420, y: 60, cardX: 370, cardY: 82 },
        period: '2026-10-22',
        stageId: 'stage-s02',
        stageName: '阶段 S02: 只读复核与用户逐页确认',
        role: 'planner',
        roleName: '计划方',
        roleColor: 'planner',
        assignee: 'Codex 计划智能体',
        model: 'Codex-2026 (GPT-4 / Claude / 自研)',
        appointmentId: 'ROL-PLN-001',
        timeline: {
          planStart: '2026-10-22 09:00',
          planEnd: '2026-10-22 12:00',
          actualStart: '未开始',
          actualEnd: '待开始',
          progressPercent: 0
        },
        status: 'pending',
        timeBucket: 'future',
        isCurrent: false,
        summary: {
          received: '前端提交的 c02-design-draft 分支与 COD/EVD 交付物',
          delivered: 'CHK-20261021-001 复核记录与用户逐页审阅结论',
          evidenceHash: '尚未开始'
        },
        inputs: [],
        outputs: [],
        relatedRecords: [],
        relatedPlanId: 'PLN-20261021-001'
      },
      {
        id: 'C02-BE-001',
        title: 'C02 数据层服务化与自动目录扫描实现',
        graphPos: { x: 500, y: 185, cardX: 440, cardY: 207 },
        period: '2026-10-22',
        stageId: 'stage-s02',
        stageName: '阶段 S02: 只读复核与用户逐页确认',
        role: 'backend',
        roleName: '后端施工',
        roleColor: 'backend',
        assignee: 'dsh',
        model: 'deepseekv4.1flash',
        appointmentId: 'ROL-BE-001',
        timeline: {
          planStart: '2026-10-22 14:00',
          planEnd: '2026-10-23 18:00',
          actualStart: '未开始',
          actualEnd: '待开始',
          progressPercent: 0
        },
        status: 'pending',
        timeBucket: 'future',
        isCurrent: false,
        summary: {
          received: 'C02 阶段计划批准、前端定稿页面架构、目录模板规范',
          delivered: '真实目录扫描守护进程、SQLite 状态持久层、IPC 接口更新',
          evidenceHash: '尚未开始'
        },
        inputs: [],
        outputs: [],
        relatedRecords: [],
        relatedPlanId: 'PLN-20261021-001'
      }
    ],
    // 工作计划书
    plans: [
      {
        id: 'PLN-20261021-001',
        number: 'PLN-C02-001',
        title: '第二周期 (C02) 页面架构与视觉草案计划',
        version: 'v0.1 草案',
        date: '2026-10-21',
        status: 'draft',
        statusLabel: '编制中',
        coveredStages: 'C02-S01 ~ C02-S02',
        nodeCount: 3,
        author: 'Codex 计划智能体',
        contentMarkdown: `## 1. 周期目标
本周期重点解决开发过程信息面板的完整可读性：
- 确立 9 个一级页面与 1 个二级页面的信息架构；
- 前端草案先行验证，确认视觉与交互；
- 后端实现目录自动识别与状态更新；用户只做确认与修正归属。

## 2. 阶段划分与里程碑
| 阶段 | 任务说明 | 负责角色 | 交付要求 | 状态 |
|---|---|---|---|---|
| S01 | 制作 9+1 页面完整可点击草案 | 前端施工 (反重力) | 本地独立可运行草案与截图 | 进行中 |
| S02 | 计划方只读复核与用户逐页审阅 | 计划方 (Codex) | 用户逐页确认并签署 | 排队中 |
| S03 | C02 后端数据层与目录扫描接入 | 后端施工 (dsh) | 真实目录规范扫描接入 | 待开工 |

## 3. 关联工序节点
- [C02-UI-001] 制作 9+1 页面完整可点击草案（当前执行）
- [C02-PLN-002] 前端草案只读复核与用户逐页确认（排队中）
- [C02-BE-001] C02 数据层服务化与自动目录扫描（待开工）

## 4. 关键原则
- 严守协作红线：前端不碰后端与真实库，实现归后端；
- 保持视觉风格：遵循中性色主体、克制强调与大白话中文。`
      },
      {
        id: 'PLN-20261012-001',
        number: 'PLN-C01-001',
        title: '第一周期 (C01) 基础联动与监控插件验证计划',
        version: 'v1.4',
        date: '2026-10-12',
        status: 'active',
        statusLabel: '收尾中',
        coveredStages: 'C01-S01 ~ C01-S05',
        nodeCount: 12,
        author: 'Codex 计划智能体',
        contentMarkdown: `## 第一周期收口要求
当前前端已完成 E04 本机真实数据复验，后端正执行 STA-20261020-006 v1.1 真实联动复跑。

| 工序节点 | 负责人 | 交付目标 |
|---|---|---|
| C01-BE-LINK-002 | dsh | 联动复跑与纯文本化取证 |
| C01-E05-INSTALL | Codex | 提请真实安装窗口 P1 并验收 |`
      }
    ],
    // 成品与证据
    artifacts: [
      {
        id: 'ART-001',
        title: 'DES-20261021-001 C02 逐页设计要求与信息架构.md',
        type: 'markdown',
        typeName: '设计规范',
        nodeId: 'C02-PLN-001',
        nodeTitle: '编制 C02 需求与逐页信息架构',
        stage: 'C02',
        author: 'Codex 计划智能体 (ROL-PLN-001)',
        createdAt: '2026-10-21 17:30:00 (北京时间)',
        size: '12,684 字节',
        sha256: 'a872f9103bc218de498f3c7e01b392a8741e98d2e8b2410a563f8104e101ab29',
        previewable: true,
        previewContent: "# C02 页面信息架构与逐页要求\n\n本版页面集中回答四件事：\n1. 现在谁在哪一步——工作台看板与节点树；\n2. 依据是什么——档案馆、成品与证据、Git 提交、原始记录；\n3. 谁在做——成员与分工（智能体与模型、任职历史、开工上报）；\n4. 换项目是否干净——项目选择与项目级隔离。\n\n## 页面范围清单与路由\n\n| 页面编号 | 页面名称 | 路由标识 | 主要功能 |\n|---|---|---|---|\n| P01 | 项目选择专页 | #project-select | 跨项目安全切换与隔离 |\n| P02 | 工作台总览 | #workbench | 当前项目总览与状态看板 |\n| P03 | 工序节点树 | #nodetree | 协作工序甘特与节点卡片 |\n| P05 | 档案馆 | #plans | 20类协作约定文档阅读与编辑 |\n| P06 | 成品与证据 | #artifacts | 交付物列表与只读排版预览 |\n\n- 支持跨视口自适应布局；\n- 所有文档保持只读或规范修订草稿模式。",
      },
      {
        id: 'ART-002',
        title: 'EVD-20261024-001-ui-structure-preview.png',
        type: 'image',
        typeName: '页面截图（示例）',
        nodeId: 'C02-UI-001',
        nodeTitle: '页面草案制作与静态自检',
        stage: 'C02',
        author: '反重力 (ROL-UI-001)',
        createdAt: '2026-10-24 20:30:00 (北京时间)',
        size: '78,691 字节',
        sha256: 'd7c2f6933e2729e3b971c3a3f94226d70f8c5fa6f5fb1d419d558f90cae378d6',
        previewable: true,
        imageSrc: 'screenshots/01-questions-clean-1280.png',
        sampleNote: '【示例图片】自动化测试验证后捕获的页面渲染截图',
        previewContent: '自动化测试执行后抓取的页面实际渲染截图样例（标明为示例，非外部资源）。'
      },
      {
        id: 'ART-003',
        title: 'backend-link-report.log',
        type: 'test-log',
        typeName: '文本测试记录',
        nodeId: 'C01-BE-LINK-002',
        nodeTitle: 'C01 真实联动复跑与文本取证',
        stage: 'C02',
        author: 'dsh (ROL-BE-001)',
        createdAt: '2026-10-21 19:15:20 (北京时间)',
        size: '86,220 字节',
        sha256: 'c483a9921b10aef021876412abef010293847291038471928371029384710293',
        previewable: true,
        testSummary: {
          runner: '自动化回归验证套件 (示例数据)',
          total: 26,
          passed: 26,
          failed: 0,
          duration: '4.8s'
        },
        previewContent: '[2026-10-21 19:15:01] INFO [runner]: 启动测试执行器 v0.2.7 (示例数据)\n[2026-10-21 19:15:02] PASS [structure]: 目录直属代码与行数指标符合规范\n[2026-10-21 19:15:03] PASS [preview]: 18 组主流视口测量无横向溢出\n[2026-10-21 19:15:05] PASS [assert]: 26 项断言全部通过，未检测到错误\n[2026-10-21 19:15:08] INFO [summary]: 跑了 26 项，通过 26 项，失败 0 项。文本取证完成。'
      },
      {
        id: 'ART-004',
        title: 'app-release-0.2.7.asar',
        type: 'binary',
        typeName: '打包固件',
        nodeId: 'C01-BE-LINK-002',
        nodeTitle: 'C01 真实联动复跑与文本取证',
        stage: 'C02',
        author: 'dsh (ROL-BE-001)',
        createdAt: '2026-10-21 19:30:00 (北京时间)',
        size: '19,941,454 字节',
        sha256: '5848893fd583109aef8271038a892b1029384710293847102938471029384710',
        previewable: false,
        previewContent: '二进制可执行产物，不支持在浏览器草案中直接内嵌查看。您可以验证其 SHA-256 哈希值或在资源管理器中打开。'
      }
    ],
};
