/**
 * 工序图的几何层：计划步序列横坐标、角色道纵坐标、格内位次、画布尺寸与默认当天口径。
 * 列按工作计划的开始安排与阶段先后（含跨任务依赖）生成，行按当前范围内真实角色生成；
 * 纯布局，只读节点与库内事实，筛选后重算，不先画全量再靠显隐遮挡。
 */

/** 列距、格内纵向间距、道内上下留白（均 <= 24px）、道间留白与画布留白。 */
const C02_TRACK_COL_GAP = 260;
const C02_TRACK_SUB_GAP = 86;
const C02_TRACK_TOP_PAD = 20;
const C02_TRACK_BOTTOM_PAD = 76;
const C02_TRACK_ROW_GAP = 16;
const C02_TRACK_FIRST_TOP = 56;
const C02_TRACK_ORIGIN_X = 280;
const C02_TRACK_RIGHT_MARGIN = 160;
const C02_TRACK_BOTTOM_MARGIN = 64;
const C02_TRACK_MIN_WIDTH = 1000;
const C02_TRACK_MIN_HEIGHT = 280;

/** 取时间戳的本机日历日 YYYY-MM-DD；解析不出时返回空串，不拿当天顶替。 */
function c02DayOf(value) {
  const date = new Date(String(value || ''));
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** 今天：与本机日历同一口径，供「今天」档与空日入口共用一个基准。 */
function c02TodayText() {
  return c02DayOf(new Date().toISOString());
}

/** 库内真实存在过的各天，去重后升序；节点没有日期的不计入。 */
function c02DaysOf(nodes) {
  const days = new Set();
  for (const node of nodes || []) if (node.period) days.add(node.period);
  return [...days].sort();
}

/** 最近有数据的一天：与今天相差最小者优先，同样近时取较早的一天；没有别的日子返回 null。 */
function c02NearestDay(nodes, today) {
  let best = null;
  let bestGap = Infinity;
  for (const day of c02DaysOf(nodes)) {
    if (day === today) continue;
    const gap = Math.abs(Date.parse(day + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z'));
    if (gap < bestGap || (gap === bestGap && day < best)) {
      best = day;
      bestGap = gap;
    }
  }
  return best;
}

/** 角色道的比较：未分配角色排最后，再按该角色最早计划步序升序，最后按角色编号。 */
function c02CompareRoles(a, b) {
  const aUnassigned = a.roleId === 'unassigned';
  const bUnassigned = b.roleId === 'unassigned';
  if (aUnassigned !== bUnassigned) return aUnassigned ? 1 : -1;
  if (a.firstStep !== b.firstStep) return a.firstStep - b.firstStep;
  return a.roleId < b.roleId ? -1 : a.roleId > b.roleId ? 1 : 0;
}

/** 角色的出场顺序：按该角色在工作计划中的最早步序升序，未分配角色排最后；同步序按角色编号定序。 */
function c02RoleOrderOf(nodes, stepOf) {
  const roles = new Map();
  for (const node of nodes) {
    const roleId = node.role || 'unassigned';
    const step = stepOf && stepOf[node.id] ? stepOf[node.id] : Infinity;
    if (!roles.has(roleId)) roles.set(roleId, { roleId, roleName: node.roleName || '未分配', firstStep: step });
    const row = roles.get(roleId);
    if (step < row.firstStep) row.firstStep = step;
  }
  return [...roles.values()].sort(c02CompareRoles);
}

/** 按角色归并横道：顺序取角色出场顺序，节点按输入顺序收进各自一道。 */
function c02TracksOf(nodes, order) {
  const roles = new Map();
  for (const node of nodes) {
    const roleId = node.role || 'unassigned';
    if (!roles.has(roleId)) roles.set(roleId, { roleId, roleName: node.roleName || '未分配', nodeIds: [] });
    roles.get(roleId).nodeIds.push(node.id);
  }
  const tracks = [];
  for (const entry of order || []) {
    const found = roles.get(entry.roleId);
    if (!found) continue;
    tracks.push(found);
    roles.delete(entry.roleId);
  }
  for (const leftover of roles.values()) tracks.push(leftover);
  return tracks;
}

/** 给计划列定横坐标：按列的计划步序铺开，列与列之间固定间距。 */
function c02AssignColumnX(columns) {
  const xOf = {};
  for (const [index, column] of columns.entries()) {
    column.x = C02_TRACK_ORIGIN_X + index * C02_TRACK_COL_GAP;
    xOf[column.id] = column.x;
  }
  return xOf;
}

/** 从已生成的列反查每个节点所属的列编号。 */
function c02ColumnIdByNode(columns) {
  const map = {};
  for (const column of columns) {
    for (const id of column.nodeIds || []) map[id] = column.id;
  }
  return map;
}

/** 同列同格的确定性子位：格内按进行中优先、任务名、版本、阶段序号排序，位次即纵向微偏移量。 */
function c02StackCells(nodes, index, columnIdOf) {
  const cells = new Map();
  for (const node of nodes) {
    const colId = (columnIdOf && columnIdOf[node.id]) || C02_STAGE_UNMATCHED.id;
    const key = colId + '|' + (node.role || 'unassigned');
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(node);
  }
  const subs = {};
  for (const list of cells.values()) {
    list.sort(/** 格内稳定排序。 */ (a, b) => c02CellSortKey(a, index).localeCompare(c02CellSortKey(b, index)));
    for (const [position, node] of list.entries()) subs[node.id] = position;
  }
  return subs;
}

/** 节点上的阶段字段与卡片文字：全部取自库内阶段事实，取不到时照实写未提供。 */
function c02StageFields(node, index) {
  const fact = index[node.id] || null;
  return {
    stageId: fact ? 'stage-ordinal-' + fact.ordinal : C02_STAGE_UNMATCHED.id,
    stageName: fact ? fact.name : C02_STAGE_UNMATCHED.name,
    stageOrdinal: fact ? fact.ordinal : null,
    cardText: c02StageCardText(fact)
  };
}

/** 落位：同一角色共享一条横道，道高紧包本角色实际节点，上下留白各不超过 24px，道与道不重叠。 */
function c02PlaceNodes(nodes, index, columns, order) {
  const byId = {};
  for (const node of nodes) byId[node.id] = node;
  const xOf = c02AssignColumnX(columns);
  const columnIdOf = c02ColumnIdByNode(columns);
  const subs = c02StackCells(nodes, index, columnIdOf);
  const laidOut = [];
  const tracks = [];
  let top = C02_TRACK_FIRST_TOP;
  for (const track of c02TracksOf(nodes, order)) {
    let maxSub = 0;
    for (const id of track.nodeIds) maxSub = Math.max(maxSub, subs[id]);
    const firstY = top + C02_TRACK_TOP_PAD;
    for (const id of track.nodeIds) {
      const node = byId[id];
      const colId = columnIdOf[id] || C02_STAGE_UNMATCHED.id;
      laidOut.push({ ...node, graphPos: { x: xOf[colId], y: firstY + subs[id] * C02_TRACK_SUB_GAP },
        ...c02StageFields(node, index) });
    }
    const height = C02_TRACK_TOP_PAD + maxSub * C02_TRACK_SUB_GAP + C02_TRACK_BOTTOM_PAD;
    tracks.push({ roleId: track.roleId, roleName: track.roleName, y: top, height,
      lineOffsetY: C02_TRACK_TOP_PAD, nodeIds: track.nodeIds.slice() });
    top += height + C02_TRACK_ROW_GAP;
  }
  return { nodes: laidOut, tracks };
}

/** 把节点编号形式的连线换成带坐标的折线；两端都在范围外时记 ghost，由渲染层淡化。 */
function c02ResolveLines(lines, byId) {
  const resolved = [];
  for (const line of lines || []) {
    const from = byId[line.fromId];
    const to = byId[line.toId];
    if (!from || !to) continue;
    resolved.push({ kind: line.kind, fromId: line.fromId, toId: line.toId,
      ghost: Boolean(from.isContext && to.isContext),
      from: { x: from.graphPos.x, y: from.graphPos.y }, to: { x: to.graphPos.x, y: to.graphPos.y } });
  }
  return resolved;
}

/** 画布宽高按当前这一集的列、行与节点算；不按全量预留，也不靠显隐遮挡。 */
function c02CanvasOf(columns, tracks) {
  let maxX = 0;
  let maxY = 0;
  for (const column of columns) maxX = Math.max(maxX, column.x);
  for (const track of tracks) maxY = Math.max(maxY, track.y + track.height);
  return { width: Math.max(C02_TRACK_MIN_WIDTH, maxX + C02_TRACK_RIGHT_MARGIN),
    height: Math.max(C02_TRACK_MIN_HEIGHT, maxY + C02_TRACK_BOTTOM_MARGIN) };
}

/** 生成整套布局：计划步序列、角色道、三类连线、提示与画布；入参节点应当已经过时间筛选并带上参照。 */
function c02StageLayout(nodes, facts, dependencies, primaryIds) {
  const index = c02StageFactIndex(facts);
  const stepOf = c02PlanStepMap(facts, dependencies);
  const marked = [];
  for (const node of nodes) {
    marked.push(primaryIds && !primaryIds.has(node.id) ? { ...node, isContext: true } : node);
  }
  const columns = c02PlanColumns(marked, index, stepOf);
  const placed = c02PlaceNodes(marked, index, columns, c02RoleOrderOf(marked, stepOf));
  const byId = {};
  for (const node of placed.nodes) byId[node.id] = node;
  const dep = c02DependencyLines(dependencies, c02TaskEndpoints(facts), byId);
  const contextCount = placed.nodes.filter(/** 数范围外参照。 */ (node) => node.isContext).length;
  return {
    nodes: placed.nodes, columns, tracks: placed.tracks,
    orderLines: c02ResolveLines(c02StageOrderLines(placed.nodes, index), byId),
    revisionLines: c02ResolveLines(c02RevisionLines(placed.nodes, index), byId),
    dependencyLines: c02ResolveLines(dep.lines, byId),
    notice: c02StageNotice(marked, index), canvas: c02CanvasOf(columns, placed.tracks),
    dependencyTotal: dep.total, dependencyUnconnected: dep.unconnected,
    primaryCount: placed.nodes.length - contextCount, contextCount
  };
}

/** 一条有序链上只取紧挨主范围前后各一个节点；链上没有主范围成员就整条不动。 */
function c02PickAdjacent(list, primaryIds, chosen) {
  let first = -1;
  let last = -1;
  for (const [position, item] of list.entries()) {
    if (!primaryIds.has(item.node.id)) continue;
    if (first === -1) first = position;
    last = position;
  }
  if (first === -1) return;
  if (first > 0) chosen.add(list[first - 1].node.id);
  if (last < list.length - 1) chosen.add(list[last + 1].node.id);
}

/** 主范围涉及的任务编号；没有阶段事实的节点不计入，避免凭空连出流水线。 */
function c02PrimaryTaskIds(primary, index) {
  const taskIds = new Set();
  for (const node of primary) {
    const fact = index[node.id];
    if (fact) taskIds.add(fact.taskId);
  }
  return taskIds;
}

/** 依赖两端：凡有一端落在本范围，就把被依赖任务的末阶段与下游任务的首阶段一并选作参照。 */
function c02AddDependencyEnds(dependencies, taskIds, endpoints, chosen) {
  for (const dependency of dependencies || []) {
    if (!taskIds.has(dependency.taskId) && !taskIds.has(dependency.dependsOnTaskId)) continue;
    const from = endpoints.get(dependency.dependsOnTaskId);
    const to = endpoints.get(dependency.taskId);
    if (from) { chosen.add(from.first.nodeId); chosen.add(from.last.nodeId); }
    if (to) { chosen.add(to.first.nodeId); chosen.add(to.last.nodeId); }
  }
}

/** 范围外参照编号：同版本前后相邻阶段、同阶段前后相邻版本、依赖两端。 */
function c02ContextIds(primary, facts, dependencies, all) {
  const index = c02StageFactIndex(facts);
  const taskIds = c02PrimaryTaskIds(primary, index);
  const chosen = new Set();
  if (taskIds.size === 0) return chosen;
  const primaryIds = new Set(primary.map(/** 取节点编号。 */ (node) => node.id));
  for (const chain of c02StageChains(all, index).values()) c02PickAdjacent(chain, primaryIds, chosen);
  for (const group of c02RevisionGroups(all, index).values()) c02PickAdjacent(group, primaryIds, chosen);
  c02AddDependencyEnds(dependencies, taskIds, c02TaskEndpoints(facts), chosen);
  return chosen;
}

/** 挑出范围外参照节点：主范围之外的已选节点，再按角色、状态与检索复核；按项目原顺序返回。 */
function c02ContextNodes(all, primary, facts, dependencies) {
  const chosen = c02ContextIds(primary, facts, dependencies, all);
  if (chosen.size === 0) return [];
  const primaryIds = new Set(primary.map(/** 取节点编号。 */ (node) => node.id));
  const context = [];
  for (const node of all) {
    if (!chosen.has(node.id) || primaryIds.has(node.id)) continue;
    if (isNodeMatchedExceptTime(node)) context.push(node);
  }
  return context;
}

/** 按当前筛选重算布局：主范围按全部条件筛，另带紧挨流水线的前后节点作参照；今天与最近一天同取本机日历。 */
function c02BuildProcessLayout(proj) {
  const filter = AppState.nodeTreeFilter;
  const all = proj.nodes || [];
  const facts = proj.stageFacts || [];
  const dependencies = proj.dependencies || [];
  const primary = all.filter(/** 逐节点套用当前筛选。 */ (node) => isNodeMatched(node));
  const context = c02ContextNodes(all, primary, facts, dependencies);
  const primaryIds = new Set(primary.map(/** 取节点编号。 */ (node) => node.id));
  const layout = c02StageLayout(primary.concat(context), facts, dependencies, primaryIds);
  layout.today = c02TodayText();
  layout.filterTime = filter.time;
  layout.filterDay = filter.day || '';
  layout.nearestDay = c02NearestDay(all, layout.today);
  return layout;
}
