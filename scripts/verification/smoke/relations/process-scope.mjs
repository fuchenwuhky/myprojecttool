/**
 * 工序图默认「今天」与单日口径核对：今天没有工序时照实写空日、给最近有数据的一天的入口，
 * 不自动跳、不改日期、不借别天的节点；选到那一天后列、轨道与画布按那一天重算。
 */

import { noonIso, shiftDay, stageBridge, layoutModel, compareRows, pageGraphNumbers }
  from './stage-model.mjs';

/** 单日用例：昨天两个节点（序号 1、4，两个角色），八天前两个节点（序号 2、9 同一角色）。 */
function scopeTree(today) {
  const near = shiftDay(today, -1);
  const far = shiftDay(today, -8);
  return {
    near,
    tree: {
      nodes: [
        { id: 'e1', name: '任务 E · 需求核对', ownerRoleId: 'role-pm', status: 'in_progress', updatedAt: noonIso(near) },
        { id: 'e4', name: '任务 E · 回顾', ownerRoleId: 'role-qa', status: 'pending', updatedAt: noonIso(near) },
        { id: 'f2', name: '任务 F · 接口设计', ownerRoleId: 'role-be', status: 'pending', updatedAt: noonIso(far) },
        { id: 'f9', name: '任务 F · 交付', ownerRoleId: 'role-be', status: 'pending', updatedAt: noonIso(far) }
      ],
      stages: [
        { nodeId: 'e1', taskId: 'task-E', taskName: '任务 E', revisionId: 'rev-E1', revisionNumber: 1, ordinal: 1, name: '阶段 1 · 需求核对' },
        { nodeId: 'e4', taskId: 'task-E', taskName: '任务 E', revisionId: 'rev-E1', revisionNumber: 1, ordinal: 4, name: '阶段 4 · 回顾' },
        { nodeId: 'f2', taskId: 'task-F', taskName: '任务 F', revisionId: 'rev-F1', revisionNumber: 1, ordinal: 2, name: '阶段 2 · 接口设计' },
        { nodeId: 'f9', taskId: 'task-F', taskName: '任务 F', revisionId: 'rev-F1', revisionNumber: 1, ordinal: 9, name: '阶段 9 · 交付' }
      ],
      dependencies: [{ taskId: 'task-E', dependsOnTaskId: 'task-F' }]
    }
  };
}

/** 只取本用例要逐值核对的数：节点数、列、轨道、画布与依赖连线。 */
function scopeNumbers(model) {
  if (model.error) return { error: model.error };
  return {
    nodeCount: model.nodes.length,
    ordinals: model.columns.map(/** 取列序号。 */ (column) => column.ordinal),
    columnX: model.columns.map(/** 取列横坐标。 */ (column) => column.x),
    trackNames: model.tracks.map(/** 取角色名。 */ (track) => track.roleName),
    canvas: [model.canvas.width, model.canvas.height],
    depLines: model.dependencyLines.length, depTotal: model.depTotal, depUnconnected: model.depUnconnected,
    time: model.time, day: model.day, nearestDay: model.nearestDay
  };
}

/** 核对空日：今天没有工序照实写、最近一天入口指向昨天、没有自动跳也没有借别天的节点。 */
function emptyDayFailures(page, model, near) {
  const failures = [];
  if (!page.includes('今天没有工序')) failures.push('scope:emptyTitle');
  if (!page.includes(`jumpNodeTreeDay('${near}')`)) failures.push('scope:jumpEntry');
  if (!page.includes(`看最近有数据的一天（${near}）`)) failures.push('scope:jumpLabel');
  if (page.includes('任务 E')) failures.push('scope:borrowedData');
  if (model.day !== null) failures.push('scope:autoJump');
  if (model.nearestDay !== near) failures.push('scope:nearestDay');
  if (!Array.isArray(model.nodes) || model.nodes.length !== 0) failures.push('scope:todayNodes');
  return failures;
}

