/**
 * 工序图的角色轨道、阶段列与两类连线核对：用真实形状的读模型跑页面同一条布局链，
 * 逐值记录轨道条数、列数、每列节点数、坐标、两类连线与反例；同时给出「全量」与「今天」两组数。
 */

import { noonIso, shiftDay, stageBridge, layoutModel, compareRows, pageGraphNumbers, pairIds, textBoxes, overlapPairs }
  from './stage-model.mjs';

/** 主用例：三条任务链（含隔号与两个计划版本）、一个无阶段节点与三条依赖；仅无阶段节点落在更早的一天。 */
function layoutTree(today) {
  const at = noonIso(today);
  const older = noonIso(shiftDay(today, -3));
  return {
    nodes: [
      { id: 'a1', name: '任务 A · 需求核对', ownerRoleId: 'role-pm', status: 'in_progress', updatedAt: at },
      { id: 'a2', name: '任务 A · 接口设计', ownerRoleId: 'role-be', status: 'pending', updatedAt: at },
      { id: 'a3', name: '任务 A · 联调', ownerRoleId: 'role-fe', status: 'pending', updatedAt: at },
      { id: 'b1', name: '任务 B · 需求核对', ownerRoleId: 'role-pm', status: 'pending', updatedAt: at },
      { id: 'b2', name: '任务 B · 接口设计', ownerRoleId: 'role-be', status: 'pending', updatedAt: at },
      { id: 'b3', name: '任务 B · 验收', ownerRoleId: 'role-qa', status: 'pending', updatedAt: at },
      { id: 'c1', name: '任务 C · 需求核对', ownerRoleId: 'role-pm', status: 'pending', updatedAt: at },
      { id: 'c3', name: '任务 C · 验收', ownerRoleId: 'role-be', status: 'pending', updatedAt: at },
      { id: 'c4', name: '任务 C · 补充评审', ownerRoleId: 'role-pm', status: 'pending', updatedAt: at },
      { id: 'd1', name: '任务 D · 接口设计', ownerRoleId: 'role-fe', status: 'pending', updatedAt: at },
      { id: 'u1', name: '无阶段登记节点', ownerRoleId: 'role-qa', status: 'pending', updatedAt: older }
    ],
    stages: [
      { nodeId: 'a1', taskId: 'task-A', taskName: '任务 A', revisionId: 'rev-A1', revisionNumber: 1, ordinal: 1, name: '阶段 1 · 需求核对' },
      { nodeId: 'a2', taskId: 'task-A', taskName: '任务 A', revisionId: 'rev-A1', revisionNumber: 1, ordinal: 2, name: '阶段 2 · 接口设计' },
      { nodeId: 'a3', taskId: 'task-A', taskName: '任务 A', revisionId: 'rev-A1', revisionNumber: 1, ordinal: 3, name: '阶段 3 · 联调' },
      { nodeId: 'b1', taskId: 'task-B', taskName: '任务 B', revisionId: 'rev-B1', revisionNumber: 1, ordinal: 1, name: '阶段 1 · 需求核对' },
      { nodeId: 'b2', taskId: 'task-B', taskName: '任务 B', revisionId: 'rev-B1', revisionNumber: 1, ordinal: 2, name: '阶段 2 · 接口设计' },
      { nodeId: 'b3', taskId: 'task-B', taskName: '任务 B', revisionId: 'rev-B1', revisionNumber: 1, ordinal: 3, name: '阶段 3 · 验收' },
      { nodeId: 'c1', taskId: 'task-C', taskName: '任务 C', revisionId: 'rev-C1', revisionNumber: 1, ordinal: 1, name: '阶段 1 · 需求核对' },
      { nodeId: 'c3', taskId: 'task-C', taskName: '任务 C', revisionId: 'rev-C1', revisionNumber: 1, ordinal: 3, name: '阶段 3 · 验收' },
      { nodeId: 'c4', taskId: 'task-C', taskName: '任务 C', revisionId: 'rev-C2', revisionNumber: 2, ordinal: 2, name: '阶段 2 · 接口设计' },
      { nodeId: 'd1', taskId: 'task-D', taskName: '任务 D', revisionId: 'rev-D1', revisionNumber: 1, ordinal: 2, name: '阶段 2 · 接口设计' }
    ],
    dependencies: [
      { taskId: 'task-B', dependsOnTaskId: 'task-A' },
      { taskId: 'task-C', dependsOnTaskId: 'task-A' },
      { taskId: 'task-D', dependsOnTaskId: 'task-Z' }
    ]
  };
}

