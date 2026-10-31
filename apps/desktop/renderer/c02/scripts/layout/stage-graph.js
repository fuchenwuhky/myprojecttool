/**
 * 工序图的关系事实层：把库内阶段事实与任务依赖折成按工作计划步序的列、同任务链与三类连线
 * （同版本相邻阶段、同一阶段的新旧版本、任务依赖）；树列表仍按阶段序号分组。
 * 纯函数，不读数据、不写记录、不碰页面状态；坐标与画布尺寸见 process-layout.js。
 */

/** 库内找不到对应阶段的节点沿用「阶段未提供」，排在末尾且不参与连线。 */
const C02_STAGE_UNMATCHED = { id: 'stage-unmatched', name: '阶段未提供' };

/** 判断节点是否处于进行中（兼容英文 in_progress 与中文「进行中」）。 */
function c02IsInProgress(node) {
  return Boolean(node && (node.status === 'in_progress' || node.status === '进行中'));
}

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

/** 格内堆叠顺序：进行中优先置顶，再按任务名、版本号、阶段序号排，保证同一份数据每次落格一致。 */
function c02CellSortKey(node, index) {
  const active = c02IsInProgress(node) ? '0' : '1';
  const fact = index[node.id];
  if (!fact) return `${active}|~~|${node.id}`;
  const version = String(fact.revisionNumber).padStart(4, '0');
  const ordinal = String(fact.ordinal).padStart(4, '0');
  return `${active}|${fact.taskName}|${version}|${ordinal}|${node.id}`;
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
  const inProgress = members.some(c02IsInProgress);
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
  const inProgress = nodes.some(c02IsInProgress);
  const members = nodes.slice().sort(/** 按节点编号稳定排序。 */ (a, b) => a.id.localeCompare(b.id));
  return {
    id: C02_STAGE_UNMATCHED.id, step: null, ordinal: null, day: '', name: C02_STAGE_UNMATCHED.name,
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

/** 汇总每个任务在阶段事实里出现过的有序去重阶段序号表。 */
function c02TaskOrdinals(facts) {
  const raw = new Map();
  for (const fact of facts || []) {
    if (!fact || !fact.taskId) continue;
    if (!raw.has(fact.taskId)) raw.set(fact.taskId, new Set());
    raw.get(fact.taskId).add(fact.ordinal);
  }
  const sorted = new Map();
  for (const [taskId, set] of raw.entries()) {
    sorted.set(taskId, [...set].sort(/** 按阶段序号升序。 */ (a, b) => a - b));
  }
  return sorted;
}

/** 单轮松弛跨任务依赖：若有任务起始步被推迟则返回 true。 */
function c02RelaxOneRound(starts, ordinals, deps) {
  let changed = false;
  for (const dep of deps) {
    const fromSpan = (ordinals.get(dep.dependsOnTaskId) || [1]).length;
    const nextStart = (starts.get(dep.dependsOnTaskId) || 1) + fromSpan;
    const prevStart = starts.get(dep.taskId) || 1;
    if (nextStart > prevStart) {
      starts.set(dep.taskId, nextStart);
      changed = true;
    }
  }
  return changed;
}

/** 按跨任务依赖表松弛各任务的起始步序：下游任务首步严格晚于被依赖任务末步。 */
function c02RelaxTaskStarts(ordinals, dependencies) {
  const starts = new Map();
  for (const taskId of ordinals.keys()) starts.set(taskId, 1);
  const deps = dependencies || [];
  const limit = starts.size + deps.length + 1;
  for (let round = 0; round < limit; round += 1) {
    if (!c02RelaxOneRound(starts, ordinals, deps)) break;
  }
  return starts;
}

/** 按工作计划阶段序号与任务依赖推算每个阶段节点的计划步序（从 1 开始），不读任何日期字段。 */
function c02PlanStepMap(facts, dependencies) {
  const ordinals = c02TaskOrdinals(facts);
  const starts = c02RelaxTaskStarts(ordinals, dependencies);
  const stepOf = {};
  for (const fact of facts || []) {
    if (!fact || !fact.nodeId) continue;
    const list = ordinals.get(fact.taskId) || [fact.ordinal];
    const offset = Math.max(0, list.indexOf(fact.ordinal));
    stepOf[fact.nodeId] = (starts.get(fact.taskId) || 1) + offset;
  }
  return stepOf;
}

/** 把同一计划步序的一组节点写成工序图列：列名写出步序与高频阶段名，成员按格内顺序排。 */
function c02PlanColumnOf(group, index) {
  const names = [...group.names.entries()].sort(/** 条数降序、名称升序。 */ (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const members = group.nodes.slice().sort(/** 格内稳定排序。 */ (a, b) =>
    c02CellSortKey(a, index).localeCompare(c02CellSortKey(b, index)));
  const inProgress = members.some(c02IsInProgress);
  const stageName = names.length > 0 ? c02StageLabel(names[0][0]) : '';
  return {
    id: 'plan-step-' + group.step, step: group.step, ordinal: group.step, day: '',
    name: names.length > 0 ? names[0][0] : '',
    label: stageName ? `第 ${group.step} 步 · ${stageName}` : `第 ${group.step} 步`,
    cycle: '', cycleId: 'cycle-current', period: `共 ${members.length} 项`,
    status: inProgress ? 'in_progress' : 'pending', statusLabel: inProgress ? '进行中' : '未开始',
    nodeIds: members.map(/** 取节点编号。 */ (node) => node.id),
    variant: names.length > 1 ? { ordinal: group.step, names } : null
  };
}

/** 按工作计划步序归并工序图列：并发同列、先后分列，无阶段事实的节点归入末尾「阶段未提供」列。 */
function c02PlanColumns(nodes, index, stepOf) {
  const groups = new Map();
  const unmatched = [];
  for (const node of nodes) {
    const fact = index[node.id];
    const step = fact && stepOf ? stepOf[node.id] : null;
    if (!fact || !step) {
      unmatched.push(node);
      continue;
    }
    if (!groups.has(step)) groups.set(step, { step, nodes: [], names: new Map() });
    const group = groups.get(step);
    group.nodes.push(node);
    group.names.set(fact.name, (group.names.get(fact.name) || 0) + 1);
  }
  const columns = [...groups.values()].sort(/** 按计划步序升序。 */ (a, b) => a.step - b.step)
    .map(/** 逐列成形。 */ (group) => c02PlanColumnOf(group, index));
  if (unmatched.length > 0) columns.push(c02StageUnmatchedColumn(unmatched));
  return columns;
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
