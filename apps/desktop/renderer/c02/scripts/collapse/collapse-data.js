/**
 * 变长列表分段与折叠数据模块 (scripts/collapse/collapse-data.js)
 * 只管理真实项目数据的分段条数与折叠状态，不生成任何示例记录。
 */

const PAGE_CHUNK_SIZE = 20;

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
  const proj = getProject();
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
  resetProjectCollapseState(AppState.currentProjectId || null);
}