/** 全量口径的期望值：列、轨道、两类线、画布与反例计数；逐值比对，不做包含式断言。 */
const LAYOUT_EXPECT = {
  ordinals: [1, 2, 3, null], labels: ['需求核对', '接口设计', '验收', '阶段未提供'],
  counts: [3, 4, 3, 1], xs: [280, 540, 800, 1060],
  trackNames: ['后端', '前端', '计划方', '验收'], trackYs: [150, 460, 680, 1080],
  orderPairs: ['a1>a2', 'a2>a3', 'b1>b2', 'b2>b3'], depPairs: ['a3>b1', 'a3>c4'],
  canvas: [1200, 1230], todayCanvas: [1000, 1230], nodeCount: 11, todayNodeCount: 10,
  cards: ['任务 A · 阶段 1', '任务 A · 阶段 2', '任务 A · 阶段 3', '任务 B · 阶段 1', '任务 B · 阶段 2',
    '任务 B · 阶段 3', '任务 C · 阶段 1', '任务 C · 阶段 2', '任务 C · 阶段 3', '任务 D · 阶段 2',
    '任务名未提供 · 阶段未提供']
};

/** 从布局模型算出可逐值核对的数：列、轨道、两类连线、画布、未提供节点与反例计数。 */
function layoutNumbers(model) {
  if (model.error) return { error: model.error };
  const columns = model.columns.map(/** 取列序号、列名、成员数与横坐标。 */ (column) =>
    ({ ordinal: column.ordinal, label: column.label, count: column.count, x: column.x }));
  const tracks = model.tracks.map(/** 取轨道名、纵坐标与成员数。 */ (track) =>
    ({ name: track.roleName, y: track.y, count: track.count }));
  const points = new Set(model.nodes.map(/** 收集坐标。 */ (node) => `${node.x},${node.y}`));
  let crossTaskSameOrdinal = 0;
  for (const line of model.orderLines) {
    const from = model.facts[line.fromId];
    const to = model.facts[line.toId];
    if (from && to && from.taskId !== to.taskId && from.ordinal === to.ordinal) crossTaskSameOrdinal += 1;
  }
  return {
    nodeCount: model.nodes.length, columns, tracks, uniquePoints: points.size,
    orderPairs: model.orderLines.map(/** 换回节点编号。 */ (line) => pairIds(line, model)).sort(),
    depPairs: model.dependencyLines.map(/** 换回节点编号。 */ (line) => pairIds(line, model)).sort(),
    depTotal: model.depTotal, depUnconnected: model.depUnconnected,
    canvas: [model.canvas.width, model.canvas.height],
    unmatched: model.nodes.find(/** 取无阶段节点。 */ (node) => node.id === 'u1') || null,
    cardOfA1: (model.nodes.find(/** 取首列首节点。 */ (node) => node.id === 'a1') || {}).cardText || '',
    notice: model.notice, crossTaskSameOrdinal,
    wouldConnectByColumn: columnPairCount(model), overlaps: overlapPairs(textBoxes(model))
  };
}

/** 一列里跨任务的两两节点对数：同任务不同节点不算，用来量化「同列即相连」会画错多少条。 */
function crossTaskPairs(tasks) {
  let pairs = 0;
  for (let i = 0; i < tasks.length; i += 1) {
    for (let j = i + 1; j < tasks.length; j += 1) if (tasks[i] !== tasks[j]) pairs += 1;
  }
  return pairs;
}

/** 各列跨任务节点对合计；错误的「同列即相连」规则会画出的总条数。 */
function columnPairCount(model) {
  let pairs = 0;
  for (const column of model.columns) {
    if (column.ordinal === null) continue;
    pairs += crossTaskPairs(column.nodeIds.map(/** 取成员所属任务。 */ (id) => model.facts[id].taskId));
  }
  return pairs;
}

