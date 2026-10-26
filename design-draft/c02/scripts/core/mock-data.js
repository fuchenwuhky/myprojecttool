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
  { id: 'proj-sensor-calib', name: '自动驾驶车载感知标定 (sensor-calibration)', cycle: '2026年度 / 第三周期 (C03)', stage: '阶段 S01: 相机雷达外参联合标定', lastOpened: '1小时前', status: 'active', startDate: '2026-10-16', endDate: '2026-10-25', period: '2026-10-16 ~ 2026-10-25' },
  { id: 'proj-image-sec', name: '容器镜像安全漏洞扫描 (image-scanner-vuln)', cycle: '2026年度 / 第三周期 (C03)', stage: '阶段 S02: CVE 漏洞特征匹配与定级', lastOpened: '3小时前', status: 'active', startDate: '2026-10-14', endDate: '2026-10-24', period: '2026-10-14 ~ 2026-10-24' },
  { id: 'proj-risk-payment', name: '分布式风控结算网关 (risk-payment-gw)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S04: 实时反欺诈流水线', lastOpened: '昨天 (2026-10-24)', status: 'active', startDate: '2026-10-10', endDate: '2026-10-22', period: '2026-10-10 ~ 2026-10-22' },
  { id: 'proj-graph-aml', name: '金融反洗钱图计算引擎 (graph-aml-engine)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S03: 环路交易与关联团伙识别', lastOpened: '昨天 (2026-10-24)', status: 'active', startDate: '2026-10-08', endDate: '2026-10-23', period: '2026-10-08 ~ 2026-10-23' },
  { id: 'proj-scada-lowcode', name: '工业物联网低代码组态 (iot-scada-lowcode)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S02: SVG 工业元件库与数据绑定', lastOpened: '2天前 (2026-10-23)', status: 'active', startDate: '2026-10-05', endDate: '2026-10-22', period: '2026-10-05 ~ 2026-10-22' },
  { id: 'proj-vector-rag', name: '企业级知识库向量检索 (vector-rag-hub)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S02: 语义重排与混合检索', lastOpened: '3天前 (2026-10-22)', status: 'idle', startDate: '2026-10-01', endDate: '2026-10-20', period: '2026-10-01 ~ 2026-10-20' },
  { id: 'proj-rtc-live', name: '超低时延音视频推流 (rtc-live-stream)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S01: WebRTC 拥塞控制算法调优', lastOpened: '3天前 (2026-10-22)', status: 'idle', startDate: '2026-09-28', endDate: '2026-10-20', period: '2026-09-28 ~ 2026-10-20' },
  { id: 'proj-sso-gateway', name: '企业统一单点登录中心 (sso-auth-gateway)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S04: OIDC 协议兼容与多因子认证', lastOpened: '4天前 (2026-10-21)', status: 'idle', startDate: '2026-09-25', endDate: '2026-10-18', period: '2026-09-25 ~ 2026-10-18' },
  { id: 'proj-code-sast', name: '代码静态安全审计平台 (code-audit-sast)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S02: AST 语法树污点追踪分析', lastOpened: '5天前 (2026-10-20)', status: 'idle', startDate: '2026-09-20', endDate: '2026-10-15', period: '2026-09-20 ~ 2026-10-15' },
  { id: 'proj-iot-broker', name: '物联网传感器边缘网关 (iot-edge-broker)', cycle: '2026年度 / 第二周期 (C02)', stage: '阶段 S03: MQTT 协议桥接', lastOpened: '上周 (2026-10-17)', status: 'idle', startDate: '2026-09-20', endDate: '2026-10-15', period: '2026-09-20 ~ 2026-10-15' },
  { id: 'proj-callcenter-qa', name: '智能客服质检流水线 (callcenter-qa)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S03: ASR 语音识别', lastOpened: '2026-09-30', status: 'idle', startDate: '2026-09-01', endDate: '2026-09-30', period: '2026-09-01 ~ 2026-09-30' },
  { id: 'proj-disaster-sync', name: '异地跨数据中心容灾同步 (db-disaster-sync)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: MySQL Binlog 增量抓取与幂等消费', lastOpened: '2026-09-25', status: 'idle', startDate: '2026-08-25', endDate: '2026-09-25', period: '2026-08-25 ~ 2026-09-25' },
  { id: 'proj-smart-grid', name: '智慧微电网能耗预测系统 (smart-grid-forecaster)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S01: 光伏发电功率时序预测模型', lastOpened: '2026-09-18', status: 'idle', startDate: '2026-08-20', endDate: '2026-09-18', period: '2026-08-20 ~ 2026-09-18' },
  { id: 'proj-multicloud-ops', name: '多云资产自动化纳管 (multicloud-ops)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: 资源对账与成本分析', lastOpened: '2026-09-15', status: 'idle', startDate: '2026-08-15', endDate: '2026-09-15', period: '2026-08-15 ~ 2026-09-15' },
  { id: 'proj-trace-ledger', name: '供应链防伪溯源联盟链 (supply-trace-ledger)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S03: 节点背书策略与国密验签', lastOpened: '2026-09-10', status: 'completed', startDate: '2026-08-10', endDate: '2026-09-10', period: '2026-08-10 ~ 2026-09-10' },
  { id: 'proj-agent-bench', name: '大语言模型智能体评估框架 (agent-benchmark-lab)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: 工具调用与长上下文事实评测', lastOpened: '2026-08-30', status: 'completed', startDate: '2026-08-01', endDate: '2026-08-30', period: '2026-08-01 ~ 2026-08-30' },
  { id: 'proj-loadtest-suite', name: '自动化高并发压测套件 (loadtest-suite)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: 压测引擎与分布式施压', lastOpened: '2026-08-28', status: 'completed', startDate: '2026-08-01', endDate: '2026-08-28', period: '2026-08-01 ~ 2026-08-28' },
  { id: 'proj-apm-tracing', name: '分布式全链路拓扑追踪 (distributed-tracing)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: OpenTelemetry 探针自动注入', lastOpened: '2026-08-15', status: 'completed', startDate: '2026-07-15', endDate: '2026-08-15', period: '2026-07-15 ~ 2026-08-15' },
  { id: 'proj-fed-learn', name: '跨机构隐私计算联邦学习 (fed-learn-privacy)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S01: 同态加密与安全多方求交集', lastOpened: '2026-07-31', status: 'completed', startDate: '2026-07-01', endDate: '2026-07-31', period: '2026-07-01 ~ 2026-07-31' },
  { id: 'proj-pact-runner', name: '微服务契约测试平台 (pact-runner)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S01: OpenAPI 规范校验器', lastOpened: '2026-07-20', status: 'completed', startDate: '2026-07-01', endDate: '2026-07-20', period: '2026-07-01 ~ 2026-07-20' },
  { id: 'proj-carbon-tracker', name: '供应链碳足迹计量平台 (carbon-tracker)', cycle: '2026年度 / 第一周期 (C01)', stage: '阶段 S02: 排放因子匹配与汇总', lastOpened: '2026-06-30', status: 'completed', startDate: '2026-06-01', endDate: '2026-06-30', period: '2026-06-01 ~ 2026-06-30' },
  { id: 'proj-lake-gov', name: '企业数据湖生命周期管理 (datalake-governance)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S02: 数据血缘追踪与冷热数据分层', lastOpened: '2026-06-25', status: 'completed', startDate: '2026-06-01', endDate: '2026-06-25', period: '2026-06-01 ~ 2026-06-25' },
  { id: 'proj-speech-ticket', name: '智能语音工单生成器 (speech-to-ticket)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S01: 端侧降噪与关键词提取', lastOpened: '2026-05-25', status: 'completed', startDate: '2026-05-01', endDate: '2026-05-25', period: '2026-05-01 ~ 2026-05-25' },
  { id: 'proj-layout-ocr', name: '版式文档复杂表格提取 (document-layout-ocr)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S01: 多栏排版识别与跨行单元格合并', lastOpened: '2026-05-30', status: 'completed', startDate: '2026-05-10', endDate: '2026-05-30', period: '2026-05-10 ~ 2026-05-30' },
  { id: 'proj-robot-arm', name: '协作机械臂运动学逆解 (robot-arm-motion)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S02: 避障轨迹实时样条平滑插值', lastOpened: '2026-05-12', status: 'completed', startDate: '2026-04-20', endDate: '2026-05-12', period: '2026-04-20 ~ 2026-05-12' },
  { id: 'proj-e2e-orchestr', name: '多端自动化回归测试平台 (e2e-test-orchestrator)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S01: Playwright 脚本录制与断言生成', lastOpened: '2026-04-28', status: 'completed', startDate: '2026-04-05', endDate: '2026-04-28', period: '2026-04-05 ~ 2026-04-28' },
  { id: 'proj-edge-patrol', name: '端侧人脸识别巡更 (edge-patrol-ai)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S01: 模型量化与 NPU 部署', lastOpened: '2026-04-18', status: 'completed', startDate: '2026-04-01', endDate: '2026-04-18', period: '2026-04-01 ~ 2026-04-18' },
  { id: 'proj-dc-monitor', name: '数据中心动力环境监控 (dc-env-monitor)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S01: Modbus 串口协议解包与告警收敛', lastOpened: '2026-03-31', status: 'completed', startDate: '2026-03-10', endDate: '2026-03-31', period: '2026-03-10 ~ 2026-03-31' },
  { id: 'proj-lidar-reconstruct', name: '高保真三维点云重建 (lidar-pointcloud)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S02: 点云配准与网格化', lastOpened: '2026-03-22', status: 'completed', startDate: '2026-03-01', endDate: '2026-03-22', period: '2026-03-01 ~ 2026-03-22' },
  { id: 'proj-pos-offline', name: '零售门店离线 POS 收银系统 (retail-pos-sync)', cycle: '2026年度 / 预研周期 (R0)', stage: '阶段 S02: SQLite 本地离线记账与增量重放', lastOpened: '2026-03-15', status: 'completed', startDate: '2026-02-20', endDate: '2026-03-15', period: '2026-02-20 ~ 2026-03-15' },
  { id: 'proj-dist-lock', name: '高可靠分布式协调锁服务 (dist-lock-coordinator)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S03: Raft 共识选主与租约心跳续期', lastOpened: '2026-02-28', status: 'completed', startDate: '2026-02-05', endDate: '2026-02-28', period: '2026-02-05 ~ 2026-02-28' },
  { id: 'proj-recon-settle', name: '跨币种对账清算系统 (recon-settlement)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S03: 汇率多源同步与清算底账', lastOpened: '2026-02-15', status: 'completed', startDate: '2026-02-01', endDate: '2026-02-15', period: '2026-02-01 ~ 2026-02-15' },
  { id: 'proj-search-index', name: '海量商品实时索引构建 (search-index-indexer)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S02: 倒排索引分段合并与内存缓存预热', lastOpened: '2026-01-30', status: 'completed', startDate: '2026-01-10', endDate: '2026-01-30', period: '2026-01-10 ~ 2026-01-30' },
  { id: 'proj-llm-serving', name: '私有化大模型推理服务 (llm-serving-infra)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S02: vLLM 高并发批处理优化', lastOpened: '2026-01-20', status: 'completed', startDate: '2026-01-05', endDate: '2026-01-20', period: '2026-01-05 ~ 2026-01-20' },
  { id: 'proj-twin-engine', name: '工业产线交互式数字孪生 (digital-twin-3d)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S01: Three.js 场景轻量化减面与加载', lastOpened: '2026-01-12', status: 'completed', startDate: '2025-12-18', endDate: '2026-01-12', period: '2025-12-18 ~ 2026-01-12' },
  { id: 'proj-cv-qc', name: '工业缺陷视觉质检系统 (industrial-cv-qc)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S01: 表面微小瑕疵分类器', lastOpened: '2025-12-28', status: 'completed', startDate: '2025-12-10', endDate: '2025-12-28', period: '2025-12-10 ~ 2025-12-28' },
  { id: 'proj-sec-arena', name: '自动化攻防演练网络靶场 (security-range-arena)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S02: 虚机拓扑一键编排与流量沙盒隔离', lastOpened: '2025-12-20', status: 'completed', startDate: '2025-12-01', endDate: '2025-12-20', period: '2025-12-01 ~ 2025-12-20' },
  { id: 'proj-agri-soil', name: '智慧农田墒情遥感分析 (agri-soil-telemetry)', cycle: '2025年度 / 第四季度 (Q4)', stage: '阶段 S01: 多光谱卫星图层植被指数反演', lastOpened: '2025-12-05', status: 'completed', startDate: '2025-11-15', endDate: '2025-12-05', period: '2025-11-15 ~ 2025-12-05' },
  { id: 'proj-coldchain-iot', name: '冷链环境温湿度遥测 (coldchain-telemetry)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S02: 异常阈值告警与断点续传', lastOpened: '2025-11-30', status: 'completed', startDate: '2025-11-10', endDate: '2025-11-30', period: '2025-11-10 ~ 2025-11-30' },
  { id: 'proj-contract-verify', name: '智能合约 EVM 字节码验证器 (bytecode-verifier)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S02: 形式化验证与重入漏洞符号执行', lastOpened: '2025-11-25', status: 'completed', startDate: '2025-11-05', endDate: '2025-11-25', period: '2025-11-05 ~ 2025-11-25' },
  { id: 'proj-dev-analytics', name: '开发者协同行为分析 (git-dev-analytics)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S01: Git 提交语义热度挖掘', lastOpened: '2025-11-15', status: 'completed', startDate: '2025-11-01', endDate: '2025-11-15', period: '2025-11-01 ~ 2025-11-15' },
  { id: 'proj-cache-proxy', name: '分布式内存缓存代理集群 (cache-proxy-cluster)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S01: 一致性哈希环扩缩容无缝迁移', lastOpened: '2025-11-08', status: 'completed', startDate: '2025-10-18', endDate: '2025-11-08', period: '2025-10-18 ~ 2025-11-08' },
  { id: 'proj-tenant-quota', name: '多租户算力配额动态隔离 (tenant-quota-isolation)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S03: cgroups v2 内存硬限与 CPU 权重', lastOpened: '2025-10-26', status: 'completed', startDate: '2025-10-01', endDate: '2025-10-26', period: '2025-10-01 ~ 2025-10-26' },
  { id: 'proj-canary-gw', name: '微服务渐进式灰度发布网关 (canary-release-gw)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S02: 基于请求头权重的流量精准分流', lastOpened: '2025-10-12', status: 'completed', startDate: '2025-09-18', endDate: '2025-10-12', period: '2025-09-18 ~ 2025-10-12' },
  { id: 'proj-qa-sentiment', name: '工单沟通上下文情绪识别 (sentiment-analysis-qa)', cycle: '2025年度 / 第三季度 (Q3)', stage: '阶段 S01: 负向情绪预警与自动流转主管', lastOpened: '2025-09-28', status: 'completed', startDate: '2025-09-05', endDate: '2025-09-28', period: '2025-09-05 ~ 2025-09-28' },
  { id: 'proj-edge-box', name: '边缘嵌入式视觉计算盒子 (edge-box-analytics)', cycle: '2025年度 / 第二季度 (Q2)', stage: '阶段 S02: INT8 量化模型推理与帧率稳定', lastOpened: '2025-08-30', status: 'completed', startDate: '2025-08-01', endDate: '2025-08-30', period: '2025-08-01 ~ 2025-08-30' },
  { id: 'proj-weld-monitor', name: '高频焊接电流弧压实时监测 (weld-defect-monitor)', cycle: '2025年度 / 第二季度 (Q2)', stage: '阶段 S01: 毫秒级采样特征小波去噪', lastOpened: '2025-08-15', status: 'completed', startDate: '2025-07-20', endDate: '2025-08-15', period: '2025-07-20 ~ 2025-08-15' },
  { id: 'proj-ztna-proxy', name: '企业零信任安全访问网关 (ztna-access-proxy)', cycle: '2025年度 / 第二季度 (Q2)', stage: '阶段 S03: 设备合规指纹与动态权限评估', lastOpened: '2025-07-28', status: 'completed', startDate: '2025-07-05', endDate: '2025-07-28', period: '2025-07-05 ~ 2025-07-28' },
  { id: 'proj-sbom-scanner', name: '软件物料清单依赖分析 (sbom-dependency-scan)', cycle: '2025年度 / 第二季度 (Q2)', stage: '阶段 S02: SPDX 格式导出与开源合规审查', lastOpened: '2025-07-10', status: 'completed', startDate: '2025-06-15', endDate: '2025-07-10', period: '2025-06-15 ~ 2025-07-10' },
  { id: 'proj-aiops-anomaly', name: '智能运维指标时序异常检测 (aiops-anomaly-detector)', cycle: '2025年度 / 第二季度 (Q2)', stage: '阶段 S01: 周期性基线拟合与动态阈值自适应', lastOpened: '2025-06-28', status: 'completed', startDate: '2025-06-01', endDate: '2025-06-28', period: '2025-06-01 ~ 2025-06-28' },
  { id: 'proj-vpp-dispatch', name: '虚拟电厂分布式聚合响应 (vpp-dispatch-system)', cycle: '2025年度 / 第一季度 (Q1)', stage: '阶段 S02: 储能电池充放电混合整数规划', lastOpened: '2025-05-30', status: 'completed', startDate: '2025-05-05', endDate: '2025-05-30', period: '2025-05-05 ~ 2025-05-30' },
  { id: 'proj-ais-vessel', name: '远洋船舶 AIS 轨迹航路预测 (ais-vessel-tracker)', cycle: '2025年度 / 第一季度 (Q1)', stage: '阶段 S01: 空间栅格化航线聚类与异常偏航', lastOpened: '2025-05-15', status: 'completed', startDate: '2025-04-18', endDate: '2025-05-15', period: '2025-04-18 ~ 2025-05-15' },
  { id: 'proj-aviation-turb', name: '民航数值气象湍流预警 (aviation-weather-ai)', cycle: '2025年度 / 第一季度 (Q1)', stage: '阶段 S02: 晴空颠簸概率网格化三维预报', lastOpened: '2025-04-25', status: 'completed', startDate: '2025-04-01', endDate: '2025-04-25', period: '2025-04-01 ~ 2025-04-25' },
  { id: 'proj-contract-diff', name: '双语商务合同法律条款比对 (legal-contract-diff)', cycle: '2025年度 / 第一季度 (Q1)', stage: '阶段 S01: 法律实体对齐与风险免责条款初筛', lastOpened: '2025-04-08', status: 'completed', startDate: '2025-03-12', endDate: '2025-04-08', period: '2025-03-12 ~ 2025-04-08' },
  { id: 'proj-mesh-control', name: '云原生服务网格集中控制面 (mesh-control-plane)', cycle: '2025年度 / 第一季度 (Q1)', stage: '阶段 S03: xDS v3 协议动态下发与连接池隔离', lastOpened: '2025-03-25', status: 'completed', startDate: '2025-03-01', endDate: '2025-03-25', period: '2025-03-01 ~ 2025-03-25' }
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
