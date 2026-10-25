/**
 * C02 前端页面草案 - 模拟数据聚合中心 (Mock Data)
 * 聚合拆分后的各工程数据对象，挂载至 window.MOCK_PROJECTS
 */

/**
 * 构造模拟项目的周期与阶段结构。
 * @param {Object} cfg
 * @param {string} short
 * @returns {Object}
 */
function buildMockProjectStructure(cfg, short) {
  const isAct = cfg.status === 'active';
  const stText = isAct ? '进行中' : '已完成';
  const stVal = isAct ? 'in_progress' : 'completed';
  return {
    cycles: [{
      id: `cycle-${short}`,
      name: cfg.cycle,
      period: cfg.period,
      status: stVal,
      statusLabel: stText
    }],
    stages: [{
      id: `stage-${short}-1`,
      name: cfg.stage,
      cycle: cfg.cycle,
      cycleId: `cycle-${short}`,
      period: cfg.period,
      status: stVal,
      statusLabel: stText,
      nodeIds: [`NODE-${short}-1`]
    }],
    nodes: [{
      id: `NODE-${short}-1`,
      title: `${cfg.name} 核心工序`,
      stageId: `stage-${short}-1`,
      stageName: cfg.stage,
      role: 'frontend',
      roleName: '前端开发',
      roleColor: 'frontend',
      assignee: '开发责任人',
      model: 'Claude 3.5 Sonnet',
      appointmentId: `ROL-${short}-1`,
      timeline: {
        planStart: cfg.startDate,
        planEnd: cfg.endDate,
        actualStart: cfg.startDate,
        actualEnd: cfg.endDate,
        progressPercent: 100
      },
      status: stVal,
      timeBucket: 'present',
      isCurrent: true,
      summary: {
        received: '任务启动指令与技术规格书',
        delivered: '阶段构建成果与验证报告',
        evidenceHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
      },
      inputs: [],
      outputs: [],
      relatedRecords: [],
      relatedPlanId: `PLN-${short}-1`
    }]
  };
}

/**
 * 构造模拟项目的文档、证据与提交记录。
 * @param {Object} cfg
 * @param {string} short
 * @returns {Object}
 */
function buildMockProjectArtifacts(cfg, short) {
  return {
    plans: [{
      id: `PLN-${short}-1`,
      number: `PLN-${short}-01`,
      title: `${cfg.name} 实施方案`,
      version: 'v1.0',
      date: cfg.endDate,
      status: 'approved',
      statusLabel: '已批准',
      coveredStages: cfg.stage,
      nodeCount: 1,
      author: '技术负责人',
      contentMarkdown: `## ${cfg.name} 规划\n\n- 周期：${cfg.cycle}\n- 阶段：${cfg.stage}`
    }],
    artifacts: [{
      id: `ART-${short}-1`,
      title: `EVD-${short}-001-summary.md`,
      type: 'markdown',
      category: 'EVD',
      path: `docs/evidence/EVD-${short}-001.md`,
      size: '12.4 KB',
      date: cfg.endDate,
      author: '开发责任人',
      hash: 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      stage: cfg.stage,
      contentMarkdown: `# ${cfg.name} 交付摘要\n\n已完成既定目标。`
    }],
    gitCommits: [{
      hash: `${short.replace(/-/g, '').slice(0, 7)}`,
      fullHash: `${short.replace(/-/g, '').slice(0, 7)}000000000000000000000000000000000`,
      author: 'Dev Agent',
      date: cfg.endDate,
      message: `feat(${short}): 初始化核心架构骨架`,
      branch: 'main'
    }],
    rawRecords: [{
      id: `REC-${short}-1`,
      time: `${cfg.endDate} 14:00:00`,
      source: 'git',
      author: 'Dev Agent',
      action: 'commit',
      detail: '完成模块架构骨架构建',
      status: 'normal',
      date: cfg.endDate
    }]
  };
}

/**
 * 构造模拟项目的成员与环境配置。
 * @param {Object} cfg
 * @param {string} short
 * @returns {Object}
 */
