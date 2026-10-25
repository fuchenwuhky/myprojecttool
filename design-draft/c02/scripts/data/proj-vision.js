/** 产线 AI 视觉质检示例项目，覆盖 2026-10-19 至 2026-10-25 共 7 天。 */
const PROJ_VISION = {
  id: 'proj-vision',
  name: '镜头巡检',
  shortName: '镜头巡检',
  rootPath: 'D:/vision-lab/lens-inspection',
  repository: 'https://github.com/example/lens-inspection.git',
  defaultBranch: 'main',
  currentCycle: '2026年度 / 试运行周',
  cycleStructure: '年度规划 > 2026 > 试运行周',
  currentStage: '工位试运行与误报复核',
  lastOpened: '今天 15:10',
  status: 'active',
  collectorStatus: {
    connected: true,
    pluginVersion: 'v0.2.7',
    port: 41088,
    latencyMs: 18,
    lastHeartbeat: '2026-10-25 15:08:00'
  },
  directoryCompliance: {
    status: 'pending',
    scannedPaths: 8,
    validPaths: 7,
    pendingPaths: 1,
    noticeMessage: '10-23 的划痕样本目录还没有挂到工序上。'
  },
  cycles: [
    {
      id: 'cycle-vision-w1',
      name: '2026-10-19 ~ 2026-10-25 试运行周',
      period: '2026-10-19 ~ 2026-10-25',
      status: 'in_progress',
      statusLabel: '进行中',
      stageIds: ['stage-vision-s1', 'stage-vision-s2']
    }
  ],
  stages: [
    {
      id: 'stage-vision-s1',
      name: '样本、标注与第一轮模型',
      cycle: '试运行周',
      cycleId: 'cycle-vision-w1',
      period: '2026-10-19 ~ 2026-10-22',
      status: 'completed',
      statusLabel: '已完成',
      nodeIds: ['VIS-01', 'VIS-02', 'VIS-03', 'VIS-04']
    },
    {
      id: 'stage-vision-s2',
      name: '误报复盘、工位界面与试运行',
      cycle: '试运行周',
      cycleId: 'cycle-vision-w1',
      period: '2026-10-23 ~ 2026-10-25',
      status: 'in_progress',
      statusLabel: '进行中',
      nodeIds: ['VIS-05', 'VIS-06', 'VIS-07']
    }
  ],
  graphLines: [],
  nodes: [
    {
      id: 'VIS-01', title: '相机标定与六类缺陷定义', period: '2026-10-19',
      graphPos: { x: 180, y: 60, cardX: 150, cardY: 82 },
      stageId: 'stage-vision-s1', stageName: '样本、标注与第一轮模型',
      role: 'planner', roleName: '视觉计划', roleColor: 'planner',
      assignee: '林可', model: '人工', appointmentId: 'ROL-VIS-01',
      timeline: { planStart: '2026-10-19', planEnd: '2026-10-19', actualStart: '2026-10-19', actualEnd: '2026-10-19', progressPercent: 100 },
      status: 'completed', timeBucket: 'past', isCurrent: false,
      summary: { received: '工位照片 12 张', delivered: '缺陷类别表 v1', evidenceHash: 'a11ce001' },
      inputs: [], outputs: [], relatedRecords: ['REC-VIS-19'], relatedPlanId: 'PLN-VIS-001'
    },
    {
      id: 'VIS-02', title: '白班产线连续采集 480 张金属面板', period: '2026-10-20',
      graphPos: { x: 360, y: 185, cardX: 330, cardY: 207 },
      stageId: 'stage-vision-s1', stageName: '样本、标注与第一轮模型',
      role: 'backend', roleName: '采集', roleColor: 'backend',
      assignee: '周宁', model: '采集脚本', appointmentId: 'ROL-VIS-02',
      timeline: { planStart: '2026-10-20', planEnd: '2026-10-20', actualStart: '2026-10-20', actualEnd: '2026-10-20', progressPercent: 100 },
      status: 'completed', timeBucket: 'past', isCurrent: false,
      summary: { received: '标定参数', delivered: 'samples/2026-10-20/', evidenceHash: 'b22ce002' },
      inputs: [], outputs: [], relatedRecords: ['REC-VIS-20'], relatedPlanId: 'PLN-VIS-001'
    },
    {
      id: 'VIS-03', title: '划痕、凹坑、油污、错位、缺件、反光六类标注规范', period: '2026-10-21',
      graphPos: { x: 540, y: 60, cardX: 510, cardY: 82 },
      stageId: 'stage-vision-s1', stageName: '样本、标注与第一轮模型',
      role: 'planner', roleName: '标注', roleColor: 'planner',
      assignee: '林可', model: '人工', appointmentId: 'ROL-VIS-01',
      timeline: { planStart: '2026-10-21', planEnd: '2026-10-21', actualStart: '2026-10-21', actualEnd: '2026-10-21', progressPercent: 100 },
      status: 'completed', timeBucket: 'past', isCurrent: false,
      summary: { received: '480 张样本', delivered: '标注规范 v1', evidenceHash: 'c33ce003' },
      inputs: [], outputs: [], relatedRecords: ['REC-VIS-21'], relatedPlanId: 'DES-VIS-001'
    },
    {
      id: 'VIS-04', title: '缺陷分类模型第一轮训练', period: '2026-10-22',
      graphPos: { x: 720, y: 185, cardX: 690, cardY: 207 },
      stageId: 'stage-vision-s1', stageName: '样本、标注与第一轮模型',
      role: 'backend', roleName: '模型', roleColor: 'backend',
      assignee: '周宁', model: '训练作业', appointmentId: 'ROL-VIS-02',
      timeline: { planStart: '2026-10-22', planEnd: '2026-10-22', actualStart: '2026-10-22', actualEnd: '2026-10-22', progressPercent: 100 },
      status: 'completed', timeBucket: 'past', isCurrent: false,
      summary: { received: '已标注 360 张', delivered: 'vision-defect-r1.onnx', evidenceHash: 'd44ce004' },
      inputs: [], outputs: [], relatedRecords: ['REC-VIS-22'], relatedPlanId: 'PLN-VIS-001'
    },
    {
      id: 'VIS-05', title: '反光被误判为划痕的 26 张复盘', period: '2026-10-23',
      graphPos: { x: 900, y: 60, cardX: 870, cardY: 82 },
      stageId: 'stage-vision-s2', stageName: '误报复盘、工位界面与试运行',
      role: 'planner', roleName: '复核', roleColor: 'planner',
      assignee: '林可', model: '人工', appointmentId: 'ROL-VIS-01',
      timeline: { planStart: '2026-10-23', planEnd: '2026-10-23', actualStart: '2026-10-23', actualEnd: '2026-10-23', progressPercent: 100 },
      status: 'completed', timeBucket: 'past', isCurrent: false,
      summary: { received: '第一轮误报清单', delivered: '反光样本单列', evidenceHash: 'e55ce005' },
      inputs: [], outputs: [], relatedRecords: ['REC-VIS-23'], relatedPlanId: 'ISS-VIS-001'
    },
    {
      id: 'VIS-06', title: '工位屏幕上的今日缺陷与置信度', period: '2026-10-24',
      graphPos: { x: 1080, y: 310, cardX: 1050, cardY: 332 },
      stageId: 'stage-vision-s2', stageName: '误报复盘、工位界面与试运行',
      role: 'frontend', roleName: '工位界面', roleColor: 'frontend',
      assignee: '苏晚', model: '人工', appointmentId: 'ROL-VIS-03',
      timeline: { planStart: '2026-10-24', planEnd: '2026-10-24', actualStart: '2026-10-24', actualEnd: '2026-10-24', progressPercent: 100 },
      status: 'completed', timeBucket: 'past', isCurrent: false,
      summary: { received: '误报复盘结论', delivered: '工位页三栏', evidenceHash: 'f66ce006' },
      inputs: [], outputs: [], relatedRecords: ['REC-VIS-24'], relatedPlanId: 'DES-VIS-001'
    },
    {
      id: 'VIS-07', title: '夜班试运行：连续两小时漏检与未登记相机', period: '2026-10-25',
      graphPos: { x: 1260, y: 185, cardX: 1230, cardY: 207 },
      stageId: 'stage-vision-s2', stageName: '误报复盘、工位界面与试运行',
      role: 'backend', roleName: '试运行', roleColor: 'backend',
      assignee: '周宁', model: '试运行脚本', appointmentId: 'ROL-VIS-02',
      timeline: { planStart: '2026-10-25', planEnd: '2026-10-25', actualStart: '2026-10-25', actualEnd: '进行中', progressPercent: 70 },
      status: 'in_progress', timeBucket: 'present', isCurrent: true,
      summary: { received: '工位页与第二轮模型', delivered: '试运行记录尚未收口', evidenceHash: '在途' },
      inputs: [], outputs: [], relatedRecords: ['REC-VIS-25A', 'REC-VIS-25B'], relatedPlanId: 'ISS-VIS-001'
    }
  ],
  plans: [
    {
      id: 'PLN-VIS-001', prefix: 'PLN', number: 'PLN-VIS-001', title: '镜头巡检试运行周计划',
      version: 'v1.0', date: '2026-10-19', status: 'active', statusLabel: '进行中',
      coveredStages: '样本到试运行', nodeCount: 7, author: '林可',
      contentMarkdown: '## 这一周\n10-19 标定，10-20 采集，10-21 标注，10-22 训练，10-23 误报，10-24 工位页，10-25 试运行。\n\n| 日 | 事项 | 状态 |\n|---|---|---|\n| 10-19 | 标定与类别 | 完成 |\n| 10-25 | 夜班试运行 | 进行中 |'
    },
    {
      id: 'DES-VIS-001', prefix: 'DES', number: 'DES-VIS-001', title: '工位屏幕只显示今日缺陷',
      version: 'v1.0', date: '2026-10-24', status: 'draft', statusLabel: '草稿',
      coveredStages: '工位界面', nodeCount: 1, author: '苏晚',
      contentMarkdown: '## 屏幕\n左列今日图片，中列缺陷名和置信度，右列放行或复检。不在这块屏幕上放训练日志。'
    },
    {
      id: 'ISS-VIS-001', prefix: 'ISS', number: 'ISS-VIS-001', title: '反光误判为划痕',
      version: 'v1.0', date: '2026-10-23', status: 'active', statusLabel: '未关闭',
      coveredStages: '误报复盘', nodeCount: 1, author: '林可',
      contentMarkdown: '## 现象\n26 张强反光被记成划痕。处理是把反光单独成类，不并进划痕。'
    }
  ],
  artifacts: [
    {
      id: 'ART-VIS-001', title: '缺陷类别与判定边界.md', type: 'markdown', typeName: '标注规范',
      nodeId: 'VIS-03', nodeTitle: '六类标注规范', stage: '试运行周', author: '林可',
      createdAt: '2026-10-21 18:20:00 (北京时间)', size: '6,420 字节',
      sha256: '1111111111111111111111111111111111111111111111111111111111111111',
      previewable: true,
      previewContent: '# 六类缺陷\n\n## 判定\n\n| 类别 | 页面名 | 路由 |\n|---|---|---|\n| 划痕 | 划痕专页 | #scratch |\n| 反光 | 反光专页 | #glare |\n| 凹坑 | 凹坑专页 | #dent |\n| 油污 | 油污专页 | #oil |\n| 缺件 | 缺件专页 | #missing |'
    },
    {
      id: 'ART-VIS-002', title: '工位试运行截屏.png', type: 'image', typeName: '页面截图（示例）',
      nodeId: 'VIS-06', nodeTitle: '工位屏幕', stage: '试运行周', author: '苏晚',
      createdAt: '2026-10-24 21:05:00 (北京时间)', size: '78,691 字节',
      sha256: '2222222222222222222222222222222222222222222222222222222222222222',
      previewable: true, imageSrc: 'screenshots/01-questions-clean-1280.png',
      previewContent: '示例截屏，用来看图片在阅读区里是否被裁切。'
    },
    {
      id: 'ART-VIS-003', title: 'night-shift-run.log', type: 'test-log', typeName: '文本测试记录',
      nodeId: 'VIS-07', nodeTitle: '夜班试运行', stage: '试运行周', author: '周宁',
      createdAt: '2026-10-25 14:40:00 (北京时间)', size: '18,240 字节',
      sha256: '3333333333333333333333333333333333333333333333333333333333333333',
      previewable: true,
      testSummary: { total: 42, passed: 40, failed: 2, duration: '2 小时' },
      previewContent: 'INFO [runner] 夜班试运行开始\nWARN [glare] 两张强反光仍被记成划痕\nINFO [runner] 40 通过，2 失败'
    },
    {
      id: 'ART-VIS-004', title: 'vision-defect-r1.onnx', type: 'binary', typeName: '模型文件',
      nodeId: 'VIS-04', nodeTitle: '第一轮训练', stage: '试运行周', author: '周宁',
      createdAt: '2026-10-22 23:10:00 (北京时间)', size: '86,044,672 字节',
      sha256: '4444444444444444444444444444444444444444444444444444444444444444',
      previewable: false, previewContent: ''
    }
  ],
  gitCommits: [
    { hash: 'c19a001', fullHash: 'c19a001aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', author: '林可', date: '2026-10-19 17:40:00', message: 'docs: 写下六类缺陷和相机标定步骤', branch: 'main', parents: [], parentRelation: 'illustrative' },
    { hash: 'c20b002', fullHash: 'c20b002bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', author: '周宁', date: '2026-10-20 19:12:00', message: 'feat: 接入白班采集，480 张面板落盘', branch: 'main', parents: ['c19a001'], parentRelation: 'illustrative' },
    { hash: 'c21c003', fullHash: 'c21c003ccccccccccccccccccccccccccccccccc', author: '林可', date: '2026-10-21 18:24:00', message: 'docs: 标注规范把反光和划痕分开写', branch: 'vision/train', parents: ['c20b002'], parentRelation: 'illustrative' },
    { hash: 'c22d004', fullHash: 'c22d004ddddddddddddddddddddddddddddddddd', author: '周宁', date: '2026-10-22 23:16:00', message: 'feat: 提交第一轮缺陷分类模型', branch: 'vision/train', parents: ['c21c003'], parentRelation: 'illustrative' },
    { hash: 'c23e005', fullHash: 'c23e005eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', author: '林可', date: '2026-10-23 16:48:00', message: 'fix: 26 张反光误报改判，不并进划痕类', branch: 'main', parents: ['c20b002'], parentRelation: 'illustrative' },
    { hash: 'c24f006', fullHash: 'c24f006fffffffffffffffffffffffffffffffff', author: '苏晚', date: '2026-10-24 21:08:00', message: 'feat: 工位屏幕分成今日图片、缺陷名、放行三栏', branch: 'main', parents: ['c23e005', 'c22d004'], parentRelation: 'illustrative' },
    { hash: 'c25g007', fullHash: 'c25g007ggggggggggggggggggggggggggggggggg', author: '周宁', date: '2026-10-25 14:46:00', message: 'test: 夜班两小时试运行，40 通过 2 失败，未登记相机的观察单独留下', branch: 'main', parents: ['c24f006'], parentRelation: 'illustrative' }
  ],
  rawRecords: [
    { id: 'REC-VIS-19', tool: '标定记录', session: 'cam-01', occurredAt: '2026-10-19 17:32:00 (北京时间)', receivedAt: '2026-10-19 17:32:02.000', type: '标定', content: '完成工位相机标定，记下六类缺陷名称。', associatedNode: 'VIS-01', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-20', tool: '采集脚本', session: 'grab-20', occurredAt: '2026-10-20 19:05:00 (北京时间)', receivedAt: '2026-10-20 19:05:01.000', type: '采集', content: '白班连续采集 480 张金属面板。', associatedNode: 'VIS-02', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-21', tool: '标注表', session: 'label-21', occurredAt: '2026-10-21 18:18:00 (北京时间)', receivedAt: '2026-10-21 18:18:03.000', type: '标注', content: '划痕与反光分开成类，避免强反光算成划痕。', associatedNode: 'VIS-03', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-22', tool: '训练作业', session: 'train-22', occurredAt: '2026-10-22 23:02:00 (北京时间)', receivedAt: '2026-10-22 23:02:04.000', type: '训练', content: '第一轮模型训练结束，权重已落盘。', associatedNode: 'VIS-04', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-23', tool: '复盘表', session: 'review-23', occurredAt: '2026-10-23 16:40:00 (北京时间)', receivedAt: '2026-10-23 16:40:02.000', type: '复盘', content: '26 张强反光改判。样本目录 samples/defects/2026-10-23/scratch-on-metal-panel-batch-17/ 还没有挂到工序。', associatedNode: 'VIS-05', status: 'pending', statusText: '等你确认归属', suggestedNode: 'VIS-05' },
    { id: 'REC-VIS-24', tool: '工位页', session: 'ui-24', occurredAt: '2026-10-24 21:02:00 (北京时间)', receivedAt: '2026-10-24 21:02:01.000', type: '界面', content: '工位屏幕改成三栏：今日图片、缺陷名和置信度、放行或复检。', associatedNode: 'VIS-06', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-25A', tool: '试运行', session: 'night-25', occurredAt: '2026-10-25 14:36:00 (北京时间)', receivedAt: '2026-10-25 14:36:02.000', type: '试运行', content: '夜班两小时，42 项里 40 项通过，2 项仍把反光记成划痕。', associatedNode: 'VIS-07', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-25B', tool: '未登记相机', session: 'cam-unknown', occurredAt: '2026-10-25 14:50:00 (北京时间)', receivedAt: '2026-10-25 14:50:01.000', type: '观察', content: '一台没有开工登记的侧面相机送来 3 张图。', associatedNode: '待核对', status: 'pending', statusText: '等你确认归属', suggestedNode: 'VIS-07' }
  ],
  members: {
    activeRoles: [
      { id: 'ROL-VIS-01', roleName: '视觉计划', roleType: 'planner', assignee: '林可', model: '人工', scope: '缺陷类别、标注规范和误报复盘', lastHeartbeat: '今天 15:02', currentNode: 'VIS-05', currentNodeTitle: '反光误报复盘', status: 'online', statusText: '在岗', reportStatus: 'reported', reportStatusText: '已登记', startDate: '2026-10-19 09:00' },
      { id: 'ROL-VIS-02', roleName: '采集与模型', roleType: 'backend', assignee: '周宁', model: '训练作业', scope: '样本采集、模型训练和夜班试运行', lastHeartbeat: '今天 15:08', currentNode: 'VIS-07', currentNodeTitle: '夜班试运行', status: 'online', statusText: '在岗', reportStatus: 'reported', reportStatusText: '已登记', startDate: '2026-10-20 08:30' },
      { id: 'ROL-VIS-03', roleName: '工位界面', roleType: 'frontend', assignee: '苏晚', model: '人工', scope: '工位屏幕只放今日缺陷、置信度和放行', lastHeartbeat: '昨天 21:10', currentNode: 'VIS-06', currentNodeTitle: '工位屏幕', status: 'online', statusText: '在岗', reportStatus: 'reported', reportStatusText: '已登记', startDate: '2026-10-24 09:00' },
      { id: 'ROL-VIS-04', roleName: '侧面相机', roleType: 'analyst', assignee: '未登记侧面相机', model: '未知', scope: '夜班自行送来图片', lastHeartbeat: '今天 14:50', currentNode: '未上报节点', currentNodeTitle: '未指定', status: 'warning', statusText: '身份不一致', reportStatus: 'unreported', reportStatusText: '未开工上报，需人工核验', startDate: '2026-10-25 14:50' }
    ],
    history: [
      { id: 'ROL-VIS-02A', roleName: '采集（标定日）', assignee: '周宁', model: '采集脚本 v0', period: '2026-10-19 ~ 2026-10-19', reason: '标定日只负责架设相机，10-20 起改为采集与训练，新建任职，不改这一天的记录。', completedNodes: ['VIS-01'], immutableNotice: '历史档案已封存，不可改写。' }
    ]
  },
  settings: {
    project: {
      name: '镜头巡检',
      directory: 'D:/vision-lab/lens-inspection',
      gitRepo: 'https://github.com/example/lens-inspection.git',
      currentCycle: '试运行周',
      cycleStructure: '年度规划 > 2026 > 试运行周',
      storageType: '本地目录'
    },
    collector: {
      dshPlugin: 'v0.2.7 已安装',
      port: 41088,
      serverPid: 22041,
      mode: '只读采集，不启停相机进程',
      autoRetry: '1 秒重试'
    },
    directoryTemplate: {
      standardTree: [
        { path: 'samples/2026-10-20/', desc: '白班 480 张面板', status: 'valid' },
        { path: 'labels/v1/', desc: '六类标注规范', status: 'valid' },
        { path: 'models/vision-defect-r1.onnx', desc: '第一轮模型', status: 'valid' },
        { path: 'samples/defects/2026-10-23/scratch-on-metal-panel-batch-17/', desc: '划痕复盘批次', status: 'pending', notice: '检测到 1 个未挂到工序的样本目录' },
        { path: 'station/', desc: '工位屏幕页面', status: 'valid' },
        { path: 'runs/2026-10-25-night.log', desc: '夜班试运行日志', status: 'valid' },
        { path: 'cameras/side-unknown/', desc: '未登记侧面相机', status: 'valid' },
        { path: 'docs/', desc: '计划、设计与问题记录', status: 'valid' }
      ],
      configurableNote: '试运行周目录'
    }
  }
};