/** 核对全量：四列按库内序号铺开、三条轨道、画布按全量算、依赖两端都在范围内故画出。 */
function allScopeFailures(all) {
  const failures = [];
  if (JSON.stringify(all.ordinals) !== JSON.stringify([1, 2, 4, 9])) failures.push('scope:allOrdinals');
  if (JSON.stringify(all.columnX) !== JSON.stringify([280, 540, 1060, 2360])) failures.push('scope:allColumnX');
  if (JSON.stringify(all.trackNames) !== JSON.stringify(['后端', '计划方', '验收'])) failures.push('scope:allTracks');
  if (JSON.stringify(all.canvas) !== JSON.stringify([2500, 740])) failures.push('scope:allCanvas');
  if (all.depLines !== 1 || all.depTotal !== 1 || all.depUnconnected !== 0) failures.push('scope:allDependency');
  return failures;
}

/** 单日口径的期望值：只昨天两个节点、序号 1 与 4 各自成列、两条轨道、画布按这一天算。 */
const DAY_EXPECT = {
  ordinals: [1, 4], columnX: [280, 1060], trackNames: ['计划方', '验收'], canvas: [1200, 520], depLines: 0
};

/** 核对单日：只画昨天两个节点、两条轨道、序号 4 仍在第 4 列、画布按这一天重算、依赖因端点越界只计未连线。 */
function dayScopeFailures(day, page) {
  return compareRows([
    { name: 'scope:dayFilter', value: day.time, expect: 'day' },
    { name: 'scope:dayNodes', value: day.nodeCount, expect: 2 },
    { name: 'scope:dayOrdinals', value: day.ordinals, expect: DAY_EXPECT.ordinals },
    { name: 'scope:dayColumnX', value: day.columnX, expect: DAY_EXPECT.columnX },
    { name: 'scope:dayTracks', value: day.trackNames, expect: DAY_EXPECT.trackNames },
    { name: 'scope:dayCanvas', value: day.canvas, expect: DAY_EXPECT.canvas },
    { name: 'scope:dayDependency', value: [day.depLines, day.depTotal, day.depUnconnected],
      expect: [DAY_EXPECT.depLines, 1, 1] },
    { name: 'scope:dayPageStages', value: pageGraphNumbers(page).stageLabels.length, expect: 2 }
  ]);
}

/** 跑空日 → 点入口 → 单日三档，并另取全量一档作画布重算对照。 */
async function scopeEvidence(tools) {
  const { near, tree } = scopeTree(tools.today);
  const harness = tools.createHarness(stageBridge(tools, tree));
  const scenario = await tools.boot(harness.context);
  await tools.capturePage(harness, 'nodetree');
  const emptyModel = layoutModel(harness.context, tools.run, { time: 'today', day: null });
  const emptyPage = await tools.capturePage(harness, 'nodetree');
  const allNumbers = scopeNumbers(layoutModel(harness.context, tools.run, { time: 'all', day: null }));
  tools.run(harness.context, `jumpNodeTreeDay(${JSON.stringify(near)});`);
  const dayModel = layoutModel(harness.context, tools.run, { time: 'day', day: near });
  const dayPage = await tools.capturePage(harness, 'nodetree');
  const day = scopeNumbers(dayModel);
  const failures = [];
  if (emptyModel.error) failures.push('scope:model');
  else failures.push(...emptyDayFailures(emptyPage, emptyModel, near));
  if (allNumbers.error || day.error) failures.push('scope:model');
  else failures.push(...allScopeFailures(allNumbers), ...dayScopeFailures(day, dayPage));
  return { report: { scenario, today: tools.today, near, empty: { pageHasEmptyTitle: emptyPage.includes('今天没有工序'),
    nearestDay: emptyModel.nearestDay, nodeCount: emptyModel.nodes ? emptyModel.nodes.length : null }, all: allNumbers, day },
  failures, errors: harness.errors };
}

export { scopeTree, scopeEvidence, scopeNumbers, DAY_EXPECT };