function buildMockProjectSettings(cfg, short) {
  const isAct = cfg.status === 'active';
  return {
    members: {
      activeRoles: [{
        id: `ROL-${short}-1`,
        roleName: '开发责任人',
        roleType: 'frontend',
        assignee: 'Dev Agent',
        model: 'Claude 3.5 Sonnet',
        scope: '核心模块开发',
        lastHeartbeat: cfg.lastOpened,
        currentNode: `NODE-${short}-1`,
        currentNodeTitle: `${cfg.name} 核心工序`,
        status: 'online',
        statusText: '在岗',
        reportStatus: 'reported',
        reportStatusText: '已上报',
        startDate: cfg.startDate
      }],
      history: []
    },
    settings: {
      project: {
        name: cfg.name,
        directory: `D:/projects/${short}`,
        gitRepo: `https://github.com/example/${short}.git`,
        currentCycle: cfg.cycle,
        cycleStructure: cfg.cycle,
        storageType: '本地文件目录'
      },
      collector: {
        dshPlugin: isAct ? '已安装' : '未安装',
        port: 41000,
        serverPid: 1024,
        mode: '守护进程',
        autoRetry: '开启'
      },
      directoryTemplate: {
        standardTree: [{ path: '.c01/project.json', desc: '项目定义', status: 'valid' }],
        configurableNote: '工程规范映射'
      }
    }
  };
}

/**
 * 组装单个模拟项目的完整数据模型。
 * @param {Object} cfg
 * @returns {Object}
 */
function createSyntheticProject(cfg) {
  const short = cfg.id.replace('proj-', '');
  const struct = buildMockProjectStructure(cfg, short);
  const arts = buildMockProjectArtifacts(cfg, short);
  const meta = buildMockProjectSettings(cfg, short);
  const isAct = cfg.status === 'active';
  return {
    id: cfg.id,
    name: cfg.name,
    shortName: short,
    rootPath: `D:/projects/${short}`,
    repository: `https://github.com/example/${short}.git`,
    defaultBranch: 'main',
    currentCycle: cfg.cycle,
    cycleStructure: cfg.cycle,
    currentStage: cfg.stage,
    lastOpened: cfg.lastOpened,
    status: cfg.status,
    collectorStatus: {
      connected: isAct,
      pluginVersion: isAct ? 'v0.2.7' : '未安装',
      port: isAct ? 41000 : 0,
      latencyMs: 3,
      lastHeartbeat: cfg.lastOpened
    },
    directoryCompliance: {
      status: 'valid',
      scannedPaths: 18,
      validPaths: 18,
      pendingPaths: 0,
      noticeMessage: '项目结构合规。'
    },
    cycles: struct.cycles,
    stages: struct.stages,
    nodes: struct.nodes,
    plans: arts.plans,
    artifacts: arts.artifacts,
    gitCommits: arts.gitCommits,
    rawRecords: arts.rawRecords,
    members: meta.members,
    settings: meta.settings
  };
}

