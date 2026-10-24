/**
 * 变长列表分段与折叠数据扩展模块 (scripts/collapse/collapse-data.js)
 * 承载 mock 数据内存扩展与分页状态管理。
 */

const PAGE_CHUNK_SIZE = 20;

/** 生成 C01 周期测试节点集合。 */
function generateC01Nodes() {
  const nodes = [];
  for (let idx = 0; idx < 25; idx += 1) {
    const num = String(idx + 1).padStart(2, '0');
    const role = idx % 3 === 0 ? 'planner' : (idx % 2 === 0 ? 'backend' : 'frontend');
    const roleName = role === 'planner' ? '计划方' : (role === 'backend' ? '后端施工' : '前端施工');
    const assignee = role === 'planner' ? 'Codex 计划智能体' : (role === 'backend' ? 'dsh' : '反重力');
    nodes.push({
      id: `C01-NODE-${num}`, title: `C01 基础采集与联调工序 #${num}`, period: '2026-10-15',
      stageId: 'stage-c01-s1', stageName: '阶段 C01-S01: 采集插件与本地服务闭环',
      role, roleName, roleColor: role, assignee, model: '历史模型归档', appointmentId: 'ROL-C01-HIST',
      timeline: { planStart: '2026-10-11', planEnd: '2026-10-19', actualStart: '2026-10-11', actualEnd: '2026-10-19', progressPercent: 100 },
      status: 'completed', timeBucket: 'past', isCurrent: false, isEarlierCycle: true,
      summary: { received: 'C01 阶段交接单', delivered: `C01 工序 #${num} 验收归档记录`, evidenceHash: 'c01hist...' },
      inputs: [], outputs: [], relatedRecords: [], relatedPlanId: 'PLN-20261012-001'
    });
  }
  return nodes;
}

/** 生成 C00 周期测试节点集合。 */
function generateC00Nodes() {
  return [{
    id: 'C00-NODE-01', title: 'C00 立项预研与目录约定初稿', period: '2026-10-05',
    stageId: 'stage-c00-s1', stageName: '阶段 C00-S01: 预研探索',
    role: 'planner', roleName: '计划方', roleColor: 'planner', assignee: 'Codex 计划智能体', model: 'Codex-2026', appointmentId: 'ROL-PLN-001',
    timeline: { planStart: '2026-10-01', planEnd: '2026-10-08', actualStart: '2026-10-01', actualEnd: '2026-10-08', progressPercent: 100 },
    status: 'completed', timeBucket: 'past', isCurrent: false, isEarlierCycle: true,
    summary: { received: '项目初始构想', delivered: 'BRD v0.1 初稿', evidenceHash: 'c00hist...' },
    inputs: [], outputs: [], relatedRecords: [], relatedPlanId: 'PLN-20261005-001'
  }];
}

/** 生成额外当前周期原始记录。 */
function generateExtraCurrentRecords() {
  const records = [];
  for (let idx = 0; idx < 19; idx += 1) {
    const num = String(idx + 6).padStart(2, '0');
    const min = String(30 + (idx % 25)).padStart(2, '0');
    records.push({
      id: `REC-20261021-${num}`, tool: idx % 2 === 0 ? 'dsh 监控插件 v0.2.7' : '文件系统监听器', session: `ses_20261021_c02_${num}`,
      occurredAt: `2026-10-21 20:${min}:10 (北京时间)`, receivedAt: `2026-10-21 20:${min}:11.000`, type: '文件产出事件',
      content: `记录 C02 页面草案与静态自检条目 #${num}`, displaySummary: `C02 页面草案过程记录 #${num}`,
      associatedNode: idx % 3 === 0 ? 'C02-PLN-001' : 'C02-UI-001', status: 'confirmed', statusText: '已确认归属', isEarlierCycle: false
    });
  }
  return records;
}

/** 生成更早历史周期原始记录。 */
function generateExtraEarlierRecords() {
  const records = [];
  for (let idx = 0; idx < 5; idx += 1) {
    const num = String(idx + 1).padStart(2, '0');
    records.push({
      id: `REC-20261018-H${num}`, tool: 'dsh 监控插件 v0.2.6', session: `ses_20261018_c01_${num}`,
      occurredAt: `2026-10-18 15:1${idx}:00 (北京时间)`, receivedAt: `2026-10-18 15:1${idx}:01.000`, type: '历史采集事件',
      content: `第一周期 C01 历史验证记录 #${num}`, displaySummary: `第一周期 C01 历史验证记录 #${num}`,
      associatedNode: 'C01-NODE-01', status: 'confirmed', statusText: '历史已归档', isEarlierCycle: true
    });
  }
  return records;
}