/** 镜头巡检这一周的问答，供消息页按项目读取。 */
const VISION_QUESTIONS = [
  { id: 'Q-VIS-23', kind: '业务问题', status: 'pending_answer', statusLabel: '▶ 待我答复', role: 'planner', roleName: '视觉计划 · 林可', nodeId: 'VIS-05', title: '强反光要不要单独成类，而不是并进划痕？', what: '10-23 有 26 张强反光被记成划痕。', whyUser: '并进划痕会让夜班继续误报。', impact: '只影响反光这一类，不停止 10-25 的试运行。', suggestion: '反光单独成类。' },
  { id: 'NTF-VIS-25', kind: '阶段提醒', status: 'unread', statusLabel: '● 未读提醒', role: 'backend', roleName: '试运行 · 周宁', nodeId: 'VIS-07', title: '夜班试运行已跑完两小时，2 项失败待看', what: '42 项里 40 项通过。', whyUser: '失败的两张仍是反光。', impact: '不自动放行这两张。', suggestion: '先看日志再决定要不要加训。' },
  { id: 'Q-VIS-21', kind: '业务问题', status: 'answered', statusLabel: '✓ 已答复', role: 'planner', roleName: '视觉计划 · 林可', nodeId: 'VIS-03', title: '第一轮训练用 360 张还是等满 480 张？', what: '10-20 采集了 480 张，10-21 只标完 360 张。', whyUser: '等满会推迟 10-22 的训练。', impact: '只用已标注的 360 张。', suggestion: '先训第一轮，剩下 120 张留到复盘。' },
  { id: 'Q-VIS-24', kind: '业务问题', status: 'answered', statusLabel: '✓ 已答复', role: 'frontend', roleName: '工位界面 · 苏晚', nodeId: 'VIS-06', title: '工位屏幕要不要同时放训练损失曲线？', what: '工位操作员只需要今日缺陷和放行。', whyUser: '损失曲线会把屏幕挤乱。', impact: '训练日志留在成品与证据，不进工位屏。', suggestion: '屏幕只留三栏。' }
];
