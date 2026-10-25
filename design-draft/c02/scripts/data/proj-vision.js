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
  graphLines: [
    { type: 'solid', points: '180,60 360,185 540,60 720,185 900,60 1260,185', label: '标定到夜班的主线' },
    { type: 'branch', points: '900,60 1080,310 1260,185', label: '工位屏幕并行，汇入夜班' }
  ],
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
      inputs: [], outputs: [], relatedRecords: ['REC-VIS-22', 'ACC-VIS-04'], relatedPlanId: 'PLN-VIS-001'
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
    },
    { id: 'POS-VIS-001', prefix: 'POS', number: 'POS-VIS-001', title: '镜头巡检只看本工位今日缺陷', version: 'v1.0', date: '2026-10-19', status: 'active', statusLabel: '进行中', author: '林可', contentMarkdown: '## 范围\n本周只巡检金属面板，不扩展到其他产线。' },
    { id: 'BRD-VIS-001', prefix: 'BRD', number: 'BRD-VIS-001', title: '六类缺陷必须能分开统计', version: 'v1.0', date: '2026-10-19', status: 'active', statusLabel: '进行中', author: '林可', contentMarkdown: '## 需求\n划痕、凹坑、油污、错位、缺件、反光分开计数。' },
    { id: 'GOV-VIS-001', prefix: 'GOV', number: 'GOV-VIS-001', title: '试运行周的交接仍走文本', version: 'v1.0', date: '2026-10-19', status: 'active', statusLabel: '进行中', author: '林可', contentMarkdown: '## 约定\n夜班结果用文本记录，不把截屏当成验收。' },
    { id: 'MPL-VIS-001', prefix: 'MPL', number: 'MPL-VIS-001', title: '试运行周在训练之前', version: 'v1.0', date: '2026-10-19', status: 'active', statusLabel: '进行中', author: '林可', contentMarkdown: '## 顺序\n标定、采集、标注、训练、复盘、工位、夜班。' },
    { id: 'STA-VIS-001', prefix: 'STA', number: 'STA-VIS-001', title: '10-25 夜班试运行交接', version: 'v1.0', date: '2026-10-25', status: 'active', statusLabel: '进行中', author: '周宁', contentMarkdown: '## 交接\n两小时跑完，2 项失败留给下一班。' },
    { id: 'RES-VIS-001', prefix: 'RES', number: 'RES-VIS-001', title: '强反光和划痕的外观差异', version: 'v1.0', date: '2026-10-21', status: 'active', statusLabel: '进行中', author: '林可', contentMarkdown: '## 观察\n反光成片发白，划痕是细长暗线。' },
    { id: 'ARC-VIS-001', prefix: 'ARC', number: 'ARC-VIS-001', title: '相机、标注、模型、工位屏的配合', version: 'v1.0', date: '2026-10-20', status: 'active', statusLabel: '进行中', author: '周宁', contentMarkdown: '## 配合\n采集落盘后才标注，模型不直接写工位屏。' },
    { id: 'RMP-VIS-001', prefix: 'RMP', number: 'RMP-VIS-001', title: '试运行按日推进', version: 'v1.0', date: '2026-10-19', status: 'active', statusLabel: '进行中', author: '林可', contentMarkdown: '## 路线\n一天一项，失败留在当天，不回改前一天。' },
    { id: 'CHK-VIS-001', prefix: 'CHK', number: 'CHK-VIS-001', title: '夜班 42 项检查', version: 'v1.0', date: '2026-10-25', status: 'active', statusLabel: '进行中', author: '周宁', contentMarkdown: '## 清单\n40 项通过，2 项反光失败。' },
    { id: 'EVD-VIS-001', prefix: 'EVD', number: 'EVD-VIS-001', title: '夜班日志与 26 张复盘索引', version: 'v1.0', date: '2026-10-25', status: 'active', statusLabel: '进行中', author: '周宁', contentMarkdown: '## 索引\n日志、截屏、模型权重分开存放。' },
    { id: 'COD-VIS-001', prefix: 'COD', number: 'COD-VIS-001', title: '采集脚本与工位页的目录', version: 'v1.0', date: '2026-10-24', status: 'active', statusLabel: '进行中', author: '苏晚', contentMarkdown: '## 目录\nstation 只放工位页，models 只放权重。' },
    { id: 'DEL-VIS-001', prefix: 'DEL', number: 'DEL-VIS-001', title: '10-24 工位页交付', version: 'v1.0', date: '2026-10-24', status: 'active', statusLabel: '进行中', author: '苏晚', contentMarkdown: '## 交付\n三栏页面已可点，训练曲线没有放进去。' },
    { id: 'ACC-VIS-001', prefix: 'ACC', number: 'ACC-VIS-001', title: '第一轮模型验收', version: 'v1.0', date: '2026-10-22', status: 'active', statusLabel: '已通过', author: '林可', contentMarkdown: '## 验收\n360 张已标注样本上的第一轮权重可以留用。' },
    { id: 'RWK-VIS-001', prefix: 'RWK', number: 'RWK-VIS-001', title: '反光类返工', version: 'v1.0', date: '2026-10-23', status: 'active', statusLabel: '进行中', author: '林可', contentMarkdown: '## 返工\n26 张改判，不并进划痕。' },
    { id: 'CHG-VIS-001', prefix: 'CHG', number: 'CHG-VIS-001', title: '工位屏不放训练曲线', version: 'v1.0', date: '2026-10-24', status: 'active', statusLabel: '进行中', author: '苏晚', contentMarkdown: '## 变更\n训练曲线留在成品页。' },
    { id: 'DEC-VIS-001', prefix: 'DEC', number: 'DEC-VIS-001', title: '先训 360 张', version: 'v1.0', date: '2026-10-21', status: 'active', statusLabel: '已定', author: '林可', contentMarkdown: '## 决定\n不等满 480 张。' },
    { id: 'INI-VIS-001', prefix: 'INI', number: 'INI-VIS-001', title: '试运行目录初始化', version: 'v1.0', date: '2026-10-19', status: 'active', statusLabel: '已完成', author: '周宁', contentMarkdown: '## 初始化\n样本、标注、模型、工位、日志五个目录已建。' }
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
    },
    { id: 'ART-VIS-005', title: '10-19 标定照片.jpg', type: 'image', typeName: '页面截图（示例）', nodeId: 'VIS-01', nodeTitle: '相机标定', stage: '试运行周', author: '林可', createdAt: '2026-10-19 17:40:00 (北京时间)', size: '1,204,441 字节', sha256: '5555555555555555555555555555555555555555555555555555555555555555', previewable: true, imageSrc: 'screenshots/01-questions-clean-1280.png', previewContent: '标定日工位照片。' },
    { id: 'ART-VIS-006', title: '10-20 采集清单.csv', type: 'markdown', typeName: '标注规范', nodeId: 'VIS-02', nodeTitle: '白班采集', stage: '试运行周', author: '周宁', createdAt: '2026-10-20 19:20:00 (北京时间)', size: '48,220 字节', sha256: '6666666666666666666666666666666666666666666666666666666666666666', previewable: true, previewContent: '# 采集\n480 张，按小时分目录。' },
    { id: 'ART-VIS-007', title: '10-23 误报对照表.md', type: 'markdown', typeName: '标注规范', nodeId: 'VIS-05', nodeTitle: '反光复盘', stage: '试运行周', author: '林可', createdAt: '2026-10-23 16:55:00 (北京时间)', size: '9,812 字节', sha256: '7777777777777777777777777777777777777777777777777777777777777777', previewable: true, previewContent: '# 对照\n26 张由划痕改判为反光。' },
    { id: 'ART-VIS-008', title: '10-25 失败两张.log', type: 'test-log', typeName: '文本测试记录', nodeId: 'VIS-07', nodeTitle: '夜班试运行', stage: '试运行周', author: '周宁', createdAt: '2026-10-25 14:48:00 (北京时间)', size: '3,104 字节', sha256: '8888888888888888888888888888888888888888888888888888888888888888', previewable: true, testSummary: { total: 2, passed: 0, failed: 2, duration: '6 分钟' }, previewContent: 'FAIL glare-17\nFAIL glare-18' }
  ],
  gitCommits: [
    { hash: 'c19a001', fullHash: 'c19a001aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', author: '林可', date: '2026-10-19 17:40:00', message: 'docs: 写下六类缺陷和相机标定步骤', branch: 'main', parents: [], parentRelation: 'illustrative' },
    { hash: 'c20b002', fullHash: 'c20b002bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', author: '周宁', date: '2026-10-20 19:12:00', message: 'feat: 接入白班采集，480 张面板落盘', branch: 'main', parents: ['c19a001'], parentRelation: 'illustrative' },
    { hash: 'c21c003', fullHash: 'c21c003ccccccccccccccccccccccccccccccccc', author: '林可', date: '2026-10-21 18:24:00', message: 'docs: 标注规范把反光和划痕分开写', branch: 'vision/train', parents: ['c20b002'], parentRelation: 'illustrative' },
    { hash: 'c22d004', fullHash: 'c22d004ddddddddddddddddddddddddddddddddd', author: '周宁', date: '2026-10-22 23:16:00', message: 'feat: 提交第一轮缺陷分类模型', branch: 'vision/train', parents: ['c21c003'], parentRelation: 'illustrative' },
    { hash: 'c23e005', fullHash: 'c23e005eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', author: '林可', date: '2026-10-23 16:48:00', message: 'fix: 26 张反光误报改判，不并进划痕类', branch: 'main', parents: ['c20b002'], parentRelation: 'illustrative' },
    { hash: 'c24f006', fullHash: 'c24f006fffffffffffffffffffffffffffffffff', author: '苏晚', date: '2026-10-24 21:08:00', message: 'feat: 工位屏幕分成今日图片、缺陷名、放行三栏', branch: 'main', parents: ['c23e005', 'c22d004'], parentRelation: 'illustrative' },
    { hash: 'c25g007', fullHash: 'c25g007ggggggggggggggggggggggggggggggggg', author: '周宁', date: '2026-10-25 14:46:00', message: 'test: 夜班两小时试运行，40 通过 2 失败，未登记相机的观察单独留下', branch: 'main', parents: ['c24f006'], parentRelation: 'illustrative' },
    { hash: 'c19a011', fullHash: 'c19a011aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', author: '周宁', date: '2026-10-19 11:05:00', message: 'chore: 建好样本、标注、模型、工位、日志五个目录', branch: 'main', parents: [], parentRelation: 'illustrative' },
    { hash: 'c20b012', fullHash: 'c20b012bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', author: '周宁', date: '2026-10-20 09:18:00', message: 'feat: 白班每小时落盘一次，避免一次写满', branch: 'main', parents: ['c19a001'], parentRelation: 'illustrative' },
    { hash: 'c21c013', fullHash: 'c21c013ccccccccccccccccccccccccccccccccc', author: '林可', date: '2026-10-21 12:06:00', message: 'docs: 先用 360 张开训，120 张留给复盘', branch: 'vision/train', parents: ['c21c003'], parentRelation: 'illustrative' },
    { hash: 'c22d014', fullHash: 'c22d014ddddddddddddddddddddddddddddddddd', author: '周宁', date: '2026-10-22 18:40:00', message: 'test: 第一轮权重在 360 张上的对照记录', branch: 'vision/train', parents: ['c22d004'], parentRelation: 'illustrative' },
    { hash: 'c23e015', fullHash: 'c23e015eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', author: '林可', date: '2026-10-23 11:22:00', message: 'docs: 反光样本目录单独列出，尚未挂到工序', branch: 'main', parents: ['c23e005'], parentRelation: 'illustrative' },
    { hash: 'c24f016', fullHash: 'c24f016fffffffffffffffffffffffffffffffff', author: '苏晚', date: '2026-10-24 15:33:00', message: 'fix: 工位屏拿掉训练曲线', branch: 'main', parents: ['c24f006'], parentRelation: 'illustrative' },
    { hash: 'c25g017', fullHash: 'c25g017ggggggggggggggggggggggggggggggggg', author: '周宁', date: '2026-10-25 15:02:00', message: 'test: 侧面相机 3 张图单独记账，不进放行', branch: 'main', parents: ['c25g007'], parentRelation: 'illustrative' }
  ],
  rawRecords: [
    { id: 'REC-VIS-19', tool: '标定记录', session: 'cam-01', occurredAt: '2026-10-19 17:32:00 (北京时间)', receivedAt: '2026-10-19 17:32:02.000', type: '标定', content: '完成工位相机标定，记下六类缺陷名称。', associatedNode: 'VIS-01', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-20', tool: '采集脚本', session: 'grab-20', occurredAt: '2026-10-20 19:05:00 (北京时间)', receivedAt: '2026-10-20 19:05:01.000', type: '采集', content: '白班连续采集 480 张金属面板。', associatedNode: 'VIS-02', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-21', tool: '标注表', session: 'label-21', occurredAt: '2026-10-21 18:18:00 (北京时间)', receivedAt: '2026-10-21 18:18:03.000', type: '标注', content: '划痕与反光分开成类，避免强反光算成划痕。', associatedNode: 'VIS-03', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-22', tool: '训练作业', session: 'train-22', occurredAt: '2026-10-22 23:02:00 (北京时间)', receivedAt: '2026-10-22 23:02:04.000', type: '训练', content: '第一轮模型训练结束，权重已落盘。', associatedNode: 'VIS-04', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-23', tool: '复盘表', session: 'review-23', occurredAt: '2026-10-23 16:40:00 (北京时间)', receivedAt: '2026-10-23 16:40:02.000', type: '复盘', content: '26 张强反光改判。样本目录 samples/defects/2026-10-23/scratch-on-metal-panel-batch-17/ 还没有挂到工序。', associatedNode: 'VIS-05', status: 'pending', statusText: '等你确认归属', suggestedNode: 'VIS-05' },
    { id: 'REC-VIS-24', tool: '工位页', session: 'ui-24', occurredAt: '2026-10-24 21:02:00 (北京时间)', receivedAt: '2026-10-24 21:02:01.000', type: '界面', content: '工位屏幕改成三栏：今日图片、缺陷名和置信度、放行或复检。', associatedNode: 'VIS-06', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-25A', tool: '试运行', session: 'night-25', occurredAt: '2026-10-25 14:36:00 (北京时间)', receivedAt: '2026-10-25 14:36:02.000', type: '试运行', content: '夜班两小时，42 项里 40 项通过，2 项仍把反光记成划痕。', associatedNode: 'VIS-07', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-25B', tool: '未登记相机', session: 'cam-unknown', occurredAt: '2026-10-25 14:50:00 (北京时间)', receivedAt: '2026-10-25 14:50:01.000', type: '观察', content: '一台没有开工登记的侧面相机送来 3 张图。', associatedNode: '待核对', status: 'pending', statusText: '等你确认归属', suggestedNode: 'VIS-07' },
    { id: 'REC-VIS-19B', tool: '标定记录', session: 'cam-01b', occurredAt: '2026-10-19 09:12:00 (北京时间)', receivedAt: '2026-10-19 09:12:01.000', type: '标定', content: '早班先对焦，六类名称还没写完。', associatedNode: 'VIS-01', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-19C', tool: '目录检查', session: 'init-19', occurredAt: '2026-10-19 11:08:00 (北京时间)', receivedAt: '2026-10-19 11:08:01.000', type: '初始化', content: '样本、标注、模型、工位、日志五个目录已建。', associatedNode: 'VIS-01', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-20B', tool: '采集脚本', session: 'grab-20a', occurredAt: '2026-10-20 09:20:00 (北京时间)', receivedAt: '2026-10-20 09:20:01.000', type: '采集', content: '上午 120 张，按小时落盘。', associatedNode: 'VIS-02', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-20C', tool: '采集脚本', session: 'grab-20c', occurredAt: '2026-10-20 15:40:00 (北京时间)', receivedAt: '2026-10-20 15:40:02.000', type: '采集', content: '下午累计 360 张，还有一小时。', associatedNode: 'VIS-02', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-21B', tool: '标注表', session: 'label-21b', occurredAt: '2026-10-21 11:16:00 (北京时间)', receivedAt: '2026-10-21 11:16:01.000', type: '标注', content: '已标 200 张，反光和划痕仍有 14 张拿不准。', associatedNode: 'VIS-03', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-21C', tool: '决定', session: 'dec-21', occurredAt: '2026-10-21 16:02:00 (北京时间)', receivedAt: '2026-10-21 16:02:01.000', type: '决定', content: '决定先用 360 张开训，不等满 480 张。', associatedNode: 'VIS-03', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-22B', tool: '训练作业', session: 'train-22b', occurredAt: '2026-10-22 18:36:00 (北京时间)', receivedAt: '2026-10-22 18:36:04.000', type: '训练', content: '第一轮对照记录已写下，权重尚未复制到工位。', associatedNode: 'VIS-04', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-22C', tool: '验收', session: 'acc-22', occurredAt: '2026-10-22 23:20:00 (北京时间)', receivedAt: '2026-10-22 23:20:01.000', type: '验收', content: '第一轮权重验收通过，可以留用。', associatedNode: 'VIS-04', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-23B', tool: '复盘表', session: 'review-23b', occurredAt: '2026-10-23 10:14:00 (北京时间)', receivedAt: '2026-10-23 10:14:01.000', type: '复盘', content: '上午先挑出 26 张候选，还没改判。', associatedNode: 'VIS-05', status: 'pending', statusText: '等你确认归属', suggestedNode: 'VIS-05' },
    { id: 'REC-VIS-23C', tool: '目录检查', session: 'scan-23', occurredAt: '2026-10-23 16:48:00 (北京时间)', receivedAt: '2026-10-23 16:48:02.000', type: '目录', content: 'scratch-on-metal-panel-batch-17 仍未挂到工序。', associatedNode: '待核对', status: 'pending', statusText: '等你确认归属', suggestedNode: 'VIS-05' },
    { id: 'REC-VIS-24B', tool: '工位页', session: 'ui-24b', occurredAt: '2026-10-24 15:28:00 (北京时间)', receivedAt: '2026-10-24 15:28:01.000', type: '界面', content: '训练曲线从工位屏拿掉，改到成品页。', associatedNode: 'VIS-06', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-24C', tool: '工位页', session: 'ui-24c', occurredAt: '2026-10-24 19:46:00 (北京时间)', receivedAt: '2026-10-24 19:46:01.000', type: '界面', content: '三栏在 1280 宽下各占一行，没有挤出卡片。', associatedNode: 'VIS-06', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-25C', tool: '试运行', session: 'night-25b', occurredAt: '2026-10-25 13:05:00 (北京时间)', receivedAt: '2026-10-25 13:05:01.000', type: '试运行', content: '夜班开跑 20 分钟，尚未出现失败。', associatedNode: 'VIS-07', status: 'confirmed', statusText: '已确认归属' },
    { id: 'REC-VIS-25D', tool: '试运行', session: 'night-25c', occurredAt: '2026-10-25 14:58:00 (北京时间)', receivedAt: '2026-10-25 14:58:02.000', type: '试运行', content: '失败的两张留在待看，不自动放行。', associatedNode: 'VIS-07', status: 'confirmed', statusText: '已确认归属' }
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
  { id: 'Q-VIS-24', kind: '业务问题', status: 'answered', statusLabel: '✓ 已答复', role: 'frontend', roleName: '工位界面 · 苏晚', nodeId: 'VIS-06', title: '工位屏幕要不要同时放训练损失曲线？', what: '工位操作员只需要今日缺陷和放行。', whyUser: '损失曲线会把屏幕挤乱。', impact: '训练日志留在成品与证据，不进工位屏。', suggestion: '屏幕只留三栏。' },
  { id: 'Q-VIS-19', kind: '业务问题', status: 'answered', statusLabel: '✓ 已答复', role: 'planner', roleName: '视觉计划 · 林可', nodeId: 'VIS-01', title: '六类名称要不要把反光先留空？', what: '标定日还没看过强反光样本。', whyUser: '先留空会让标注表对不齐。', impact: '六类都先占位，反光的边界 10-23 再改。', suggestion: '六类都写上。' },
  { id: 'Q-VIS-20', kind: '业务问题', status: 'answered', statusLabel: '✓ 已答复', role: 'backend', roleName: '采集 · 周宁', nodeId: 'VIS-02', title: '白班 480 张要不要按小时分目录？', what: '一次写满不方便核对缺了哪一小时。', whyUser: '分目录后路径会变长。', impact: '按小时落盘，总张数仍是 480。', suggestion: '按小时分目录。' },
  { id: 'Q-VIS-25', kind: '业务问题', status: 'pending_answer', statusLabel: '▶ 待我答复', role: 'backend', roleName: '试运行 · 周宁', nodeId: 'VIS-07', title: '侧面相机的 3 张图要不要算进今晚放行？', what: '这台相机没有开工登记。', whyUser: '算进放行会把未登记来源写成已确认。', impact: '只影响这 3 张，不影响已通过的 40 项。', suggestion: '先待核对，不放行。' },
  { id: 'NTF-VIS-23', kind: '阶段提醒', status: 'unread', statusLabel: '● 未读提醒', role: 'planner', roleName: '复核 · 林可', nodeId: 'VIS-05', title: '10-23 还有一个样本目录没挂到工序', what: 'scratch-on-metal-panel-batch-17 仍待核对。', whyUser: '不挂上的话复盘张数对不上。', impact: '不改已经改判的 26 张。', suggestion: '核对后再挂。' }
];

