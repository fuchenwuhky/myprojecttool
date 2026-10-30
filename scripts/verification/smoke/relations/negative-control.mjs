/**
 * 负向对照：把本次修掉的四条旧规则（旧前缀正则、只画三条写死的轨道、不画任务依赖线、
 * 按筛选后位次定列）逐条写回沙箱，再跑同一套期望值，证明这些断言不是空跑。
 * 每条对照要求两件事：写回旧规则时取到的值确实与真值不同；恢复后同一段取值回到真值。
 */

import { shiftDay, stageBridge, patchedProbe } from './stage-model.mjs';
import { layoutTree, layoutNumbers, LAYOUT_EXPECT } from './process-layout.mjs';
import { scopeTree, scopeNumbers, DAY_EXPECT } from './process-scope.mjs';

/** 旧前缀正则：只吃冒号，遇到「阶段 1 · 需求核对」这类库内命名一条也剥不掉。 */
const OLD_LABEL_PATCH = 'function (name) { const text = String(name || "");'
  + ' const stripped = text.replace(/^阶段\\s*[^:：]+[:：]\\s*/, "").trim(); return stripped || text; }';

/** 旧轨道：只按角色出现顺序取前三条，第四条角色上的节点没有轨道可落。 */
const OLD_TRACKS_PATCH = 'function (nodes) { const tracks = [];'
  + ' for (const node of nodes) { const roleId = node.role || "unassigned";'
  + ' let track = null; for (const item of tracks) { if (item.roleId === roleId) { track = item; break; } }'
  + ' if (!track) { track = { roleId: roleId, roleName: node.roleName || "未分配", nodeIds: [] }; tracks.push(track); }'
  + ' track.nodeIds.push(node.id); }'
  + ' return tracks.sort(function (a, b) { return a.roleId < b.roleId ? -1 : a.roleId > b.roleId ? 1 : 0; })'
  + '.slice(0, 3); }';

/** 旧依赖口径：一条任务依赖线也不画，只留总数。 */
const OLD_DEPENDENCY_PATCH = 'function (dependencies) {'
  + ' return { lines: [], total: (dependencies || []).length, unconnected: 0 }; }';

/** 旧定列：按筛选后可见列的位次铺横坐标，序号 4 会被挤到第 2 列的位置。 */
const OLD_COLUMN_PATCH = 'function (columns) { const xOf = {};'
  + ' columns.forEach(function (column, index) {'
  + ' column.x = C02_TRACK_ORIGIN_X + index * C02_TRACK_COL_GAP; xOf[column.id] = column.x; }); return xOf; }';

/** 取各列的显示名。 */
function columnLabels(model) {
  return layoutNumbers(model).columns.map(/** 取一列显示名。 */ (column) => column.label);
}

/** 取轨道名。 */
function trackNames(model) {
  return layoutNumbers(model).tracks.map(/** 取一条轨道名。 */ (track) => track.name);
}

/** 取依赖连线端点对。 */
function dependencyPairs(model) {
  return layoutNumbers(model).depPairs;
}

/** 取单日各列横坐标。 */
function dayColumnXs(model) {
  return scopeNumbers(model).columnX;
}

/** 四条旧规则：各自影响的取值、真值与它应当打破的断言名。 */
const CONTROLS = [
  { id: 'oldLabelRegex', fn: 'c02StageLabel', scope: 'layout', patch: OLD_LABEL_PATCH, breaking: 'layout:labels',
    pick: columnLabels, expect: LAYOUT_EXPECT.labels },
  { id: 'fixedThreeTracks', fn: 'c02TracksOf', scope: 'layout', patch: OLD_TRACKS_PATCH, breaking: 'layout:trackNames',
    pick: trackNames, expect: LAYOUT_EXPECT.trackNames },
  { id: 'noDependencyLines', fn: 'c02DependencyLines', scope: 'layout', patch: OLD_DEPENDENCY_PATCH,
    breaking: 'layout:dependencyLines', pick: dependencyPairs, expect: LAYOUT_EXPECT.depPairs },
  { id: 'columnByFilteredIndex', fn: 'c02AssignColumnX', scope: 'day', patch: OLD_COLUMN_PATCH,
    breaking: 'scope:dayColumnX', pick: dayColumnXs, expect: DAY_EXPECT.columnX }
];

/** 跑一条对照：写出旧规则取一次、恢复后再取一次，返回两边逐值结果。 */
function runControl(context, run, control, filter) {
  const probed = patchedProbe(context, run, control, filter);
  if (probed.error || !probed.patched || !probed.clean) {
    return { id: control.id, error: probed.error || 'probe-missing' };
  }
  const patched = control.pick(probed.patched);
  const clean = control.pick(probed.clean);
  return { id: control.id, rule: control.fn, breaking: control.breaking, expect: control.expect, patched, clean,
    patchedVacuous: JSON.stringify(patched) === JSON.stringify(control.expect),
    cleanMatches: JSON.stringify(clean) === JSON.stringify(control.expect) };
}

/** 同一批期望值的两条校验：旧规则必须对不上，恢复后必须对上；任一不成立即记为未通过。 */
function controlFailures(row) {
  if (row.error) return [`control:${row.id}:error`];
  const failures = [];
  if (row.patchedVacuous) failures.push(`control:${row.id}:patched`);
  if (!row.cleanMatches) failures.push(`control:${row.id}:clean`);
  return failures;
}

/** 造两套夹具并等节点切片落地：全量一套跑三条布局规则，单日一套跑定列规则。 */
async function controlHarnesses(tools) {
  const { tree } = scopeTree(tools.today);
  const layoutHarness = tools.createHarness(stageBridge(tools, layoutTree(tools.today)));
  const layoutScenario = await tools.boot(layoutHarness.context);
  await tools.capturePage(layoutHarness, 'nodetree');
  const scopeHarness = tools.createHarness(stageBridge(tools, tree));
  const scopeScenario = await tools.boot(scopeHarness.context);
  await tools.capturePage(scopeHarness, 'nodetree');
  return { layoutHarness, scopeHarness, scenario: { layout: layoutScenario, day: scopeScenario } };
}

/** 逐条跑四条旧规则对照；返回逐值记录与未通过项。 */
async function negativeControl(tools) {
  const built = await controlHarnesses(tools);
  const filters = { layout: { time: 'all', day: null }, day: { time: 'day', day: shiftDay(tools.today, -1) } };
  const rows = [];
  for (const control of CONTROLS) {
    const harness = control.scope === 'day' ? built.scopeHarness : built.layoutHarness;
    rows.push(runControl(harness.context, tools.run, control, filters[control.scope]));
  }
  return { report: { scenario: built.scenario, controls: rows },
    failures: rows.flatMap(controlFailures),
    errors: built.layoutHarness.errors.concat(built.scopeHarness.errors) };
}

export { negativeControl, CONTROLS };
