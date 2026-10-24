const PROJ_ALPHA_RECORDS = {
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
};