/** 初始化示例项目历史周期与阶段定义。 */
function enrichAlphaCyclesAndStages(alpha, c01Nodes, c00Nodes) {
  const c01Ids = [];
  for (const n of c01Nodes) c01Ids.push(n.id);
  const c00Ids = [];
  for (const n of c00Nodes) c00Ids.push(n.id);

  alpha.cycles = [
    { id: 'cycle-c02', name: '2026年度 / 第二周期 (C02: 架构与草案)', period: '2026-10-21 ~ 2026-10-24', status: 'in_progress', statusLabel: '当前周期', stageIds: ['stage-s00', 'stage-s01', 'stage-s02'] },
    { id: 'cycle-c01', name: '2026年度 / 第一周期 (C01: 基础采集与监控闭环)', period: '2026-10-10 ~ 2026-10-20', status: 'completed', statusLabel: '已结束', stageIds: ['stage-c01-s1'] },
    { id: 'cycle-c00', name: '2026年度 / 预研周期 (C00: 原型探索)', period: '2026-10-01 ~ 2026-10-09', status: 'completed', statusLabel: '已结束', stageIds: ['stage-c00-s1'] }
  ];
  alpha.stages = [
    { id: 'stage-s00', name: '阶段 S00: 需求主体与页面信息架构定稿', cycle: 'C02', cycleId: 'cycle-c02', period: '2026-10-21', status: 'completed', statusLabel: '已结束', nodeIds: ['C02-PLN-001'] },
    { id: 'stage-s01', name: '阶段 S01: 页面草案制作与真实联动复跑', cycle: 'C02', cycleId: 'cycle-c02', period: '2026-10-21 ~ 2026-10-24', status: 'in_progress', statusLabel: '进行中', nodeIds: ['C02-UI-001', 'C01-BE-LINK-002'] },
    { id: 'stage-s02', name: '阶段 S02: 只读复核与用户逐页确认', cycle: 'C02', cycleId: 'cycle-c02', period: '2026-10-24 ~', status: 'pending', statusLabel: '未开始', nodeIds: ['C02-PLN-002', 'C02-BE-001'] },
    { id: 'stage-c01-s1', name: '阶段 C01-S01: 采集插件与本地服务闭环', cycle: 'C01', cycleId: 'cycle-c01', period: '2026-10-10 ~ 2026-10-20', status: 'completed', statusLabel: '已结束', nodeIds: c01Ids },
    { id: 'stage-c00-s1', name: '阶段 C00-S01: 预研探索', cycle: 'C00', cycleId: 'cycle-c00', period: '2026-10-01 ~ 2026-10-09', status: 'completed', statusLabel: '已结束', nodeIds: c00Ids }
  ];
}

/** 扩展计划书与成品等相关演示数据。 */
function enrichPlansAndArtifacts(alpha) {
  for (const p of alpha.plans) {
    p.isEarlierVersion = p.id !== 'PLN-20261021-001';
  }
  alpha.plans.push({
    id: 'PLN-20261005-001', number: 'PLN-C00-001', title: '预研周期 (C00) 初始立项与目录约定草案',
    version: 'v1.0 归档', date: '2026-10-05', status: 'approved', statusLabel: '已归档',
    coveredStages: 'C00-S01', nodeCount: 1, author: 'Codex 计划智能体', isEarlierVersion: true,
    contentMarkdown: '## 预研周期计划归档\n已完成初始目录约定与角色边界定义。'
  });
  for (const a of alpha.artifacts) {
    a.isEarlierCycle = a.stage !== 'C02';
  }
}