/** 生成今日 (2026-10-25) 的高密度样本数据，使记录数超过 20 条以触发分页。 */
function populateVisionTodayData() {
  for (let i = 1; i <= 21; i += 1) {
    const pad = String(i).padStart(2, '0');
    PROJ_VISION.rawRecords.push({
      id: `REC-VIS-25T-${pad}`, tool: i % 2 === 0 ? '巡检探针' : '工位监测',
      session: `session-25-${pad}`, occurredAt: `2026-10-25 15:${String((10 + i) % 60).padStart(2, '0')}:00 (北京时间)`,
      receivedAt: `2026-10-25 15:${String((10 + i) % 60).padStart(2, '0')}:02.000`,
      type: i % 3 === 0 ? '探针' : (i % 3 === 1 ? '指标' : '运行'),
      content: `工位批次 ${pad} 金属面板实时巡检指标采集与状态同步。`,
      associatedNode: 'VIS-07', status: 'confirmed', statusText: '已确认归属'
    });
  }
  PROJ_VISION.gitCommits.push(
    { hash: 'c25g018', fullHash: 'c25g018fffffffffffffffffffffffffffffffff', author: '周宁', date: '2026-10-25 15:20:00', message: 'test: 今日第 48 批次金属面板巡检完成', branch: 'main', parents: ['c25g017'], parentRelation: 'illustrative' },
    { hash: 'c25g019', fullHash: 'c25g019ggggggggggggggggggggggggggggggggg', author: '林可', date: '2026-10-25 15:35:00', message: 'docs: 汇总今日白班试运行初步指标', branch: 'main', parents: ['c25g018'], parentRelation: 'illustrative' }
  );
  PROJ_VISION.artifacts.push(
    { id: 'ART-VIS-009', title: '10-25-afternoon-summary.md', type: 'markdown', typeName: '总结简报', nodeId: 'VIS-07', nodeTitle: '夜班试运行', stage: '试运行周', author: '林可', createdAt: '2026-10-25 15:30:00 (北京时间)', size: '4,120 字节', sha256: '9999999999999999999999999999999999999999999999999999999999999999', previewable: true, previewContent: '# 下午汇总\n指标稳定，无新严重缺陷。' },
    { id: 'ART-VIS-010', title: '10-25-station-telemetry.log', type: 'test-log', typeName: '文本测试记录', nodeId: 'VIS-07', nodeTitle: '夜班试运行', stage: '试运行周', author: '周宁', createdAt: '2026-10-25 15:40:00 (北京时间)', size: '12,480 字节', sha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', previewable: true, testSummary: { total: 10, passed: 10, failed: 0, duration: '12 分钟' }, previewContent: 'INFO telemetry normal' }
  );
  PROJ_VISION.plans.push(
    { id: 'DEL-VIS-002', prefix: 'DEL', number: 'DEL-VIS-002', title: '10-25 阶段总结交付报告', version: 'v1.0', date: '2026-10-25', status: 'active', statusLabel: '进行中', author: '林可', contentMarkdown: '## 阶段交付\n今日巡检数据已汇总结清。' },
    { id: 'ACC-VIS-002', prefix: 'ACC', number: 'ACC-VIS-002', title: '10-25 阶段性抽检验收报告', version: 'v1.0', date: '2026-10-25', status: 'active', statusLabel: '已通过', author: '林可', contentMarkdown: '## 验收报告\n下午批次随机抽样合格率 99.4%。' }
  );
}

/** 生成 2026 年 3 月的特定样本（包含 1 条待核对记录与 1 条待答复业务问题）。 */
function populateVisionMarchData() {
  PROJ_VISION.rawRecords.push({
    id: 'REC-VIS-M03-01', tool: '巡检记录', session: 'cam-m03',
    occurredAt: '2026-03-15 10:30:00 (北京时间)', receivedAt: '2026-03-15 10:30:02.000',
    type: '巡检', content: '金属面板反光阈值异常偏移，尚未关联历史工序。',
    associatedNode: '待核对', status: 'pending', statusText: '等你确认归属', suggestedNode: 'VIS-03'
  });
  VISION_QUESTIONS.unshift({
    id: 'Q-VIS-M03-01', kind: '业务问题', status: 'pending_answer', statusLabel: '▶ 待我答复',
    role: 'planner', roleName: '视觉计划 · 林可', nodeId: 'VIS-03',
    title: '3月金属面板反光阈值是否按新环境重调？',
    what: '2026年3月春季光照变化，强反光比率上升。', whyUser: '环境光变化可能影响误报率。',
    impact: '调整阈值参数，不影响工位屏幕。', suggestion: '更新春季光照标定文件。', date: '2026-03-15'
  });
  PROJ_VISION.gitCommits.push({
    hash: 'cm03001', fullHash: 'cm03001aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', author: '林可',
    date: '2026-03-15 11:20:00', message: 'chore: 登记 3 月春季光照变化反光观察日志', branch: 'main', parents: ['c19a001'], parentRelation: 'illustrative'
  });
  PROJ_VISION.artifacts.push({
    id: 'ART-VIS-M03', title: '2026-03-15-spring-glare-study.md', type: 'markdown', typeName: '标注规范',
    nodeId: 'VIS-03', nodeTitle: '六类标注规范', stage: '试运行周', author: '林可',
    createdAt: '2026-03-15 10:45:00 (北京时间)', size: '5,120 字节',
    sha256: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    previewable: true, previewContent: '# 3月春季光照研究\n强反光样本分析报告。'
  });
  PROJ_VISION.plans.push({
    id: 'STA-VIS-M03', prefix: 'STA', number: 'STA-VIS-M03', title: '2026-03-15 春季巡检状态备忘',
    version: 'v0.9', date: '2026-03-15', status: 'active', statusLabel: '已归档', author: '林可',
    contentMarkdown: '## 3月状态\n反光阈值需在后续试运行周期做进一步适配。'
  });
}

/** 生成 2025-10-26 至 2026-10-24 过去一年中各月份的代表性样本，形成日历四档深浅。 */
function populateVisionYearlyData() {
  const months = [
    { ym: '2025-11', d1: '05', d2: '15', d3: '25' }, { ym: '2025-12', d1: '10', d2: '20', d3: '28' },
    { ym: '2026-01', d1: '08', d2: '18', d3: '26' }, { ym: '2026-02', d1: '12', d2: '22', d3: '27' },
    { ym: '2026-04', d1: '06', d2: '16', d3: '24' }, { ym: '2026-05', d1: '10', d2: '20', d3: '28' },
    { ym: '2026-06', d1: '05', d2: '15', d3: '25' }, { ym: '2026-07', d1: '08', d2: '18', d3: '29' },
    { ym: '2026-08', d1: '12', d2: '22', d3: '27' }, { ym: '2026-09', d1: '07', d2: '17', d3: '25' },
    { ym: '2026-10', d1: '02', d2: '08', d3: '14' }
  ];
  for (let idx = 0; idx < months.length; idx += 1) {
    const m = months[idx];
    const date1 = `${m.ym}-${m.d1}`;
    const date2 = `${m.ym}-${m.d2}`;
    const date3 = `${m.ym}-${m.d3}`;

    PROJ_VISION.gitCommits.push(
      { hash: `c${idx}a01`, fullHash: `c${idx}a01aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa`, author: '周宁', date: `${date1} 10:15:00`, message: `feat: ${m.ym} 产线相机周期性保养巡检`, branch: 'main', parents: ['c19a001'], parentRelation: 'illustrative' },
      { hash: `c${idx}b02`, fullHash: `c${idx}b02bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb`, author: '林可', date: `${date2} 16:30:00`, message: `docs: ${m.ym} 缺陷样本集月度抽样指标更新`, branch: 'main', parents: [`c${idx}a01`], parentRelation: 'illustrative' }
    );
    PROJ_VISION.rawRecords.push(
      { id: `REC-HIST-${idx}A`, tool: '例行巡检', session: `sess-${m.ym}-1`, occurredAt: `${date1} 09:30:00 (北京时间)`, receivedAt: `${date1} 09:30:02.000`, type: '巡检', content: `${m.ym} 第一阶段产线相机位置与焦距例行校准。`, associatedNode: 'VIS-01', status: 'confirmed', statusText: '已确认归属' },
      { id: `REC-HIST-${idx}B`, tool: '样本统计', session: `sess-${m.ym}-2`, occurredAt: `${date2} 14:20:00 (北京时间)`, receivedAt: `${date2} 14:20:01.000`, type: '统计', content: `${m.ym} 中期抽样分析报告生成。`, associatedNode: 'VIS-02', status: 'confirmed', statusText: '已确认归属' }
    );
    PROJ_VISION.artifacts.push(
      { id: `ART-HIST-${idx}A`, title: `${date1}-monthly-calibration.md`, type: 'markdown', typeName: '标定记录', nodeId: 'VIS-01', nodeTitle: '相机标定', stage: '试运行周', author: '林可', createdAt: `${date1} 10:00:00 (北京时间)`, size: '3,840 字节', sha256: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc', previewable: true, previewContent: `# ${m.ym} 标定记录\n焦距对齐完毕。` },
      { id: `ART-HIST-${idx}B`, title: `${date2}-batch-check.log`, type: 'test-log', typeName: '文本测试记录', nodeId: 'VIS-02', nodeTitle: '白班采集', stage: '试运行周', author: '周宁', createdAt: `${date2} 15:00:00 (北京时间)`, size: '8,192 字节', sha256: 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd', previewable: true, testSummary: { total: 20, passed: 20, failed: 0, duration: '5 分钟' }, previewContent: 'INFO batch checked' }
    );
    PROJ_VISION.plans.push(
      { id: `STA-HIST-${idx}`, prefix: 'STA', number: `STA-HIST-${idx}`, title: `${m.ym} 月度巡检进展汇报`, version: 'v1.0', date: date1, status: 'approved', statusLabel: '已归档', author: '林可', contentMarkdown: `## ${m.ym} 汇报\n产线状态良好。` },
      { id: `RES-HIST-${idx}`, prefix: 'RES', number: `RES-HIST-${idx}`, title: `${m.ym} 表面反光特性月度调研`, version: 'v1.0', date: date2, status: 'approved', statusLabel: '已归档', author: '林可', contentMarkdown: `## 调研\n记录环境光强对各类缺陷成象对比。` },
      { id: `COD-HIST-${idx}A`, prefix: 'COD', number: `COD-HIST-${idx}A`, title: `${m.ym} 算法模块架构调整`, version: 'v1.0', date: date2, status: 'approved', statusLabel: '已归档', author: '周宁', contentMarkdown: `## 模块架构\n优化特征提取管线。` },
      { id: `CHK-HIST-${idx}`, prefix: 'CHK', number: `CHK-HIST-${idx}`, title: `${m.ym} 阶段巡检清单`, version: 'v1.0', date: date3, status: 'approved', statusLabel: '已归档', author: '周宁', contentMarkdown: `## 清单\n30 项检查全量完成。` },
      { id: `EVD-HIST-${idx}`, prefix: 'EVD', number: `EVD-HIST-${idx}`, title: `${m.ym} 证据汇总索引`, version: 'v1.0', date: date3, status: 'approved', statusLabel: '已归档', author: '周宁', contentMarkdown: `## 证据索引\n包含当月样本与日志。` },
      { id: `DEL-HIST-${idx}`, prefix: 'DEL', number: `DEL-HIST-${idx}`, title: `${m.ym} 月度成果交付`, version: 'v1.0', date: date3, status: 'approved', statusLabel: '已归档', author: '苏晚', contentMarkdown: `## 月度成果\n工位展示界面更新。` }
    );
  }
}

/** 初始化一年期假数据样本集合。 */
function initOneYearVisionSamples() {
  populateVisionTodayData();
  populateVisionMarchData();
  populateVisionYearlyData();
}

initOneYearVisionSamples();
