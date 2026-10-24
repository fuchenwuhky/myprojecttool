const PROJ_BETA = {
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
};