/** 初始化示例项目历史周期与同组超过20项数据。 */
function enrichMockDataForCollapse() {
  if (typeof MOCK_PROJECTS === 'undefined' || !MOCK_PROJECTS['proj-alpha']) return;
  const alpha = MOCK_PROJECTS['proj-alpha'];
  if (alpha._collapseEnriched) return;
  alpha._collapseEnriched = true;

  const c01Nodes = generateC01Nodes();
  const c00Nodes = generateC00Nodes();
  enrichAlphaCyclesAndStages(alpha, c01Nodes, c00Nodes);
  alpha.nodes = [...alpha.nodes, ...c01Nodes, ...c00Nodes];

  for (const r of alpha.rawRecords) {
    r.isEarlierCycle = r.id === 'REC-20261019-OLD32';
  }
  const curRecs = [];
  const earRecs = [];
  for (const r of alpha.rawRecords) {
    if (r.isEarlierCycle) earRecs.push(r);
    else curRecs.push(r);
  }
  alpha.rawRecords = [...curRecs, ...generateExtraCurrentRecords(), ...earRecs, ...generateExtraEarlierRecords()];
  enrichPlansAndArtifacts(alpha);
}

/** 计算工序阶段默认展开状态字典。 */
function buildExpandedStagesMap(stages, curStageIds) {
  const expStages = {};
  const currentStageList = [];
  for (const s of stages) {
    if (curStageIds.includes(s.id)) currentStageList.push(s);
  }
  let hasInProgress = false;
  for (const s of currentStageList) {
    if (s.status === 'in_progress') { hasInProgress = true; break; }
  }
  for (const s of stages) {
    if (!curStageIds.includes(s.id)) expStages[s.id] = false;
    else if (hasInProgress) expStages[s.id] = s.status === 'in_progress';
    else expStages[s.id] = s.id === currentStageList[0]?.id;
  }
  return expStages;
}

/** 按当前项目重置展开与分段状态。 */
function resetProjectCollapseState(projectId) {
  const proj = (typeof MOCK_PROJECTS !== 'undefined' && MOCK_PROJECTS[projectId]) || getProject();
  AppState.collapseState = {
    earlierCycles: false, rawEarlier: false, questionsAnswered: false,
    plansEarlier: false, artifactsEarlier: false, teamHistory: false, chunks: {}
  };
  if (!proj) return;
  const cycles = proj.cycles || [];
  const stages = proj.stages || [];
  const currentCycle = cycles[0];
  const expCycles = {};
  for (let idx = 0; idx < cycles.length; idx += 1) {
    expCycles[cycles[idx].id] = idx === 0;
  }
  let curStageIds = currentCycle?.stageIds;
  if (!curStageIds) {
    curStageIds = [];
    for (const s of stages) curStageIds.push(s.id);
  }
  const expStages = buildExpandedStagesMap(stages, curStageIds);
  if (AppState.nodeTreeFilter) {
    AppState.nodeTreeFilter.expandedCycles = expCycles;
    AppState.nodeTreeFilter.expandedStages = expStages;
  }
}

/** 读取当前分组分段显示条数上限。 */
function getChunkLimit(chunkKey) {
  const count = AppState.collapseState?.chunks?.[chunkKey] || 1;
  return PAGE_CHUNK_SIZE * count;
}

/** 点击还有 N 项加载更多条目。 */
function loadMoreListChunk(chunkKey) {
  if (!AppState.collapseState) resetProjectCollapseState(AppState.currentProjectId);
  const cur = AppState.collapseState.chunks[chunkKey] || 1;
  AppState.collapseState.chunks[chunkKey] = cur + 1;
  if (AppState.currentPage === 'nodetree') updateNodeTreeBody();
  else if (AppState.currentPage === 'raw-records') updateRawRecordsTable();
  else renderCurrentView();
}

/** 切换分组折叠/展开状态。 */
function toggleCollapseGroup(groupKey) {
  if (!AppState.collapseState) resetProjectCollapseState(AppState.currentProjectId);
  AppState.collapseState[groupKey] = !AppState.collapseState[groupKey];
  if (AppState.currentPage === 'nodetree') updateNodeTreeBody();
  else if (AppState.currentPage === 'raw-records') updateRawRecordsTable();
  else renderCurrentView();
}

if (typeof window !== 'undefined') {
  window.resetProjectCollapseState = resetProjectCollapseState;
  window.getChunkLimit = getChunkLimit;
  window.loadMoreListChunk = loadMoreListChunk;
  window.toggleCollapseGroup = toggleCollapseGroup;
  enrichMockDataForCollapse();
  resetProjectCollapseState(AppState.currentProjectId || 'proj-alpha');
}