/** 列、轨道与画布的逐值核对。 */
function layoutShapeFailures(numbers, expect) {
  const failures = [];
  const columns = numbers.columns;
  if (JSON.stringify(columns.map(/** 取序号。 */ (column) => column.ordinal)) !== JSON.stringify(expect.ordinals)) failures.push('layout:ordinals');
  if (JSON.stringify(columns.map(/** 取列名。 */ (column) => column.label)) !== JSON.stringify(expect.labels)) failures.push('layout:labels');
  if (JSON.stringify(columns.map(/** 取成员数。 */ (column) => column.count)) !== JSON.stringify(expect.counts)) failures.push('layout:counts');
  if (JSON.stringify(columns.map(/** 取横坐标。 */ (column) => column.x)) !== JSON.stringify(expect.xs)) failures.push('layout:columnX');
  return failures;
}

/** 轨道条数、轨道顺序与轨道纵坐标的逐值核对。 */
function layoutTrackFailures(numbers, expect) {
  const failures = [];
  const tracks = numbers.tracks;
  if (JSON.stringify(tracks.map(/** 取角色名。 */ (track) => track.name)) !== JSON.stringify(expect.trackNames)) failures.push('layout:trackNames');
  if (JSON.stringify(tracks.map(/** 取纵坐标。 */ (track) => track.y)) !== JSON.stringify(expect.trackYs)) failures.push('layout:trackY');
  if (tracks.reduce(/** 轨道成员合计。 */ (sum, track) => sum + track.count, 0) !== numbers.nodeCount) failures.push('layout:trackMembers');
  return failures;
}

/** 两类连线、依赖未连线数、画布与反例的逐值核对。 */
function layoutLineFailures(numbers, expect) {
  const failures = [];
  if (JSON.stringify(numbers.orderPairs) !== JSON.stringify(expect.orderPairs)) failures.push('layout:orderLines');
  if (JSON.stringify(numbers.depPairs) !== JSON.stringify(expect.depPairs)) failures.push('layout:dependencyLines');
  if (numbers.depTotal !== 3 || numbers.depUnconnected !== 1) failures.push('layout:dependencyCounts');
  if (JSON.stringify(numbers.canvas) !== JSON.stringify(expect.canvas)) failures.push('layout:canvas');
  if (numbers.uniquePoints !== numbers.nodeCount) failures.push('layout:duplicatePoints');
  if (numbers.crossTaskSameOrdinal !== 0) failures.push('layout:crossTaskConnected');
  if (numbers.wouldConnectByColumn !== 12) failures.push('layout:counterBase');
  const lines = numbers.orderPairs.concat(numbers.depPairs);
  if (lines.some(/** 找碰到无阶段节点的线。 */ (pair) => !pair || pair.includes('u1'))) {
    failures.push('layout:unmatchedConnected');
  }
  return failures;
}

/** 无阶段节点、卡片文字、列内异名提示与文字块重叠的逐值核对。 */
function layoutTextFailures(numbers) {
  const unmatched = numbers.unmatched || {};
  const variant = (numbers.notice.variants || [])[0] || null;
  return compareRows([
    { name: 'layout:unmatchedNode', value: [unmatched.stageId, unmatched.stageName], expect: ['stage-unmatched', '阶段未提供'] },
    { name: 'layout:unmatchedCard', value: unmatched.cardText, expect: '任务名未提供 · 阶段未提供' },
    { name: 'layout:cardText', value: numbers.cardOfA1, expect: '任务 A · 阶段 1' },
    { name: 'layout:noticeUnmatched', value: numbers.notice.unmatched, expect: 1 },
    { name: 'layout:noticeVariant', value: variant && [variant.ordinal, variant.names],
      expect: [3, [['阶段 3 · 验收', 2], ['阶段 3 · 联调', 1]]] },
    { name: 'layout:textOverlap', value: numbers.overlaps.length, expect: 0 }
  ]);
}

