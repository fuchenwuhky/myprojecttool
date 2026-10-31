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
const C02_TRACK_BOTTOM_MARGIN = 0;
const C02_TRACK_MIN_WIDTH = 1000;
const C02_TRACK_MIN_HEIGHT = 328;
const C02_BASE_1280_WIDTH = 949;
const C02_BASE_1280_HEIGHT = 460;
const C02_TRACK_MAX_COL_GAP = 360;

/** 节点无框文字相对于圆点中心的候选偏移：优先点下或点右，其次点下左右偏置、点左与点上。 */
const C02_CARD_OFFSETS = [
  { dx: 0, dy: 16 },
  { dx: 76, dy: -14 },
  { dx: 64, dy: 16 },
  { dx: -64, dy: 16 },
  { dx: -76, dy: -14 },
  { dx: 0, dy: -46 },
  { dx: 64, dy: -46 },
  { dx: -64, dy: -46 }
];

/** 读取主内容视口左右内边距之和。 */
function c02ViewportPadX(vc) {
  if (typeof window === 'undefined' || !window.getComputedStyle) return 0;
  const cs = window.getComputedStyle(vc);
  return (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
}

/** 读取主内容视口除去左右内边距后的可用像素宽度；沙箱无布局时返回 0。 */
function c02ViewportInnerWidth() {
  if (typeof document === 'undefined') return 0;
  const vc = document.getElementById('viewport-container');
  if (!vc) return 0;
  const width = vc.clientWidth || vc.getBoundingClientRect().width || 0;
  return width - c02ViewportPadX(vc);
}

/** 判断右侧节点详情抽屉是否展开，展开时需从画布可用宽里扣除抽屉与间距。 */
function c02HasOpenDrawer(nodes) {
  const selId = typeof AppState !== 'undefined' ? AppState.nodeTreeSelectedId : '';
  if (!selId || !Array.isArray(nodes)) return false;
  return nodes.some(/** 核对选中节点是否在当前图中。 */ (n) => n.id === selId);
}

/** 读取当前可见区目标宽高：真窗口下铺满滚动容器可见区，沙箱无布局时回退最小画布尺寸。 */
function c02TargetCanvasBox(nodes) {
  const rawW = c02ViewportInnerWidth();
  const availW = rawW > 0 ? Math.floor(rawW - 2 - (c02HasOpenDrawer(nodes) ? 344 : 0)) : 0;
  const winH = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 0;
  const availH = winH > 0 ? Math.max(440, Math.floor(winH - 260)) : 0;
  return {
    width: availW > 0 ? availW : C02_TRACK_MIN_WIDTH,
    height: Math.max(C02_TRACK_MIN_HEIGHT, availH)
  };
}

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

/** 计算在 1280 基准宽度下的列间距，作为大屏封顶的比对基准。 */
function c02Base1280Gap(columns) {
  const span = Math.max(0, columns.length - 1);
  if (span === 0) return C02_TRACK_COL_GAP;
  const minGap = columns.length <= 3 ? 240 : C02_TRACK_COL_GAP;
  const rawGap = Math.floor((C02_BASE_1280_WIDTH - C02_TRACK_ORIGIN_X - C02_TRACK_RIGHT_MARGIN) / span);
  return Math.max(minGap, rawGap);
}

/** 给计划列定横坐标：1280 下铺满可见区；大窗下列中心距 <= 1280 的 1.25 倍且 <= 360px，多出留白。 */
function c02AssignColumnX(columns, targetWidth) {
  const span = Math.max(0, columns.length - 1);
  if (span === 0) {
    const xOf = {};
    for (const column of columns) { column.x = C02_TRACK_ORIGIN_X; xOf[column.id] = column.x; }
    return xOf;
  }
  const minGap = columns.length <= 3 ? 240 : C02_TRACK_COL_GAP;
  const canvasW = Math.max(targetWidth || C02_TRACK_MIN_WIDTH, C02_TRACK_ORIGIN_X + span * minGap + C02_TRACK_RIGHT_MARGIN);
  let gap = Math.max(minGap, Math.floor((canvasW - C02_TRACK_ORIGIN_X - C02_TRACK_RIGHT_MARGIN) / span));
  if (canvasW > C02_BASE_1280_WIDTH) {
    const baseGap = c02Base1280Gap(columns);
    const maxAllowedGap = Math.min(C02_TRACK_MAX_COL_GAP, Math.floor(baseGap * 1.25));
    if (gap > maxAllowedGap) gap = maxAllowedGap;
  }
  const xOf = {};
  for (const [index, column] of columns.entries()) {
    column.x = C02_TRACK_ORIGIN_X + index * gap;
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

/** 计算角色道在 1280 基准下的增量，用于大窗下单道高度封顶 <= 1280 该道 x 1.25。 */
function c02Base1280TrackAdd(tracks) {
  if (!tracks.length) return 0;
  const last = tracks[tracks.length - 1];
  const extra1280 = Math.max(0, C02_BASE_1280_HEIGHT - (last.y + last.height));
  return Math.floor(extra1280 / tracks.length);
}

/** 计算单道在拉伸时获得的增量，大窗下限制单道高度 <= 1280 该道 x 1.25。 */
function c02SingleTrackAdd(track, add, isLarge, baseAdd) {
  if (!isLarge) return add;
  const h1280 = track.height + baseAdd;
  const maxH = Math.floor(h1280 * 1.25);
  if (track.height + add > maxH) return Math.max(0, maxH - track.height);
  return add;
}

/** 行数少时匀高；1280 下贴齐底边，大窗下单道高度不超过 1280 该道的 1.25 倍。 */
function c02StretchTracks(tracks, nodes, targetHeight) {
  if (!tracks.length) return;
  const last = tracks[tracks.length - 1];
  const extra = Math.max(0, (targetHeight || C02_TRACK_MIN_HEIGHT) - (last.y + last.height));
  if (extra <= 0) return;
  const baseAdd = c02Base1280TrackAdd(tracks);
  const perTrack = Math.floor(extra / tracks.length);
  const isLarge = (targetHeight || 0) > C02_BASE_1280_HEIGHT;
  const byId = {};
  for (const node of nodes) byId[node.id] = node;
  let shift = 0;
  for (let i = 0; i < tracks.length; i += 1) {
    const track = tracks[i];
    const rawAdd = i === tracks.length - 1 ? extra - perTrack * (tracks.length - 1) : perTrack;
    const add = c02SingleTrackAdd(track, rawAdd, isLarge, baseAdd);
    track.y += shift;
    track.height += add;
    for (const id of track.nodeIds) if (byId[id]) byId[id].graphPos.y += shift;
    shift += add;
  }
}

/** 落位：同一角色共享一条横道，列少道少时铺满可见区，道与道不重叠。 */
function c02PlaceNodes(nodes, index, columns, order) {
  const targetBox = c02TargetCanvasBox(nodes);
  const byId = {};
  for (const node of nodes) byId[node.id] = node;
  const xOf = c02AssignColumnX(columns, targetBox.width);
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
  c02StretchTracks(tracks, laidOut, targetBox.height);
  return { nodes: laidOut, tracks };
}

/** 判断两个轴对齐矩形是否相交。 */
function c02BoxOverlap(a, b) {
  return a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
}

/** 收集圆点、折线包围盒、列标题与角色标签的禁入矩形，供节点文字避让。 */
function c02FixedObstacles(nodes, lines, columns, tracks) {
  const boxes = [];
  for (const node of nodes) {
    boxes.push({ l: node.graphPos.x - 14, t: node.graphPos.y - 14, r: node.graphPos.x + 14, b: node.graphPos.y + 14 });
  }
  for (const line of lines) {
    boxes.push({
      l: Math.min(line.from.x, line.to.x) - 2,
      t: Math.min(line.from.y, line.to.y) - 2,
      r: Math.max(line.from.x, line.to.x) + 2,
      b: Math.max(line.from.y, line.to.y) + 2
    });
  }
  for (const col of columns) boxes.push({ l: col.x - 90, t: 6, r: col.x + 90, b: 26 });
  for (const tr of tracks) {
    const mid = tr.y + tr.height / 2;
    boxes.push({ l: 10, t: mid - 10, r: 128, b: mid + 10 });
  }
  return boxes;
}

/** 为单个节点挑出与禁入矩形重叠数最少（优先为 0）的文字坐标与包围盒。 */
function c02PickCardBox(node, obstacles) {
  const h = String(node.cardText || '').length > 10 ? 44 : 30;
  let bestPos = { x: node.graphPos.x, y: node.graphPos.y + 16 };
  let bestBox = { l: bestPos.x - 60, t: bestPos.y, r: bestPos.x + 60, b: bestPos.y + h };
  let bestHits = Infinity;
  for (const off of C02_CARD_OFFSETS) {
    const cx = node.graphPos.x + off.dx;
    const cy = node.graphPos.y + off.dy;
    const box = { l: cx - 60, t: cy, r: cx + 60, b: cy + h };
    let hits = 0;
    for (const ob of obstacles) if (c02BoxOverlap(box, ob)) hits += 1;
    if (hits < bestHits) {
      bestHits = hits;
      bestPos = { x: cx, y: cy };
      bestBox = box;
      if (hits === 0) break;
    }
  }
  return { pos: bestPos, box: bestBox };
}

/** 给全部节点分配无框文字坐标：逐个落入圆点旁空白处，同时避开折线、圆点、标签与已落文字。 */
function c02AssignCardPositions(nodes, lines, columns, tracks) {
  const obstacles = c02FixedObstacles(nodes, lines, columns, tracks);
  for (const node of nodes) {
    const picked = c02PickCardBox(node, obstacles);
    node.cardPos = picked.pos;
    obstacles.push(picked.box);
  }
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

/** 画布宽高按当前可见区与这一集的列、行共同决定；大窗下列距封顶留白，1280 档铺满。 */
function c02CanvasOf(columns, tracks, nodes) {
  const targetBox = c02TargetCanvasBox(nodes);
  let maxX = 0;
  let maxY = 0;
  for (const column of columns) maxX = Math.max(maxX, column.x);
  for (const track of tracks) maxY = Math.max(maxY, track.y + track.height);
  const contentW = maxX + C02_TRACK_RIGHT_MARGIN;
  const contentH = maxY + C02_TRACK_BOTTOM_MARGIN;
  const isLargeWin = targetBox.width > C02_BASE_1280_WIDTH;
  const isTallWin = targetBox.height > C02_BASE_1280_HEIGHT;
  return {
    width: isLargeWin ? contentW : Math.max(targetBox.width, contentW),
    height: isTallWin ? contentH : Math.max(targetBox.height, contentH)
  };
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
  const orderLines = c02ResolveLines(c02StageOrderLines(placed.nodes, index), byId);
  const revisionLines = c02ResolveLines(c02RevisionLines(placed.nodes, index), byId);
  const dependencyLines = c02ResolveLines(dep.lines, byId);
  c02AssignCardPositions(placed.nodes, orderLines.concat(revisionLines, dependencyLines), columns, placed.tracks);
  const contextCount = placed.nodes.filter(/** 数范围外参照。 */ (node) => node.isContext).length;
  return {
    nodes: placed.nodes, columns, tracks: placed.tracks,
    orderLines, revisionLines, dependencyLines,
    notice: c02StageNotice(marked, index), canvas: c02CanvasOf(columns, placed.tracks, marked),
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
