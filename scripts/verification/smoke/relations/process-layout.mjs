/**
 * 工序图的计划步序列 × 角色横道与三类流水线连线核对：用真实形状的读模型跑页面同一条布局链，
 * 逐值记录计划列、角色道、阶段线、修订自连、任务依赖、范围外参照与画布；同时给出「全量」与「今天」两组数。
 */

import { noonIso, shiftDay, stepLabel, stageBridge, layoutModel, compareRows, pageGraphNumbers, pairIds, textBoxes,
  overlapPairs } from './stage-model.mjs';

/** 工序节点：名称、角色、日期写全；日期不参与分列，只用于时间范围筛选。 */
function nodeOf(id, name, role, day) {
  return { id, name, ownerRoleId: role, status: 'pending', updatedAt: day ? noonIso(day) : '' };
}

/** 一个任务的一个计划版本：nodes 每项是 [节点编号, 阶段序号, 阶段名]，展开成同版本的若干阶段事实。 */
function stageFactsOf({ task, name, rev, version, nodes }) {
  return nodes.map(/** 展开一行阶段事实。 */ ([nodeId, ordinal, stageName]) =>
    ({ nodeId, taskId: task, taskName: name, revisionId: rev, revisionNumber: version, ordinal,
      name: `阶段 ${ordinal} · ${stageName}` }));
}

/** 流水线用例：总体计划两版自连、周期计划两阶段、后端两阶段、前端与后端并发（不同日期同列）、两个验收分两天、另有一个无阶段节点。 */
function pipelineTree(today) {
  const day1 = shiftDay(today, -4);
  const day2 = shiftDay(today, -3);
  const day3 = shiftDay(today, -2);
  const day4 = shiftDay(today, -1);
  return { days: { day1, day2, day3, day4 }, tree: {
    nodes: [nodeOf('g1', '总体计划 · 编写', 'role-global', day1), nodeOf('g2', '总体计划 · 修订', 'role-global', day2),
      nodeOf('p1', '周期计划 · 编写', 'role-pm', day2), nodeOf('p2', '周期计划 · 下发', 'role-pm', day3),
      nodeOf('be1', '后端开发', 'role-be', day3), nodeOf('be2', '后端自测', 'role-be', day3),
      nodeOf('fe1', '前端开发', 'role-fe', day4), nodeOf('qf1', '前端验收', 'role-qa', day4),
      nodeOf('qb1', '后端验收', 'role-qa', today), nodeOf('u1', '无阶段登记节点', 'role-qa', '')],
    stages: [
      ...stageFactsOf({ task: 'task-G', name: '总体计划', rev: 'rev-G1', version: 1, nodes: [['g1', 1, '编写']] }),
      ...stageFactsOf({ task: 'task-G', name: '总体计划', rev: 'rev-G2', version: 2, nodes: [['g2', 1, '修订']] }),
      ...stageFactsOf({ task: 'task-P', name: '周期计划', rev: 'rev-P1', version: 1,
        nodes: [['p1', 1, '编写'], ['p2', 2, '下发']] }),
      ...stageFactsOf({ task: 'task-B', name: '后端开发', rev: 'rev-B1', version: 1,
        nodes: [['be1', 1, '开发'], ['be2', 2, '自测']] }),
      ...stageFactsOf({ task: 'task-F', name: '前端开发', rev: 'rev-F1', version: 1, nodes: [['fe1', 1, '开发']] }),
      ...stageFactsOf({ task: 'task-QF', name: '前端验收', rev: 'rev-QF1', version: 1, nodes: [['qf1', 1, '验收']] }),
      ...stageFactsOf({ task: 'task-QB', name: '后端验收', rev: 'rev-QB1', version: 1, nodes: [['qb1', 1, '验收']] })
    ],
    dependencies: [{ taskId: 'task-P', dependsOnTaskId: 'task-G' }, { taskId: 'task-B', dependsOnTaskId: 'task-P' },
      { taskId: 'task-F', dependsOnTaskId: 'task-P' }, { taskId: 'task-QF', dependsOnTaskId: 'task-F' },
      { taskId: 'task-QB', dependsOnTaskId: 'task-B' }]
  } };
}