const SYNTHETIC_PROJECT_DEFINITIONS = [
  { id: 'proj-logistics-wms', name: '智能仓储物流监控系统 (logistics-wms)', cycle: '2026年度 / 第三周期 (C03)', stage: '阶段 S02: 自动化分拣调度', lastOpened: '10分钟前', status: 'active', startDate: '2026-10-18', endDate: '2026-10-25', period: '2026-10-18 ~ 2026-10-25' },
  { id: 'proj-dicom-archive', name: '多模态医疗影像归档系统 (dicom-archive)', cycle: '2026年度 / 第三周期 (C03)', stage: '阶段 S01: PACS 接入与无损压缩', lastOpened: '2小时前', status: 'active', startDate: '2026-10-15', endDate: '2026-10-24', period: '2026-10-15 ~ 2026-10-24' },
  { id: 'proj-risk-payment', name: '分布式风控结算网关 (risk-payment-gw)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S04: 实时反欺诈流水线', lastOpened: '昨天 (2026-10-24)', status: 'active', startDate: '2026-10-10', endDate: '2026-10-22', period: '2026-10-10 ~ 2026-10-22' },
  { id: 'proj-vector-rag', name: '企业级知识库向量检索 (vector-rag-hub)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S02: 语义重排与混合检索', lastOpened: '3天前 (2026-10-22)', status: 'idle', startDate: '2026-10-01', endDate: '2026-10-20', period: '2026-10-01 ~ 2026-10-20' },
  { id: 'proj-iot-broker', name: '物联网传感器边缘网关 (iot-edge-broker)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S03: MQTT 协议桥接', lastOpened: '上周 (2026-10-17)', status: 'idle', startDate: '2026-09-20', endDate: '2026-10-15', period: '2026-09-20 ~ 2026-10-15' },
  { id: 'proj-callcenter-qa', name: '智能客服质检流水线 (callcenter-qa)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S03: ASR 语音识别', lastOpened: '2026-09-30', status: 'idle', startDate: '2026-09-01', endDate: '2026-09-30', period: '2026-09-01 ~ 2026-09-30' },
  { id: 'proj-multicloud-ops', name: '多云资产自动化纳管 (multicloud-ops)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: 资源对账与成本分析', lastOpened: '2026-09-15', status: 'idle', startDate: '2026-08-15', endDate: '2026-09-15', period: '2026-08-15 ~ 2026-09-15' },
  { id: 'proj-loadtest-suite', name: '自动化高并发压测套件 (loadtest-suite)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: 压测引擎与分布式施压', lastOpened: '2026-08-28', status: 'completed', startDate: '2026-08-01', endDate: '2026-08-28', period: '2026-08-01 ~ 2026-08-28' },
  { id: 'proj-pact-runner', name: '微服务契约测试平台 (pact-runner)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S01: OpenAPI 规范校验器', lastOpened: '2026-07-20', status: 'completed', startDate: '2026-07-01', endDate: '2026-07-20', period: '2026-07-01 ~ 2026-07-20' },
  { id: 'proj-carbon-tracker', name: '供应链碳足迹计量平台 (carbon-tracker)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: 排放因子匹配与汇总', lastOpened: '2026-06-30', status: 'completed', startDate: '2026-06-01', endDate: '2026-06-30', period: '2026-06-01 ~ 2026-06-30' },
  { id: 'proj-speech-ticket', name: '智能语音工单生成器 (speech-to-ticket)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S01: 端侧降噪与关键词提取', lastOpened: '2026-05-25', status: 'completed', startDate: '2026-05-01', endDate: '2026-05-25', period: '2026-05-01 ~ 2026-05-25' },
  { id: 'proj-edge-patrol', name: '端侧人脸识别巡更 (edge-patrol-ai)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S01: 模型量化与 NPU 部署', lastOpened: '2026-04-18', status: 'completed', startDate: '2026-04-01', endDate: '2026-04-18', period: '2026-04-01 ~ 2026-04-18' },
  { id: 'proj-lidar-reconstruct', name: '高保真三维点云重建 (lidar-pointcloud)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S02: 点云配准与网格化', lastOpened: '2026-03-22', status: 'completed', startDate: '2026-03-01', endDate: '2026-03-22', period: '2026-03-01 ~ 2026-03-22' },
  { id: 'proj-recon-settle', name: '跨币种对账清算系统 (recon-settlement)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S03: 汇率多源同步与清算底账', lastOpened: '2026-02-15', status: 'completed', startDate: '2026-02-01', endDate: '2026-02-15', period: '2026-02-01 ~ 2026-02-15' },
  { id: 'proj-llm-serving', name: '私有化大模型推理服务 (llm-serving-infra)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S02: vLLM 高并发批处理优化', lastOpened: '2026-01-20', status: 'completed', startDate: '2026-01-05', endDate: '2026-01-20', period: '2026-01-05 ~ 2026-01-20' },
  { id: 'proj-cv-qc', name: '工业缺陷视觉质检系统 (industrial-cv-qc)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S01: 表面微小瑕疵分类器', lastOpened: '2025-12-28', status: 'completed', startDate: '2025-12-10', endDate: '2025-12-28', period: '2025-12-10 ~ 2025-12-28' },
  { id: 'proj-coldchain-iot', name: '冷链环境温湿度遥测 (coldchain-telemetry)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S02: 异常阈值告警与断点续传', lastOpened: '2025-11-30', status: 'completed', startDate: '2025-11-10', endDate: '2025-11-30', period: '2025-11-10 ~ 2025-11-30' },
  { id: 'proj-dev-analytics', name: '开发者协同行为分析 (git-dev-analytics)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S01: Git 提交语义热度挖掘', lastOpened: '2025-11-15', status: 'completed', startDate: '2025-11-01', endDate: '2025-11-15', period: '2025-11-01 ~ 2025-11-15' }
];

const MOCK_PROJECTS = {
  'proj-alpha': Object.assign({}, PROJ_ALPHA_BASE, PROJ_ALPHA_RECORDS),
  'proj-beta': PROJ_BETA,
  'proj-chinese-space': PROJ_CHINESE_SPACE,
  'proj-vision': PROJ_VISION
};

for (const item of SYNTHETIC_PROJECT_DEFINITIONS) {
  MOCK_PROJECTS[item.id] = createSyntheticProject(item);
}
