/**
 * 负向对照：把本轮修掉的五条旧规则（按阶段序号分列、只留三条角色行、不画修订自连、
 * 不画任务依赖、不带范围外参照）逐条写回沙箱，再跑同一套期望值，证明这些断言不是空跑。
 * 每条对照要求两件事：写回旧规则时取到的值确实与真值不同；恢复后同一段取值回到真值。
 */

import { shiftDay, dayLabel, stageBridge, patchedProbe } from './stage-model.mjs';
import { pipelineTree, layoutNumbers, LAYOUT_EXPECT } from './process-layout.mjs';
import { scopeTree, scopeNumbers } from './process-scope.mjs';

/** 旧分列：按阶段序号成列（旧布局），而不是按有数据的那一天成列。 */
const OLD_DAY_COLUMN_PATCH = 'function (nodes, index) { const columns = c02StageColumns(nodes, index);'
  + ' const unmatched = nodes.filter(function (node) { return !index[node.id]; });'
  + ' if (unmatched.length > 0) columns.push(c02StageUnmatchedColumn(unmatched)); return columns; }';

/** 旧行：只按角色首次出现取前三条，后面的角色上的节点没有行可落。 */
const FIXED_TRACKS_PATCH = 'function (nodes) { const roles = new Map();'
  + ' for (const node of nodes) { const roleId = node.role || "unassigned";'
  + ' if (!roles.has(roleId)) roles.set(roleId, { roleId: roleId, roleName: node.roleName || "未分配", nodeIds: [] });'
  + ' roles.get(roleId).nodeIds.push(node.id); }'
  + ' return Array.from(roles.values()).slice(0, 3); }';

/** 旧口径：不画修订自连，计划改版看不出来。 */
const NO_REVISION_PATCH = 'function () { return []; }';

/** 旧口径：一条任务依赖线也不画，只留总数。 */
const NO_DEPENDENCY_PATCH = 'function (dependencies) {'
  + ' return { lines: [], total: (dependencies || []).length, unconnected: 0 }; }';

/** 旧口径：窄时间窗只画范围内的节点，不把前后相邻节点带出来接流水线。 */
const NO_CONTEXT_PATCH = 'function () { return []; }';

/** 取各列显示名。 */
function columnLabels(model) {
  return layoutNumbers(model).columns.map(/** 取一列显示名。 */ (column) => column.label);
}

/** 取行标签。 */
function trackNames(model) {
  return layoutNumbers(model).tracks.map(/** 取一行角色名。 */ (track) => track.name);
}

/** 取修订自连端点对。 */
function revisionPairs(model) {
  return layoutNumbers(model).revisionPairs;
}

/** 取依赖连线端点对。 */
function dependencyPairs(model) {
  return layoutNumbers(model).depPairs;
}

/** 取单日视图的范围外参照数。 */
function dayContextCount(model) {
  return scopeNumbers(model).contextCount;
}

/** 五条旧规则：各自影响的取值、真值与它应当打破的断言名；日期列名按测试机日历另算。 */
function controlsOf(today) {
  const days = [-4, -3, -2, -1].map(/** 逐天往前推。 */ (offset) => shiftDay(today, offset)).concat([today, '']);
  return [
    { id: 'oldStageColumns', fn: 'c02DayColumns', scope: 'layout', patch: OLD_DAY_COLUMN_PATCH, breaking: 'layout:labels',
      pick: columnLabels, expect: days.map(dayLabel) },
    { id: 'fixedThreeTracks', fn: 'c02TracksOf', scope: 'layout', patch: FIXED_TRACKS_PATCH, breaking: 'layout:trackNames',
      pick: trackNames, expect: LAYOUT_EXPECT.trackNames },
    { id: 'noRevisionLines', fn: 'c02RevisionLines', scope: 'layout', patch: NO_REVISION_PATCH,
      breaking: 'layout:revisionLines', pick: revisionPairs, expect: LAYOUT_EXPECT.revisionPairs },
    { id: 'noDependencyLines', fn: 'c02DependencyLines', scope: 'layout', patch: NO_DEPENDENCY_PATCH,
      breaking: 'layout:dependencyLines', pick: dependencyPairs, expect: LAYOUT_EXPECT.depPairs },
    { id: 'noContextNodes', fn: 'c02ContextNodes', scope: 'day', patch: NO_CONTEXT_PATCH,
      breaking: 'scope:dayNodes', pick: dayContextCount, expect: 2 }
  ];
}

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

/** 造两套夹具并等节点切片落地：全量一套跑四条布局规则，单日一套跑参照规则。 */
async function controlHarnesses(tools) {
  const scope = scopeTree(tools.today);
  const layoutHarness = tools.createHarness(stageBridge(tools, pipelineTree(tools.today).tree));
  const layoutScenario = await tools.boot(layoutHarness.context);
  await tools.capturePage(layoutHarness, 'nodetree');
  const scopeHarness = tools.createHarness(stageBridge(tools, scope.tree));
  const scopeScenario = await tools.boot(scopeHarness.context);
  await tools.capturePage(scopeHarness, 'nodetree');
  return { layoutHarness, scopeHarness, scenario: { layout: layoutScenario, day: scopeScenario } };
}

/** 逐条跑五条旧规则对照；返回逐值记录与未通过项。 */
async function negativeControl(tools) {
  const built = await controlHarnesses(tools);
  const filters = { layout: { time: 'all', day: null }, day: { time: 'day', day: shiftDay(tools.today, -1) } };
  const rows = [];
  for (const control of controlsOf(tools.today)) {
    const harness = control.scope === 'day' ? built.scopeHarness : built.layoutHarness;
    rows.push(runControl(harness.context, tools.run, control, filters[control.scope]));
  }
  return { report: { scenario: built.scenario, controls: rows },
    failures: rows.flatMap(controlFailures),
    errors: built.layoutHarness.errors.concat(built.scopeHarness.errors) };
}

export { negativeControl };