/** 全量口径的期望值：计划步序列、角色横道、三类线、画布、参照与文字；逐值比对，不做包含式断言。 */
const LAYOUT_EXPECT = {
  columnIds: ['plan-step-1', 'plan-step-2', 'plan-step-3', 'plan-step-4', 'plan-step-5', 'plan-step-6', 'stage-unmatched'],
  labels: [stepLabel(1, '编写'), stepLabel(2, '编写'), stepLabel(3, '下发'), stepLabel(4, '开发'),
    stepLabel(5, '验收'), stepLabel(6, '验收'), stepLabel(null)],
  counts: [2, 1, 1, 2, 2, 1, 1], xs: [280, 540, 800, 1060, 1320, 1580, 1840],
  trackNames: ['总体计划方', '计划方', '后端', '前端', '验收'], trackYs: [56, 254, 366, 478, 590],
  stagePairs: ['be1>be2', 'p1>p2'], revisionPairs: ['g1>g2'],
  depPairs: ['be2>qb1', 'fe1>qf1', 'g2>p1', 'p2>be1', 'p2>fe1'],
  canvas: [2000, 686], nodeCount: 10, sameColumnPairs: 3,
  cards: ['后端开发 · 阶段 1', '后端开发 · 阶段 2', '后端验收 · 阶段 1', '前端开发 · 阶段 1', '前端验收 · 阶段 1',
    '总体计划 · 阶段 1', '总体计划 · 阶段 1', '任务名未提供 · 阶段未提供', '周期计划 · 阶段 1', '周期计划 · 阶段 2']
};

/** 今天档的期望值：今天只剩后端验收，参照带出后端两阶段，三点按计划步序分三列并按可见宽拉开，阶段线两端在范围外记为 ghost。 */
const TODAY_EXPECT = {
  nodeCount: 3, primaryCount: 1, contextCount: 2, canvas: [1000, 328], trackNames: ['后端', '验收'],
  columnIds: ['plan-step-4', 'plan-step-5', 'plan-step-6'], columnX: [280, 560, 840],
  contextIds: ['be1', 'be2'], stagePairs: ['be1>be2'], depPairs: ['be2>qb1']
};

/** 各列内两两节点对数。 */
function sameColumnPairCount(model) {
  let pairs = 0;
  for (const column of model.columns) pairs += (column.nodeIds.length * (column.nodeIds.length - 1)) / 2;
  return pairs;
}

/** 阶段线与修订自连跨任务的对数；正确规则下必须为 0。 */
function crossTaskLineCount(model) {
  let count = 0;
  for (const line of model.orderLines.concat(model.revisionLines)) {
    const from = model.facts[line.fromId];
    const to = model.facts[line.toId];
    if (from && to && from.taskId !== to.taskId) count += 1;
  }
  return count;
}

/** 从布局模型算出可逐值核对的数：列、行、三类连线、画布、参照、未提供节点与反例计数。 */
function layoutNumbers(model) {
  if (model.error) return { error: model.error };
  const points = new Set(model.nodes.map(/** 收集坐标。 */ (node) => `${node.x},${node.y}`));
  return {
    nodeCount: model.nodes.length, primaryCount: model.primaryCount, contextCount: model.contextCount,
    columns: model.columns.map(/** 取列编号、列名、成员数与横坐标。 */ (column) =>
      ({ id: column.id, day: column.day, label: column.label, count: column.count, x: column.x, nodeIds: column.nodeIds })),
    tracks: model.tracks.map(/** 取角色名、纵坐标与成员数。 */ (track) =>
      ({ name: track.roleName, y: track.y, height: track.height, count: track.count })),
    uniquePoints: points.size,
    stagePairs: model.orderLines.map(/** 换回节点编号。 */ (line) => pairIds(line, model)).sort(),
    revisionPairs: model.revisionLines.map(/** 换回节点编号。 */ (line) => pairIds(line, model)).sort(),
    depPairs: model.dependencyLines.map(/** 换回节点编号。 */ (line) => pairIds(line, model)).sort(),
    depTotal: model.depTotal, depUnconnected: model.depUnconnected,
    canvas: [model.canvas.width, model.canvas.height],
    crossTaskLines: crossTaskLineCount(model), sameColumnPairs: sameColumnPairCount(model),
    unmatched: model.nodes.find(/** 取无阶段节点。 */ (node) => node.id === 'u1') || null,
    contextIds: model.nodes.filter(/** 取范围外参照。 */ (node) => node.context).map(/** 取编号。 */ (node) => node.id).sort(),
    notice: model.notice, overlaps: overlapPairs(textBoxes(model))
  };
}

/** 计划步序列、并发同列与先后分列的逐值核对。 */
function layoutShapeFailures(numbers, expect) {
  const failures = [];
  if (JSON.stringify(numbers.columns.map(/** 取列编号。 */ (column) => column.id)) !== JSON.stringify(expect.columnIds)) failures.push('layout:columnIds');
  if (JSON.stringify(numbers.columns.map(/** 取列名。 */ (column) => column.label)) !== JSON.stringify(expect.labels)) failures.push('layout:labels');
  if (JSON.stringify(numbers.columns.map(/** 取成员数。 */ (column) => column.count)) !== JSON.stringify(expect.counts)) failures.push('layout:counts');
  if (JSON.stringify(numbers.columns.map(/** 取横坐标。 */ (column) => column.x)) !== JSON.stringify(expect.xs)) failures.push('layout:columnX');
  if (JSON.stringify(numbers.columns[3]?.nodeIds) !== JSON.stringify(['be1', 'fe1'])) failures.push('layout:concurrentSameCol');
  return failures;
}