/** 页面文字侧的逐值核对：标签、轨道、两类折线、卡片与图例计数。 */
function layoutPageFailures(page, numbers) {
  const pageNumbers = pageGraphNumbers(page);
  const order = pageNumbers.lines.filter(/** 取顺序线。 */ (line) => line.kind === 'order');
  const dependency = pageNumbers.lines.filter(/** 取依赖线。 */ (line) => line.kind === 'dependency');
  const stats = pageNumbers.stats;
  return compareRows([
    { name: 'layout:pageStages', value: pageNumbers.stageLabels.length, expect: 4 },
    { name: 'layout:pageTracks', value: pageNumbers.trackLabels.length, expect: 4 },
    { name: 'layout:pageLines', value: [order.length, dependency.length], expect: [4, 2] },
    { name: 'layout:pageCards', value: pageNumbers.cards.length, expect: 11 },
    { name: 'layout:pageCardText', value: pageNumbers.cards.map(/** 取卡片文字。 */ (card) => card.text).sort(),
      expect: LAYOUT_EXPECT.cards.slice().sort() },
    { name: 'layout:pageLegend', value: [pageNumbers.legendOrder, pageNumbers.legendDependency], expect: [true, true] },
    { name: 'layout:pageStats', value: stats && [stats.order, stats.dependency, stats.total, stats.unconnected],
      expect: [4, 2, 3, 1] },
    { name: 'layout:pageNotice', value: page.includes('1 个节点在库内没有对应阶段'), expect: true },
    { name: 'layout:pageVariant', value: page.includes('第 3 列存在不同名称'), expect: true },
    { name: 'layout:pageNodeCount', value: pageNumbers.cards.length === numbers.nodeCount, expect: true }
  ]);
}

/** 汇总全量与今天两组布局的核对结果：数值、页面计数与未通过项。 */
async function layoutEvidence(tools) {
  const harness = tools.createHarness(stageBridge(tools, layoutTree(tools.today)));
  const scenario = await tools.boot(harness.context);
  await tools.capturePage(harness, 'nodetree');
  const defaultTime = tools.run(harness.context, 'AppState.nodeTreeFilter.time');
  const allModel = layoutModel(harness.context, tools.run, { time: 'all', day: null });
  const allPage = await tools.capturePage(harness, 'nodetree');
  const todayModel = layoutModel(harness.context, tools.run, { time: 'today', day: null });
  const todayPage = await tools.capturePage(harness, 'nodetree');
  const all = layoutNumbers(allModel);
  const today = layoutNumbers(todayModel);
  const failures = [];
  if (defaultTime !== 'today') failures.push('layout:defaultToday');
  if (all.error) failures.push('layout:model');
  else failures.push(...layoutShapeFailures(all, LAYOUT_EXPECT), ...layoutTrackFailures(all, LAYOUT_EXPECT),
    ...layoutLineFailures(all, LAYOUT_EXPECT), ...layoutTextFailures(all), ...layoutPageFailures(allPage, all));
  if (today.error) failures.push('layout:todayModel');
  else failures.push(...todayChecks(today, todayPage));
  return { report: { scenario, defaultTime, all, today }, failures, errors: harness.errors };
}

/** 今天档单独核：节点少一个、无「阶段未提供」列、轨道与画布按这一天重算。 */
function todayChecks(today, page) {
  return compareRows([
    { name: 'layout:todayNodes', value: today.nodeCount, expect: LAYOUT_EXPECT.todayNodeCount },
    { name: 'layout:todayColumns', value: today.columns.length, expect: 3 },
    { name: 'layout:todayCanvas', value: today.canvas, expect: LAYOUT_EXPECT.todayCanvas },
    { name: 'layout:todayTracks', value: today.tracks.length, expect: 4 },
    { name: 'layout:todayDependency', value: [today.depTotal, today.depUnconnected], expect: [3, 1] },
    { name: 'layout:todayUnmatchedColumn', value: today.columns.some(/** 找未提供列。 */ (column) => column.ordinal === null), expect: false },
    { name: 'layout:todayPageStages', value: pageGraphNumbers(page).stageLabels.length, expect: 3 }
  ]);
}

export { layoutTree, layoutEvidence, layoutNumbers, LAYOUT_EXPECT };
