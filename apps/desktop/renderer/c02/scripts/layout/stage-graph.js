/**
 * 工序图的关系事实层：把库内阶段事实折成按日期次序的列、同任务链与三类连线
 * （同版本相邻阶段、同一阶段的新旧版本、任务依赖）；树列表仍按阶段序号分组。
 * 纯函数，不读数据、不写记录、不碰页面状态；坐标与画布尺寸见 process-layout.js。
 */

/** 库内找不到对应阶段的节点沿用「阶段未提供」，不参与连线。 */
const C02_STAGE_UNMATCHED = { id: 'stage-unmatched', name: '阶段未提供' };

/** 没有登记日期的节点单独成列，排在最后。 */
const C02_UNDATED_COLUMN = { id: 'day-undated', label: '日期未提供' };

/** 按节点编号建阶段事实索引；服务没给的节点不在索引里。 */
function c02StageFactIndex(facts) {
  const index = {};
  for (const fact of facts || []) if (fact && fact.nodeId) index[fact.nodeId] = fact;
  return index;
}

/** 阶段名称的显示文字：去掉「阶段 N ·」这类模板前缀，剩下为空时保留库内原名。 */
function c02StageLabel(name) {
  const text = String(name || '');
  const stripped = text.replace(/^阶段\s*\d+\s*[·:：]\s*/, '').trim();
  return stripped || text;
}

/** 列表头文字：任务名与阶段序号；任务名取不到时照实写未提供，不用阶段名顶替。 */
function c02StageCardText(fact) {
  if (!fact) return '任务名未提供 · 阶段未提供';
  const name = String(fact.taskName || '').trim() || '任务名未提供';
  return `${name} · 阶段 ${fact.ordinal}`;
}

/** 同列内的稳定顺序：先任务、再计划版本、最后节点编号，保证同一份数据每次落格一致。 */
function c02StageNodeKey(node, index) {
  const fact = index[node.id];
  return fact ? `${fact.taskId}|${fact.revisionId}|${node.id}` : `~|~|${node.id}`;
}

/** 格内堆叠顺序：按任务名、版本号、阶段序号排，前后两天的同一任务尽量落在相近子位。 */
function c02CellSortKey(node, index) {
  const fact = index[node.id];
  if (!fact) return `~~|${node.id}`;
  const version = String(fact.revisionNumber).padStart(4, '0');
  const ordinal = String(fact.ordinal).padStart(4, '0');
  return `${fact.taskName}|${version}|${ordinal}|${node.id}`;
}

/** 按 ordinal 归并阶段列（树列表沿用）：同序号同列，列名取出现最多的一种；并列时按名称排序取第一。 */
function c02StageColumns(nodes, index) {
  const groups = new Map();
  for (const node of nodes) {
    const fact = index[node.id];
    if (!fact) continue;
    if (!groups.has(fact.ordinal)) groups.set(fact.ordinal, { ordinal: fact.ordinal, nodes: [], names: new Map() });
    const group = groups.get(fact.ordinal);
    group.nodes.push(node);
    group.names.set(fact.name, (group.names.get(fact.name) || 0) + 1);
  }
  return [...groups.values()].sort(/** 按 ordinal 升序。 */ (a, b) => a.ordinal - b.ordinal)
    .map(/** 逐列成形。 */ (group) => c02StageColumnOf(group, index));
}