/** 角色行顺序、纵坐标与成员合计的逐值核对。 */
function layoutTrackFailures(numbers, expect) {
  const failures = [];
  if (JSON.stringify(numbers.tracks.map(/** 取角色名。 */ (track) => track.name)) !== JSON.stringify(expect.trackNames)) failures.push('layout:trackNames');
  if (JSON.stringify(numbers.tracks.map(/** 取纵坐标。 */ (track) => track.y)) !== JSON.stringify(expect.trackYs)) failures.push('layout:trackY');
  if (numbers.tracks.reduce(/** 行成员合计。 */ (sum, track) => sum + track.count, 0) !== numbers.nodeCount) failures.push('layout:trackMembers');
  return failures;
}

/** 三类连线与依赖计数的逐值核对，并确认没有一条线碰到无阶段节点。 */
function layoutLineFailures(numbers, expect) {
  const failures = [];
  if (JSON.stringify(numbers.stagePairs) !== JSON.stringify(expect.stagePairs)) failures.push('layout:stageLines');
  if (JSON.stringify(numbers.revisionPairs) !== JSON.stringify(expect.revisionPairs)) failures.push('layout:revisionLines');
  if (JSON.stringify(numbers.depPairs) !== JSON.stringify(expect.depPairs)) failures.push('layout:dependencyLines');
  if (numbers.depTotal !== 5 || numbers.depUnconnected !== 0) failures.push('layout:dependencyCounts');
  const lines = numbers.stagePairs.concat(numbers.revisionPairs, numbers.depPairs);
  if (lines.some(/** 找碰到无阶段节点的线。 */ (pair) => !pair || pair.includes('u1'))) {
    failures.push('layout:unmatchedConnected');
  }
  return failures;
}

/** 画布、坐标唯一性与反例基数的逐值核对：全量下参照必须为 0，跨任务连线必须为 0。 */
function layoutGeometryFailures(numbers, expect) {
  const failures = [];
  if (JSON.stringify(numbers.canvas) !== JSON.stringify(expect.canvas)) failures.push('layout:canvas');
  if (numbers.uniquePoints !== numbers.nodeCount) failures.push('layout:duplicatePoints');
  if (numbers.crossTaskLines !== 0) failures.push('layout:crossTaskConnected');
  if (numbers.sameColumnPairs !== expect.sameColumnPairs) failures.push('layout:counterBase');
  if (numbers.contextCount !== 0 || numbers.primaryCount !== expect.nodeCount) failures.push('layout:allContext');
  return failures;
}

/** 无阶段节点、卡片文字与文字块重叠的逐值核对。 */
function layoutTextFailures(numbers) {
  const unmatched = numbers.unmatched || {};
  return compareRows([
    { name: 'layout:unmatchedNode', value: [unmatched.stageId, unmatched.stageName], expect: ['stage-unmatched', '阶段未提供'] },
    { name: 'layout:unmatchedCard', value: unmatched.cardText, expect: '任务名未提供 · 阶段未提供' },
    { name: 'layout:noticeUnmatched', value: numbers.notice.unmatched, expect: 1 },
    { name: 'layout:textOverlap', value: numbers.overlaps.length, expect: 0 }
  ]);
}

/** 全量页面的文字侧核对：计划列、角色道标签、三类折线、卡片、图例与统计。 */
function layoutPageFailures(page, numbers, expect) {
  const pageNumbers = pageGraphNumbers(page);
  const byKind = /** 取某一线型。 */ (kind) => pageNumbers.lines.filter(/** 按线型筛。 */ (line) => line.kind === kind);
  return compareRows([
    { name: 'layout:pageStages', value: pageNumbers.stageLabels.map(/** 取列标签。 */ (item) => item.text), expect: expect.labels },
    { name: 'layout:pageTracks', value: pageNumbers.trackLabels.map(/** 取行标签。 */ (item) => item.name), expect: expect.trackNames },
    { name: 'layout:pageLines', value: [byKind('stage').length, byKind('revision').length, byKind('dependency').length], expect: [2, 1, 5] },
    { name: 'layout:pageGhosts', value: pageNumbers.lines.filter(/** 数范围外线。 */ (line) => line.ghost).length, expect: 0 },
    { name: 'layout:pageCards', value: pageNumbers.cards.length, expect: expect.nodeCount },
    { name: 'layout:pageCardText', value: pageNumbers.cards.map(/** 取卡片文字。 */ (card) => card.text).sort(),
      expect: expect.cards.slice().sort() },
    { name: 'layout:pageLegend', value: [pageNumbers.legendStage, pageNumbers.legendRevision, pageNumbers.legendDependency,
      pageNumbers.legendContext], expect: [true, true, true, false] },
    { name: 'layout:pageStats', value: pageNumbers.stats && [pageNumbers.stats.stage, pageNumbers.stats.revision,
      pageNumbers.stats.dependency, pageNumbers.stats.total, pageNumbers.stats.unconnected, pageNumbers.stats.context],
      expect: [2, 1, 5, 5, 0, 0] },
    { name: 'layout:pageNotice', value: page.includes('1 个节点在库内没有对应阶段'), expect: true },
    { name: 'layout:pageNodeCount', value: pageNumbers.cards.length === numbers.nodeCount, expect: true }
  ]);
}

