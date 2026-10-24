const PROJ_CHINESE_SPACE = {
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
};