/** 把一组同序号节点写成阶段列：编号用库内 ordinal 原值，成员按稳定顺序排。 */
function c02StageColumnOf(group, index) {
  const names = [...group.names.entries()].sort(/** 条数降序、名称升序。 */ (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const members = group.nodes.slice().sort(/** 同列内稳定排序。 */ (a, b) =>
    c02StageNodeKey(a, index).localeCompare(c02StageNodeKey(b, index)));
  const inProgress = members.some(/** 找进行中节点。 */ (node) => node.status === 'in_progress');
  return {
    id: 'stage-ordinal-' + group.ordinal, ordinal: group.ordinal, day: '', name: names[0][0],
    label: c02StageLabel(names[0][0]), cycle: '', cycleId: 'cycle-current',
    period: `共 ${members.length} 项`, status: inProgress ? 'in_progress' : 'pending',
    statusLabel: inProgress ? '进行中' : '未开始',
    nodeIds: members.map(/** 取节点编号。 */ (node) => node.id),
    variant: names.length > 1 ? { ordinal: group.ordinal, names } : null
  };
}

/** 库内没有对应阶段的节点列：名称照实写「阶段未提供」，不参与任何连线。 */
function c02StageUnmatchedColumn(nodes) {
  const inProgress = nodes.some(/** 找进行中节点。 */ (node) => node.status === 'in_progress');
  const members = nodes.slice().sort(/** 按节点编号稳定排序。 */ (a, b) => a.id.localeCompare(b.id));
  return {
    id: C02_STAGE_UNMATCHED.id, ordinal: null, day: '', name: C02_STAGE_UNMATCHED.name,
    label: C02_STAGE_UNMATCHED.name, cycle: '', cycleId: 'cycle-current',
    period: `共 ${members.length} 项`, status: inProgress ? 'in_progress' : 'pending',
    statusLabel: inProgress ? '进行中' : '未开始',
    nodeIds: members.map(/** 取节点编号。 */ (node) => node.id), variant: null
  };
}

/** 树列表用的阶段分组：有阶段事实的按序号成列，没有的并入「阶段未提供」列。 */
function c02ListStageColumns(nodes, facts) {
  const index = c02StageFactIndex(facts);
  const columns = c02StageColumns(nodes, index);
  const unmatched = nodes.filter(/** 挑出库内没有对应阶段的节点。 */ (node) => !index[node.id]);
  if (unmatched.length > 0) columns.push(c02StageUnmatchedColumn(unmatched));
  return columns;
}

/** 日期列文字：MM-DD 加星期；不是合法日期时原样写，空日期写「日期未提供」。 */
function c02DayLabel(day) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  if (!match) return C02_UNDATED_COLUMN.label;
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T12:00:00`);
  if (Number.isNaN(date.getTime())) return day;
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
  return `${match[2]}-${match[3]} ${weekday}`;
}

/** 列编号：有日期用 day-YYYY-MM-DD，没有日期用固定的未提供列。 */
function c02DayColumnIdOf(day) {
  return day ? 'day-' + day : C02_UNDATED_COLUMN.id;
}

/** 按日期归并列：每个有节点的日期一列、升序，未提供日期排在最后；空日期不补列。 */
function c02DayColumns(nodes, index) {
  const groups = new Map();
  for (const node of nodes) {
    const day = String(node.period || '');
    const id = c02DayColumnIdOf(day);
    if (!groups.has(id)) groups.set(id, { id, day, nodes: [] });
    groups.get(id).nodes.push(node);
  }
  return [...groups.values()].sort(/** 日期升序，未提供日期排最后。 */ (a, b) =>
    a.day && b.day ? (a.day < b.day ? -1 : a.day > b.day ? 1 : 0) : a.day ? -1 : b.day ? 1 : 0)
    .map(/** 逐列成形。 */ (group) => c02DayColumnOf(group, index));
}

/** 把一组同一天的节点写成列：列名是日期加星期，成员按格内顺序排，条数照实写。 */
function c02DayColumnOf(group, index) {
  const members = group.nodes.slice().sort(/** 格内稳定排序。 */ (a, b) =>
    c02CellSortKey(a, index).localeCompare(c02CellSortKey(b, index)));
  const inProgress = members.some(/** 找进行中节点。 */ (node) => node.status === 'in_progress');
  return {
    id: group.id, ordinal: null, day: group.day, name: '', label: c02DayLabel(group.day),
    cycle: '', cycleId: 'cycle-current', period: `共 ${members.length} 项`,
    status: inProgress ? 'in_progress' : 'pending', statusLabel: inProgress ? '进行中' : '未开始',
    nodeIds: members.map(/** 取节点编号。 */ (node) => node.id), variant: null
  };
}

/** 同一任务、同一计划版本内的节点链：跨任务、跨版本一律分开，链内按 ordinal 升序。 */
function c02StageChains(nodes, index) {
  const chains = new Map();
  for (const node of nodes) {
    const fact = index[node.id];
    if (!fact) continue;
    const key = fact.taskId + '|' + fact.revisionId;
    if (!chains.has(key)) chains.set(key, []);
    chains.get(key).push({ ordinal: fact.ordinal, node });
  }
  for (const list of chains.values()) list.sort(/** 按 ordinal 升序。 */ (a, b) => a.ordinal - b.ordinal);
  return chains;
}

/** 阶段顺序线：只连同链内 ordinal 相邻的两点，跨任务、跨版本、隔号都不连。 */
function c02StageOrderLines(nodes, index) {
  const lines = [];
  for (const chain of c02StageChains(nodes, index).values()) {
    for (let i = 1; i < chain.length; i += 1) {
      if (chain[i].ordinal !== chain[i - 1].ordinal + 1) continue;
      lines.push({ kind: 'stage', fromId: chain[i - 1].node.id, toId: chain[i].node.id });
    }
  }
  return lines;
}

/** 同任务同阶段序号按计划版本分组，版本号升序、同号按版本编号；供修订自连线与范围外参照共用。 */
function c02RevisionGroups(nodes, index) {
  const groups = new Map();
  for (const node of nodes) {
    const fact = index[node.id];
    if (!fact) continue;
    const key = fact.taskId + '|' + fact.ordinal;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ revisionNumber: fact.revisionNumber, revisionId: fact.revisionId, node });
  }
  for (const group of groups.values()) {
    group.sort(/** 版本号升序，同号按版本编号。 */ (a, b) =>
      a.revisionNumber - b.revisionNumber || (a.revisionId < b.revisionId ? -1 : a.revisionId > b.revisionId ? 1 : 0));
  }
  return groups;
}

/** 修订自连线：同一任务同一阶段序号，按版本号相邻的旧→新各连一条；跨任务同号不连。 */
function c02RevisionLines(nodes, index) {
  const lines = [];
  for (const group of c02RevisionGroups(nodes, index).values()) {
    for (let i = 1; i < group.length; i += 1) {
      if (group[i].revisionId === group[i - 1].revisionId) continue;
      lines.push({ kind: 'revision', fromId: group[i - 1].node.id, toId: group[i].node.id });
    }
  }
  return lines;
}

/** 判断某任务的最新计划版本是否应替换已记下的版本：版本号大者优先，同号按版本编号定序。 */
function c02StageNewerFact(fact, current) {
  return fact.revisionNumber > current.revisionNumber
    || (fact.revisionNumber === current.revisionNumber && fact.revisionId > current.revisionId);
}

/** 更新一条链的首末阶段：序号更小或更大时替换，其余不动。 */
function c02StageExtendChain(current, fact) {
  if (fact.ordinal < current.first.ordinal) current.first = fact;
  if (fact.ordinal > current.last.ordinal) current.last = fact;
}

/** 每个任务取最新计划版本的首末阶段节点；口径是库内事实，不是当前筛选出来的那一集。 */
function c02TaskEndpoints(facts) {
  const endpoints = new Map();
  for (const fact of facts || []) {
    const current = endpoints.get(fact.taskId);
    if (!current) {
      endpoints.set(fact.taskId, { revisionId: fact.revisionId, revisionNumber: fact.revisionNumber,
        first: fact, last: fact });
      continue;
    }
    if (c02StageNewerFact(fact, current)) {
      endpoints.set(fact.taskId, { revisionId: fact.revisionId, revisionNumber: fact.revisionNumber,
        first: fact, last: fact });
    } else if (fact.revisionId === current.revisionId) {
      c02StageExtendChain(current, fact);
    }
  }
  return endpoints;
}

/** 任务依赖线：被依赖任务末阶段节点 → 本任务首阶段节点；任一端不在范围内就只计未连线。 */
function c02DependencyLines(dependencies, endpoints, visibleById) {
  const lines = [];
  let unconnected = 0;
  for (const dependency of dependencies || []) {
    const from = endpoints.get(dependency.dependsOnTaskId);
    const to = endpoints.get(dependency.taskId);
    const drawable = from && to && visibleById[from.last.nodeId] && visibleById[to.first.nodeId];
    if (!drawable) {
      unconnected += 1;
      continue;
    }
    lines.push({ kind: 'dependency', fromId: from.last.nodeId, toId: to.first.nodeId });
  }
  return { lines, total: (dependencies || []).length, unconnected };
}

/** 阶段提示：未找到阶段事实的节点数如实计数；范围外参照数由布局单独记录。 */
function c02StageNotice(nodes, index) {
  let unmatched = 0;
  for (const node of nodes) if (!index[node.id]) unmatched += 1;
  return { unmatched };
}