/** 今天档的布局与页面逐值核对：今天只剩后端验收，前后阶段作参照带入，阶段线两端在范围外故为 ghost。 */
function todayChecks(today, page) {
  const pageNumbers = pageGraphNumbers(page);
  return compareRows([
    { name: 'layout:todayNodes', value: today.nodeCount, expect: TODAY_EXPECT.nodeCount },
    { name: 'layout:todayContext', value: [today.primaryCount, today.contextCount, today.contextIds],
      expect: [TODAY_EXPECT.primaryCount, TODAY_EXPECT.contextCount, TODAY_EXPECT.contextIds] },
    { name: 'layout:todayColumns', value: today.columns.map(/** 取列编号。 */ (column) => column.id), expect: TODAY_EXPECT.columnIds },
    { name: 'layout:todayColumnX', value: today.columns.map(/** 取横坐标。 */ (column) => column.x), expect: TODAY_EXPECT.columnX },
    { name: 'layout:todayCanvas', value: today.canvas, expect: TODAY_EXPECT.canvas },
    { name: 'layout:todayTracks', value: today.tracks.map(/** 取角色名。 */ (track) => track.name), expect: TODAY_EXPECT.trackNames },
    { name: 'layout:todayStage', value: today.stagePairs, expect: TODAY_EXPECT.stagePairs },
    { name: 'layout:todayDependency', value: [today.depPairs, today.depTotal, today.depUnconnected],
      expect: [TODAY_EXPECT.depPairs, 5, 4] },
    { name: 'layout:todayGhost', value: pageNumbers.lines.filter(/** 数范围外线。 */ (line) => line.ghost).length, expect: 1 },
    { name: 'layout:todayPageStats', value: pageNumbers.stats && [pageNumbers.stats.stage, pageNumbers.stats.revision,
      pageNumbers.stats.dependency, pageNumbers.stats.total, pageNumbers.stats.unconnected, pageNumbers.stats.context],
      expect: [1, 0, 1, 5, 4, 2] },
    { name: 'layout:todayLegend', value: [pageNumbers.legendStage, pageNumbers.legendRevision, pageNumbers.legendDependency,
      pageNumbers.legendContext], expect: [true, false, true, true] },
    { name: 'layout:todayPageStages', value: pageNumbers.stageLabels.length, expect: 3 },
    { name: 'layout:todayNoNotice', value: page.includes('库内没有对应阶段'), expect: false }
  ]);
}

/** 跑全量与今天两组：先取默认档，再切全量，最后切今天；两档都核对模型与页面。 */
async function layoutEvidence(tools) {
  const { days, tree } = pipelineTree(tools.today);
  const harness = tools.createHarness(stageBridge(tools, tree));
  const scenario = await tools.boot(harness.context);
  await tools.capturePage(harness, 'nodetree');
  const defaultTime = tools.run(harness.context, 'AppState.nodeTreeFilter.time');
  const allModel = layoutModel(harness.context, tools.run, { time: 'all', day: null });
  const allPage = await tools.capturePage(harness, 'nodetree');
  const todayModel = layoutModel(harness.context, tools.run, { time: 'today', day: null });
  const todayPage = await tools.capturePage(harness, 'nodetree');
  const all = layoutNumbers(allModel);
  const today = layoutNumbers(todayModel);
  const expect = { ...LAYOUT_EXPECT };
  const failures = [];
  if (defaultTime !== 'today') failures.push('layout:defaultToday');
  if (all.error) failures.push('layout:model');
  else failures.push(...layoutShapeFailures(all, expect), ...layoutTrackFailures(all, expect),
    ...layoutLineFailures(all, expect), ...layoutGeometryFailures(all, expect), ...layoutTextFailures(all),
    ...layoutPageFailures(allPage, all, expect));
  if (today.error) failures.push('layout:todayModel');
  else failures.push(...todayChecks(today, todayPage));
  return { report: { scenario, defaultTime, days, all, today }, failures, errors: harness.errors };
}

export { pipelineTree, layoutEvidence, layoutNumbers, LAYOUT_EXPECT, TODAY_EXPECT };
