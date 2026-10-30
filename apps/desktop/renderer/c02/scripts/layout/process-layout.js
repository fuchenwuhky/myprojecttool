/**
 * 工序图的几何层：轨道纵坐标、阶段列横坐标、同格子位、画布尺寸与默认当天口径。
 * 纯布局，只读节点与库内事实；筛选后重算，不先画全量再靠显隐遮挡。
 */

/** 列距、格内纵向间距、轨道间距与画布留白；数值沿用既有视觉尺度。 */
const C02_TRACK_COL_GAP = 260;
const C02_TRACK_SUB_GAP = 90;
const C02_TRACK_BASE_GAP = 220;
const C02_TRACK_FIRST_TOP = 150;
const C02_TRACK_ORIGIN_X = 280;
const C02_TRACK_RIGHT_MARGIN = 140;
const C02_TRACK_BOTTOM_MARGIN = 150;
const C02_TRACK_MIN_WIDTH = 1000;
const C02_TRACK_MIN_HEIGHT = 360;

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

/** 按角色归并轨道：角色编号升序固定顺序，条数等于当前范围内出现过的角色数。 */
function c02TracksOf(nodes) {
  const tracks = new Map();
  for (const node of nodes) {
    const roleId = node.role || 'unassigned';
    if (!tracks.has(roleId)) tracks.set(roleId, { roleId, roleName: node.roleName || '未分配', nodeIds: [] });
    tracks.get(roleId).nodeIds.push(node.id);
  }
  return [...tracks.values()].sort(/** 角色编号升序，与输入顺序无关。 */ (a, b) =>
    a.roleId < b.roleId ? -1 : a.roleId > b.roleId ? 1 : 0);
}

/** 节点所属阶段列编号：有库内阶段事实就用其序号，否则进「阶段未提供」列。 */
function c02ColumnIdOf(node, index) {
  const fact = index[node.id];
  return fact ? 'stage-ordinal-' + fact.ordinal : C02_STAGE_UNMATCHED.id;
}

/** 给阶段列定横坐标：以范围内最小序号为锚点按 ordinal 铺开，空号不补列；未提供列排在最后。 */
function c02AssignColumnX(columns) {
  const ordinals = columns.filter(/** 只取有序号的列。 */ (column) => column.ordinal !== null)
    .map(/** 取序号。 */ (column) => column.ordinal);
  const base = ordinals.length > 0 ? Math.min(...ordinals) : 0;
  const top = ordinals.length > 0 ? Math.max(...ordinals) : 0;
  const xOf = {};
  for (const column of columns) {
    const offset = column.ordinal === null ? top - base + 1 : column.ordinal - base;
    column.x = C02_TRACK_ORIGIN_X + offset * C02_TRACK_COL_GAP;
    xOf[column.id] = column.x;
  }
  return xOf;
}

/** 同列同格的确定性子位：格内按任务、计划版本、节点编号排序，位次即纵向微偏移量。 */
function c02StackCells(nodes, index) {
  const cells = new Map();
  for (const node of nodes) {
    const key = c02ColumnIdOf(node, index) + '|' + (node.role || 'unassigned');
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(node);
  }
  const subs = {};
  for (const list of cells.values()) {
    list.sort(/** 格内稳定排序。 */ (a, b) =>
      c02StageNodeKey(a, index).localeCompare(c02StageNodeKey(b, index)));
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

/** 落位：同角色节点共享一条轨道的起线，格内子位向下微偏移；坐标互不相同。 */
function c02PlaceNodes(nodes, index, columns) {
  const byId = {};
  for (const node of nodes) byId[node.id] = node;
  const xOf = c02AssignColumnX(columns);
  const subs = c02StackCells(nodes, index);
  const laidOut = [];
  const tracks = [];
  let top = C02_TRACK_FIRST_TOP;
  for (const track of c02TracksOf(nodes)) {
    let maxSub = 0;
    for (const id of track.nodeIds) maxSub = Math.max(maxSub, subs[id]);
    for (const id of track.nodeIds) {
      const node = byId[id];
      laidOut.push({ ...node, graphPos: { x: xOf[c02ColumnIdOf(node, index)], y: top + subs[id] * C02_TRACK_SUB_GAP },
        ...c02StageFields(node, index) });
    }
    tracks.push({ roleId: track.roleId, roleName: track.roleName, y: top,
      height: maxSub * C02_TRACK_SUB_GAP, nodeIds: track.nodeIds.slice() });
    top += maxSub * C02_TRACK_SUB_GAP + C02_TRACK_BASE_GAP;
  }
  return { nodes: laidOut, tracks };
}

/** 把节点编号形式的连线换成带坐标的折线；端点不在布局里就丢掉，不画到虚空。 */
function c02ResolveLines(lines, byId) {
  const resolved = [];
  for (const line of lines || []) {
    const from = byId[line.fromId];
    const to = byId[line.toId];
    if (!from || !to) continue;
    resolved.push({ kind: line.kind, fromId: line.fromId, toId: line.toId,
      from: { x: from.graphPos.x, y: from.graphPos.y }, to: { x: to.graphPos.x, y: to.graphPos.y } });
  }
  return resolved;
}

/** 画布宽高按当前这一集的列与节点算；不按全量预留，也不靠显隐遮挡。 */
function c02CanvasOf(nodes, columns) {
  let maxX = 0;
  let maxY = 0;
  for (const column of columns) maxX = Math.max(maxX, column.x);
  for (const node of nodes) maxY = Math.max(maxY, node.graphPos.y);
  return { width: Math.max(C02_TRACK_MIN_WIDTH, maxX + C02_TRACK_RIGHT_MARGIN),
    height: Math.max(C02_TRACK_MIN_HEIGHT, maxY + C02_TRACK_BOTTOM_MARGIN) };
}

/** 生成整套布局：列、轨道、两类连线、提示与画布；入参节点应当已经过页面筛选。 */
function c02StageLayout(nodes, facts, dependencies) {
  const index = c02StageFactIndex(facts);
  const unmatched = nodes.filter(/** 挑出库内没有对应阶段的节点。 */ (node) => !index[node.id]);
  const columns = c02StageColumns(nodes, index);
  if (unmatched.length > 0) columns.push(c02StageUnmatchedColumn(unmatched));
  const placed = c02PlaceNodes(nodes, index, columns);
  const byId = {};
  for (const node of placed.nodes) byId[node.id] = node;
  const dep = c02DependencyLines(dependencies, c02TaskEndpoints(facts), byId);
  return {
    nodes: placed.nodes, columns, tracks: placed.tracks,
    orderLines: c02ResolveLines(c02OrderLines(placed.nodes, index), byId),
    dependencyLines: c02ResolveLines(dep.lines, byId),
    notice: c02StageNotice(columns, unmatched.length), canvas: c02CanvasOf(placed.nodes, columns),
    dependencyTotal: dep.total, dependencyUnconnected: dep.unconnected
  };
}

/** 按当前筛选重算布局：只把通过筛选的节点交给布局，另带今天与最近有数据的一天。 */
function c02BuildProcessLayout(proj) {
  const filter = AppState.nodeTreeFilter;
  const visible = (proj.nodes || []).filter(/** 逐节点套用当前筛选。 */ (node) => isNodeMatched(node));
  const layout = c02StageLayout(visible, proj.stageFacts || [], proj.dependencies || []);
  layout.today = c02TodayText();
  layout.filterTime = filter.time;
  layout.filterDay = filter.day || '';
  layout.nearestDay = c02NearestDay(proj.nodes || [], layout.today);
  return layout;
}
