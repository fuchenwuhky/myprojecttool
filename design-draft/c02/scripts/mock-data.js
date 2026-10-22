/**
 * C02 前端页面草案 - 模拟数据中心 (Mock Data)
 * 本文件所有数据均为草案演示用的示例数据，显式标注，绝不涉及真实数据库与后端服务。
 * 遵循 DES-20261021-001 与 CHK-20261021-001 规范。
 */

const MOCK_PROJECTS = {
  'proj-alpha': {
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
        previewContent: `# C02 页面信息架构与逐页要求\n\n本版页面集中回答四件事：\n1. 现在谁在哪一步——工作台看板与节点树；\n2. 依据是什么——工作计划、成品与证据、Git 提交、原始记录；\n3. 谁在做——成员与分工（智能体与模型、任职历史、开工上报）；\n4. 换项目是否干净——项目选择与项目级隔离。\n\n本设计覆盖 9 个一级页面 + 1 个二级页面。`
      },
      {
        id: 'ART-002',
        title: 'STA-20261021-001 C02 前端页面草案交接.md',
        type: 'markdown',
        typeName: '交接工单',
        nodeId: 'C02-PLN-001',
        nodeTitle: '编制 C02 需求与逐页信息架构',
        stage: 'C02',
        author: 'Codex 计划智能体 (ROL-PLN-001)',
        createdAt: '2026-10-21 17:45:00 (北京时间)',
        size: '3,892 字节',
        sha256: 'b561c8901ad9821ef603a1103cc78921df010293021938a102948210381029aa',
        previewable: true,
        previewContent: `# C02 前端页面草案交接\n\n- 从 frontend/C01 @152f36b 新建分支 c02-design-draft；\n- 草案放入独立目录 design-draft/c02/，不修改 frontend/C01 已交付源码；\n- 交付物包括可点击草案、逐页截图、结构说明与哈希清单。`
      },
      {
        id: 'ART-003',
        title: 'backend-link-report.log',
        type: 'text',
        typeName: '文本测试日志',
        nodeId: 'C01-BE-LINK-002',
        nodeTitle: 'C01 真实联动复跑与文本取证',
        stage: 'C01',
        author: 'dsh (ROL-BE-001)',
        createdAt: '2026-10-21 19:15:20 (北京时间)',
        size: '86,220 字节',
        sha256: 'c483a9921b10aef021876412abef010293847291038471928371029384710293',
        previewable: true,
        previewContent: `[2026-10-21 19:15:01] INFO [collector]: Starting dsh plugin monitor v0.2.7...\n[2026-10-21 19:15:02] INFO [service]: Handshake acknowledged on port 41062, ping=1ms\n[2026-10-21 19:15:05] INFO [probe-99]: Bounded restart verified, health check: 100% OK\n[2026-10-21 19:15:08] INFO [audit]: Textual evidence recorded cleanly, zero screenshots.`
      },
      {
        id: 'ART-004',
        title: 'app-release-0.2.7.asar',
        type: 'binary',
        typeName: '打包固件',
        nodeId: 'C01-BE-LINK-002',
        nodeTitle: 'C01 真实联动复跑与文本取证',
        stage: 'C01',
        author: 'dsh (ROL-BE-001)',
        createdAt: '2026-10-21 19:30:00 (北京时间)',
        size: '19,941,454 字节',
        sha256: '5848893fd583109aef8271038a892b1029384710293847102938471029384710',
        previewable: false,
        previewContent: '二进制可执行产物，不支持在浏览器草案中直接内嵌查看。您可以验证其 SHA-256 哈希值或在资源管理器中打开。'
      }
    ],
    // Git 示例：分支关系为示意，非真实仓库拓扑；parents 引用本数组的示例 hash。
    // 固定保存全部历史供两种视图分页；分支筛选依据标记，不冒充 Git 可达性查询。
    gitCommits: [
      {
        hash: '6ba722d',
        fullHash: '6ba722dd479a93e9eb1ae2c47bed46589c3079d9',
        author: '反重力 (Gemini 3.8 Flash)',
        date: '2026-10-21 20:40:00 (北京时间)',
        message: 'feat(ui): 交付 C02 9+1 页面完整可点击草案与逐页视觉自检 (COD-20261021-001/EVD-20261021-001)',
        branch: 'c02-design-draft',
        parents: ['152f36b', '3da3694'],
        parentRelation: 'illustrative'
      },
      {
        hash: '152f36b',
        fullHash: '152f36b8c91a0293e81039da0192847192837481',
        author: '反重力 (Gemini 3.8 Flash)',
        date: '2026-10-21 12:45:00 (北京时间)',
        message: 'fix(ui): 落实 STA-20261020-005 联动排查与自愈修复并重建交付',
        branch: 'c02-design-draft',
        parents: ['9ec55dd'],
        parentRelation: 'illustrative'
      },
      {
        hash: '3da3694',
        fullHash: '3da3694f826d9c490a071d09e5781a942bc7190e',
        author: 'Codex 计划智能体',
        date: '2026-10-21 18:22:10 (北京时间)',
        message: 'docs(c02): 落地 DEC-20261021-003、BRD v0.4、DES-001、STA-001 并升 agents.md v1.53',
        branch: 'main',
        parents: ['9ec55dd', '8b57638'],
        parentRelation: 'illustrative'
      },
      {
        hash: '145eb65',
        fullHash: '145eb65ab4d1cdbd2e6bf8970b6f07703311739d',
        author: 'Codex 计划智能体',
        date: '2026-10-15 16:20:00 (北京时间)',
        message: 'docs(ui): 保存用户确认的简洁工作台页面模板与基线草案 01',
        branch: 'main',
        parents: [],
        parentRelation: 'illustrative'
      },
      {
        hash: '9ec55dd',
        fullHash: '9ec55dd019283748192837481928374819283748',
        author: '反重力 (Gemini 3.8 Flash)',
        date: '2026-10-20 23:10:00 (北京时间)',
        message: 'feat(ui): 完成 E04 真实数据复验与全链路留证（Windows 本机先行）',
        branch: 'frontend/C01',
        parents: ['f98fca1'],
        parentRelation: 'illustrative'
      },
      {
        hash: '8b57638',
        fullHash: '8b57638102938471029384710293847102938471',
        author: 'dsh (deepseekv4.1flash)',
        date: '2026-10-21 09:30:15 (北京时间)',
        message: 'test(be): 严格时序联动环境准备与服务自检',
        branch: 'backend/C01',
        parents: ['3c86f77'],
        parentRelation: 'illustrative'
      },
      {
        hash: '3c86f77',
        fullHash: '3c86f77019283748192837481928374819283748',
        author: 'dsh (deepseekv4.1flash)',
        date: '2026-10-20 18:40:00 (北京时间)',
        message: 'fix(be): 完成 RWK-008 安装级换装验证，0.2.6 接管运行',
        branch: 'backend/C01',
        parents: ['cfc4cd9'],
        parentRelation: 'illustrative'
      },
      {
        hash: 'f98fca1',
        fullHash: 'f98fca100123456789abcdef0123456789abcdef',
        author: '前端示例成员',
        date: '2026-10-18 10:20:00 (北京时间)',
        message: 'docs(ui): 示例历史记录——基础样式规范整理\n\n此条固定保存在草案数据中，用于验证加载更多、长说明换行与完整详情查看；不代表真实仓库提交。',
        branch: 'frontend/C01',
        parents: ['cfc4cd9'],
        parentRelation: 'illustrative'
      },
      {
        hash: 'cfc4cd9',
        fullHash: 'cfc4cd900123456789abcdef0123456789abcdef',
        author: '计划示例成员',
        date: '2026-10-17 14:15:00 (北京时间)',
        message: 'docs(plan): 示例历史记录——共同基线整理（用于演示分叉，非真实父关系）',
        branch: 'main',
        parents: ['145eb65'],
        parentRelation: 'illustrative'
      }
    ],
    // 原始记录 (独立一级页)
    rawRecords: [
      {
        id: 'REC-20261021-01',
        tool: 'dsh 监控插件 v0.2.7',
        session: 'ses_20261021_01_codex',
        occurredAt: '2026-10-21 17:15:30 (北京时间)',
        receivedAt: '2026-10-21 17:15:31.024',
        type: '文件产出事件',
        content: '生成设计文件 docs/work-items/2026/C02/design/DES-20261021-001.md',
        displaySummary: '生成页面设计要求文档',
        associatedNode: 'C02-PLN-001',
        status: 'confirmed',
        statusText: '已确认归属'
      },
      {
        id: 'REC-20261021-02',
        tool: 'GitHub Webhook (只读监听)',
        session: 'gh_push_sync',
        occurredAt: '2026-10-21 18:22:10 (北京时间)',
        receivedAt: '2026-10-21 18:22:11.450',
        type: '版本推送事实',
        content: '提交 3da3694 推送至 origin/main',
        displaySummary: '将提交同步到主分支',
        associatedNode: 'C02-PLN-001',
        status: 'confirmed',
        statusText: '已确认归属'
      },
      {
        id: 'REC-20261021-03',
        tool: '前端开发工作区 (Antigravity)',
        session: 'ses_20261021_02_agy',
        occurredAt: '2026-10-21 20:23:45 (北京时间)',
        receivedAt: '2026-10-21 20:23:46.110',
        type: '开工上报记录',
        content: '角色: 前端施工 (反重力), 模型: Gemini 3.8 Flash, 目标节点: C02-UI-001',
        displaySummary: '反重力登记前端施工任职',
        associatedNode: 'C02-UI-001',
        status: 'confirmed',
        statusText: '已确认归属'
      },
      {
        id: 'REC-20261021-04',
        tool: '文件系统监听器',
        session: 'fs_watch_local',
        occurredAt: '2026-10-21 20:26:15 (北京时间)',
        receivedAt: '2026-10-21 20:26:15.900',
        type: '目录创建记录',
        content: '新建独立草案目录 design-draft/c02/ 及其样式脚本目录',
        displaySummary: '建立页面草案及样式目录',
        associatedNode: 'C02-UI-001',
        status: 'confirmed',
        statusText: '已确认归属'
      },
      {
        id: 'REC-20261021-05',
        tool: 'dsh 监控插件 v0.2.7',
        session: 'ses_20261021_03_be',
        occurredAt: '2026-10-21 19:15:02 (北京时间)',
        receivedAt: '2026-10-21 19:15:02.320',
        type: '健康心跳检查',
        content: '接收端端口 41062 探针联通，健康度 100%',
        displaySummary: '采集服务连接正常',
        associatedNode: 'C01-BE-LINK-002',
        status: 'confirmed',
        statusText: '已确认归属'
      },
      {
        id: 'REC-20261019-OLD32',
        tool: '历史旧插件 v0.2.5',
        session: 'ses_legacy_01',
        occurredAt: '未提供 (DEC-20261019-004 历史行)',
        receivedAt: '2026-10-19 11:20:00.000',
        type: '历史会话记录',
        content: '换装 0.2.7 前的历史观察事件，occurred_at 为空属实',
        displaySummary: '旧记录未提供发生时间',
        associatedNode: 'C01-S04-HISTORY',
        status: 'confirmed',
        statusText: '历史已归档'
      },
      {
        id: 'REC-20261021-PENDING-01',
        tool: '文件系统监听器',
        session: 'fs_watch_local',
        occurredAt: '2026-10-21 19:40:12 (北京时间)',
        receivedAt: '2026-10-21 19:40:13.150',
        type: '未登记文件事实',
        content: '在 evidence/misc_test_probe.txt 检测到新文件，未匹配到当前执行中的节点',
        displaySummary: '发现新文件，请确认所属任务',
        associatedNode: '待核对',
        status: 'pending',
        statusText: '等你确认归属',
        suggestedNode: 'C02-UI-001'
      }
    ],
    // 成员与分工
    members: {
      activeRoles: [
        {
          id: 'ROL-PLN-001',
          roleName: '计划方',
          roleType: 'planner',
          assignee: 'Codex 计划智能体',
          model: 'Codex-2026 (GPT-4 / Claude / 自研)',
          scope: '总体规划、分支合并、验收裁决、两阶段审批流程管理',
          lastHeartbeat: '刚刚 (2026-10-21 21:30:00)',
          currentNode: 'C02-PLN-001',
          currentNodeTitle: '编制 C02 需求与逐页架构',
          status: 'online',
          statusText: '在岗执行中',
          reportStatus: 'reported',
          reportStatusText: '开工上报合规',
          startDate: '2026-10-21 14:00'
        },
        {
          id: 'ROL-BE-001',
          roleName: '后端施工',
          roleType: 'backend',
          assignee: 'dsh',
          model: 'deepseekv4.1flash',
          scope: '服务进程、监控插件、数据持久化、真实联动执行',
          lastHeartbeat: '10 分钟前 (2026-10-21 21:20:00)',
          currentNode: 'C01-BE-LINK-002',
          currentNodeTitle: 'C01 真实联动复跑',
          status: 'online',
          statusText: '在岗执行中',
          reportStatus: 'reported',
          reportStatusText: '开工上报合规',
          startDate: '2026-10-21 16:00'
        },
        {
          id: 'ROL-UI-002',
          roleName: '前端施工',
          roleType: 'frontend',
          assignee: '反重力',
          model: 'Gemini 3.8 Flash',
          scope: '页面架构草案、视觉与交互规范、无服务器双击原型、自检验收',
          lastHeartbeat: '刚刚 (2026-10-21 21:32:00)',
          currentNode: 'C02-UI-001',
          currentNodeTitle: '9+1 页面草案制作与修正',
          status: 'online',
          statusText: '在岗执行中',
          reportStatus: 'reported',
          reportStatusText: '开工上报合规',
          startDate: '2026-10-21 20:00'
        },
        {
          id: 'ROL-EXT-003',
          roleName: '辅助分析',
          roleType: 'analyst',
          assignee: '外部分析助手 (Demo)',
          model: 'Claude 3.5 Haiku',
          scope: '代码静态安全辅助抽查',
          lastHeartbeat: '30 分钟前',
          currentNode: '未上报节点',
          currentNodeTitle: '未指定',
          status: 'warning',
          statusText: '身份不一致 / 未开工上报',
          reportStatus: 'unreported',
          reportStatusText: '未开工上报，需人工核验',
          startDate: '2026-10-21 19:00'
        }
      ],
      history: [
        {
          id: 'ROL-UI-001',
          roleName: '前端施工 (首期)',
          assignee: '反重力',
          model: 'Gemini 3.5 Pro',
          period: '2026-10-13 ~ 2026-10-20',
          reason: '首期 S02~S05 任务完结，升级至 Gemini 3.8 Flash 接续 C02 草案',
          completedNodes: ['C01-UI-S02', 'C01-UI-S03', 'C01-UI-S04', 'C01-UI-S05', 'C01-UI-E04'],
          immutableNotice: '历史档案已封存，不可改写历史执行者与记录。'
        },
        {
          id: 'ROL-BE-OLD',
          roleName: '后端施工 (环境准备期)',
          assignee: 'dsh',
          model: 'deepseek-coder-v2',
          period: '2026-10-11 ~ 2026-10-15',
          reason: '模型例行更新换代至 deepseekv4.1flash，新建任职承接 F09 返工',
          completedNodes: ['C01-S01-ENV', 'C01-S02-SCHEMA'],
          immutableNotice: '历史档案已封存，不可改写历史执行者与记录。'
        }
      ]
    },
    // 设置页配置
    settings: {
      project: {
        name: 'myprojecttool',
        directory: 'D:/myprojecttool',
        gitRepo: 'https://github.com/example/myprojecttool.git',
        currentCycle: '2026/C02',
        cycleStructure: '年度规划 > 2026 > C02 周期',
        storageType: '本地 SQLite + 文件目录规范'
      },
      collector: {
        dshPlugin: 'v0.2.7 已安装 (0.2.6/0.2.5 留档停用)',
        port: 41062,
        serverPid: 18420,
        mode: '双端独立运行，无截图纯文本化',
        autoRetry: '1s 自动重试 + 5s 缓冲队列'
      },
      directoryTemplate: {
        standardTree: [
          { path: '.c01/project.json', desc: '项目基本信息与周期定义', status: 'valid' },
          { path: '.c01/roles.json', desc: '在岗与任职登记（开工上报自动写入）', status: 'valid' },
          { path: '.c01/nodes.json', desc: '节点清单、状态与归属（开工交付时更新）', status: 'valid' },
          { path: 'plans/', desc: '工作计划书目录（PLN-*.md）', status: 'valid' },
          { path: 'handoff/', desc: '交接工单目录（STA-*.md）', status: 'valid' },
          { path: 'delivery/', desc: '交付工单与报告（COD-*.md / EVD-*.md）', status: 'valid' },
          { path: 'acceptance/', desc: '独立验收与复核记录（ACC-*.md）', status: 'valid' },
          { path: 'evidence/<node_id>/', desc: '节点专属证据文件存放区', status: 'warning', notice: '检测到 1 个未关联节点证据' }
        ],
        configurableNote: '说明：以上为系统标准推荐目录结构。每个项目的实际映射可在当前设置中进行自定义绑定。'
      }
    }
  },

  // 示例项目 B: 演示项目切换干净、完全无残留
  'proj-beta': {
    id: 'proj-beta',
    name: 'sample-ecommerce-web (轻量电商系统)',
    shortName: 'ecommerce-web',
    rootPath: 'D:/projects/sample-ecommerce-web',
    repository: 'https://github.com/example/sample-ecommerce-web.git',
    defaultBranch: 'main',
    currentCycle: '第四季度 (Q4)',
    cycleStructure: '敏捷冲刺 > 2026 > Q4',
    currentStage: '里程碑 01: 基础购物车构建',
    lastOpened: '3 天前 (2026-10-18)',
    status: 'idle',
    collectorStatus: {
      connected: false,
      pluginVersion: '未安装',
      port: 0,
      latencyMs: 0,
      lastHeartbeat: '3 天前'
    },
    directoryCompliance: {
      status: 'valid',
      scannedPaths: 12,
      validPaths: 12,
      pendingPaths: 0,
      noticeMessage: '目录结构符合轻量规范，无待核对项。'
    },
    cycles: [
      {
        id: 'cycle-q4',
        name: '2026年度 / 第四季度周期 (Q4-Sprint)',
        period: '2026-10-15 ~ 2026-10-23',
        status: 'in_progress',
        statusLabel: '进行中',
        stageIds: ['stage-q4-s1']
      }
    ],
    stages: [
      {
        id: 'stage-q4-s1',
        name: 'Sprint 01: 基础购物车架构',
        cycle: 'Q4',
        cycleId: 'cycle-q4',
        period: '2026-10-15 ~ 2026-10-23',
        status: 'in_progress',
        statusLabel: '进行中',
        nodeIds: ['ECOMM-001', 'ECOMM-002']
      }
    ],
    graphLines: [
      { type: 'solid', points: '200,185 380,310', label: '工序执行流' }
    ],
    nodes: [
      {
        id: 'ECOMM-001',
        title: '设计购物车数据模型与接口规范',
        graphPos: { x: 200, y: 185, cardX: 180, cardY: 207 },
        period: '2026-10-18',
        stageId: 'stage-q4-s1',
        stageName: 'Sprint 01: 基础购物车架构',
        role: 'backend',
        roleName: '后端开发',
        roleColor: 'backend',
        assignee: 'Alice (全栈工程师)',
        model: '人工编码',
        appointmentId: 'ROL-ECOMM-01',
        timeline: {
          planStart: '2026-10-15',
          planEnd: '2026-10-18',
          actualStart: '2026-10-15',
          actualEnd: '2026-10-18',
          progressPercent: 100
        },
        status: 'completed',
        timeBucket: 'past',
        isCurrent: false,
        summary: {
          received: '产品需求文档 PRD-01',
          delivered: 'cart.schema.json, 单元测试覆盖率 95%',
          evidenceHash: '99281a0293...'
        },
        inputs: [],
        outputs: [],
        relatedRecords: [],
        relatedPlanId: 'PLN-ECOMM-01'
      },
      {
        id: 'ECOMM-002',
        title: '前端购物车卡片与结算页面组件',
        graphPos: { x: 380, y: 310, cardX: 320, cardY: 332 },
        period: '2026-10-19',
        stageId: 'stage-q4-s1',
        stageName: 'Sprint 01: 基础购物车架构',
        role: 'frontend',
        roleName: '前端开发',
        roleColor: 'frontend',
        assignee: 'Bob (前端工程师)',
        model: '人工编码',
        appointmentId: 'ROL-ECOMM-02',
        timeline: {
          planStart: '2026-10-19',
          planEnd: '2026-10-23',
          actualStart: '2026-10-19',
          actualEnd: '进行中',
          progressPercent: 60
        },
        status: 'in_progress',
        timeBucket: 'present',
        isCurrent: true,
        summary: {
          received: 'cart.schema.json 接口规范与 Figma 设计图',
          delivered: 'CartView.vue、CheckoutDrawer.vue 正在实现',
          evidenceHash: '在途'
        },
        inputs: [],
        outputs: [],
        relatedRecords: [],
        relatedPlanId: 'PLN-ECOMM-01'
      }
    ],
    plans: [
      {
        id: 'PLN-ECOMM-01',
        number: 'PLN-ECOMM-Q4',
        title: '电商系统 Q4 敏捷冲刺工作计划',
        version: 'v1.0',
        date: '2026-10-15',
        status: 'active',
        statusLabel: '进行中',
        coveredStages: 'Sprint 01 ~ Sprint 03',
        nodeCount: 2,
        author: 'Alice',
        contentMarkdown: `## 1. 冲刺目标
重点实现本地离线购物车与金额校验。

## 2. 任务清单
| 任务 | 负责人 | 状态 |
|---|---|---|
| 数据规范定义 | Alice | 已完成 |
| 组件开发 | Bob | 进行中 |`
      }
    ],
    artifacts: [
      {
        id: 'ART-B-001',
        title: 'cart-schema-v1.0.json',
        type: 'text',
        typeName: '数据规范',
        nodeId: 'ECOMM-001',
        nodeTitle: '设计购物车数据模型',
        stage: 'Q4-Sprint1',
        author: 'Alice (ROL-ECOMM-01)',
        createdAt: '2026-10-18 16:00:00',
        size: '2,400 字节',
        sha256: '99281a0293847102938471029384710293847102938471029384710293847102',
        previewable: true,
        previewContent: '{\n  "$schema": "http://json-schema.org/draft-07/schema#",\n  "title": "CartItem",\n  "type": "object"\n}'
      }
    ],
    gitCommits: [
      {
        hash: 'b719401',
        fullHash: 'b719401928374819283748192837481928374819',
        author: 'Alice',
        date: '2026-10-18 16:30:00',
        message: 'feat: 完成购物车基础数据结构与校验规则',
        branch: 'main',
        parents: null,
        parentRelation: 'unknown'
      }
    ],
    rawRecords: [
      {
        id: 'REC-ECOMM-01',
        tool: 'VS Code Git Extension',
        session: 'vscode_sess_01',
        occurredAt: '2026-10-18 16:29:00 (北京时间)',
        receivedAt: '2026-10-18 16:29:01.000',
        type: '代码提交事实',
        content: '提交 b719401',
        associatedNode: 'ECOMM-001',
        status: 'confirmed',
        statusText: '已确认归属'
      }
    ],
    members: {
      activeRoles: [
        {
          id: 'ROL-ECOMM-01',
          roleName: '后端开发',
          roleType: 'backend',
          assignee: 'Alice',
          model: '人类开发者',
          scope: '购物车服务与订单处理',
          lastHeartbeat: '3 天前',
          currentNode: '无',
          currentNodeTitle: '空闲',
          status: 'offline',
          statusText: '离线',
          reportStatus: 'reported',
          reportStatusText: '开工上报合规',
          startDate: '2026-10-15'
        },
        {
          id: 'ROL-ECOMM-02',
          roleName: '前端开发',
          roleType: 'frontend',
          assignee: 'Bob',
          model: '人类开发者',
          scope: 'UI 组件与端到端测试',
          lastHeartbeat: '昨天',
          currentNode: 'ECOMM-002',
          currentNodeTitle: '前端购物车组件开发',
          status: 'online',
          statusText: '在岗执行中',
          reportStatus: 'reported',
          reportStatusText: '开工上报合规',
          startDate: '2026-10-19'
        }
      ],
      history: []
    },
    settings: {
      project: {
        name: 'sample-ecommerce-web',
        directory: 'D:/projects/sample-ecommerce-web',
        gitRepo: 'https://github.com/example/sample-ecommerce-web.git',
        currentCycle: '2026/Q4',
        cycleStructure: '敏捷冲刺 > 2026 > Q4',
        storageType: '本地文件目录'
      },
      collector: {
        dshPlugin: '未安装',
        port: 0,
        serverPid: 0,
        mode: '未配置',
        autoRetry: '无'
      },
      directoryTemplate: {
        standardTree: [
          { path: 'package.json', desc: '包描述文件', status: 'valid' },
          { path: 'src/', desc: '前端业务源码', status: 'valid' }
        ],
        configurableNote: '标准轻量项目结构'
      }
    }
  },
  // B02 专项：支持中文与含空格工程路径的示例空间
  'proj-chinese-space': {
    id: 'proj-chinese-space',
    name: '工序示例项目 (带 空 格 与 中 文)',
    shortName: '工序示例',
    rootPath: 'D:/my project test/工序 01 目录/sample project with space/',
    repository: 'https://github.com/example/sample project with space.git',
    defaultBranch: 'main',
    currentCycle: '第一周期 (C01)',
    cycleStructure: '年度规划 > 2026 > C01 周期',
    currentStage: 'S01 核心链路打通',
    lastOpened: '昨天 (2026-10-20 18:00)',
    status: 'active',
    collectorStatus: { connected: true, pluginVersion: 'v0.2.7', port: 41062, latencyMs: 2, lastHeartbeat: '2026-10-20 18:00:00' },
    directoryCompliance: { status: 'valid', scannedPaths: 24, validPaths: 24, pendingPaths: 0, noticeMessage: '路径包含空格与中文，校验与分词解析全部通过。' },
    cycles: [
      {
        id: 'cycle-c01',
        name: '2026年度 / 第一周期 (C01: 基础建设)',
        period: '2026-10-10 ~ 2026-10-20',
        status: 'completed',
        statusLabel: '已归档',
        stageIds: ['stage-c01-s1']
      }
    ],
    stages: [
      {
        id: 'stage-c01-s1',
        name: '阶段 S01: 核心链路打通',
        cycle: 'C01',
        cycleId: 'cycle-c01',
        period: '2026-10-10 ~ 2026-10-20',
        status: 'completed',
        statusLabel: '已验收',
        nodeIds: ['CSP-001']
      }
    ],
    graphLines: [
      { type: 'solid', points: '200,185 380,310', label: '主干工序流' }
    ],
    nodes: [
      {
        id: 'CSP-001',
        title: '验证空格与中文路径解析正确性与排版折行',
        graphPos: { x: 200, y: 185, cardX: 180, cardY: 207 },
        period: '2026-10-15',
        stageId: 'stage-c01-s1',
        stageName: '阶段 S01: 核心链路打通',
        role: 'planner',
        roleName: '计划方',
        roleColor: 'planner',
        assignee: 'Codex 计划智能体',
        model: 'Codex-2026',
        appointmentId: 'ROL-CSP-01',
        timeline: { planStart: '2026-10-10', planEnd: '2026-10-15', actualStart: '2026-10-10', actualEnd: '2026-10-15', progressPercent: 100 },
        status: 'completed',
        timeBucket: 'past',
        isCurrent: true,
        summary: { received: '空间路径容错指令', delivered: '路径适配自检报告', evidenceHash: 'e3b0c44...' },
        inputs: [],
        outputs: [],
        relatedRecords: [],
        relatedPlanId: 'PLN-CSP-01'
      }
    ],
    plans: [
      { id: 'PLN-CSP-01', number: 'PLN-CSP-01', title: '路径容错专项工作计划', version: 'v1.0', date: '2026-10-10', status: 'approved', statusLabel: '已批准', coveredStages: 'C01', nodeCount: 1, author: 'Codex', contentMarkdown: '# 路径容错专项计划书\n测试在包含中文和空格目录下的工作台排版表现。' }
    ],
    artifacts: [
      { id: 'ART-CSP-01', title: 'path-test-report.md', type: 'markdown', typeName: 'Markdown 报告', stage: 'C01', author: 'Codex', createdAt: '2026-10-15 10:00:00 (北京时间)', size: '2,400 字节', sha256: '112233445566778899aabbccddeeff00112233445566778899aabbccddeeff00', previewable: true, path: 'D:/my project test/工序 01 目录/sample project with space/docs/report.md', nodeId: 'CSP-001', nodeTitle: '验证空格与中文路径解析正确性与排版折行', previewContent: '# 路径兼容报告\n路径：D:/my project test/工序 01 目录/sample project with space/ 正常解析。' }
    ],
    gitCommits: [
      {
        hash: 'c5ace01',
        fullHash: 'c5ace0100123456789abcdef0123456789abcdef',
        author: 'Codex',
        date: '2026-10-15 10:30',
        message: 'test: 验证中文与空格路径正常提交（示例）',
        branch: 'main',
        parents: null,
        parentRelation: 'unknown'
      }
    ],
    rawRecords: [
      { id: 'REC-CSP-01', tool: '文件系统', type: '路径探针扫描', occurredAt: '2026-10-15 09:30:00 (北京时间)', receivedAt: '2026-10-15 09:30:01 (北京时间)', session: '未提供', status: 'confirmed', statusText: '已确认归属', associatedNode: 'CSP-001', displaySummary: '已扫描含中文与空格的工程目录', content: '成功扫描 D:/my project test/工序 01 目录/sample project with space/' }
    ],
    members: {
      activeRoles: [
        { id: 'ROL-CSP-01', roleName: '计划方', roleType: 'planner', assignee: 'Codex 计划智能体', model: 'Codex-2026', scope: '全局管理', lastHeartbeat: '昨天', currentNode: 'CSP-001', currentNodeTitle: '验证空格与中文路径解析正确性', status: 'online', statusText: '在岗', reportStatus: 'reported', reportStatusText: '已上报', startDate: '2026-10-10' }
      ],
      history: []
    },
    settings: {
      project: { name: '工序示例项目 (带 空 格 与 中 文)', directory: 'D:/my project test/工序 01 目录/sample project with space/', gitRepo: 'https://github.com/example/sample project with space.git', currentCycle: '2026/C01', cycleStructure: '2026/C01', storageType: '本地文件目录' },
      collector: { dshPlugin: 'v0.2.7', port: 41062, serverPid: 1001, mode: '守护监听', autoRetry: '1s' },
      directoryTemplate: { standardTree: [{ path: '.c01/project.json', desc: '项目定义', status: 'valid' }], configurableNote: '包含空格与中文目录' }
    }
  }
};
