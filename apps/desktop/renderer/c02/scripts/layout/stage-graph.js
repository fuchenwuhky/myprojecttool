/**
 * 工序图的关系事实层：把库内阶段事实与任务依赖折成阶段列、同版本链与两类连线。
 * 纯函数，不读数据、不写记录、不碰页面状态；坐标与画布尺寸见 process-layout.js。
 */

/** 库内找不到对应阶段的节点单独成列，明确写「阶段未提供」，不参与连线。 */
const C02_STAGE_UNMATCHED = { id: 'stage-unmatched', name: '阶段未提供' };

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

/** 按 ordinal 归并阶段列：同序号同列，列名取出现最多的一种；并列时按名称排序取第一。 */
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
    id: 'stage-ordinal-' + group.ordinal, ordinal: group.ordinal, name: names[0][0],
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
    id: C02_STAGE_UNMATCHED.id, ordinal: null, name: C02_STAGE_UNMATCHED.name,
    label: C02_STAGE_UNMATCHED.name, cycle: '', cycleId: 'cycle-current',
    period: `共 ${members.length} 项`, status: inProgress ? 'in_progress' : 'pending',
    statusLabel: inProgress ? '进行中' : '未开始',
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

/** 顺序连线：只连同链内 ordinal 相邻的两点，跨任务、跨版本、隔号都不连。 */
function c02OrderLines(nodes, index) {
  const lines = [];
  for (const chain of c02StageChains(nodes, index).values()) {
    for (let i = 1; i < chain.length; i += 1) {
      if (chain[i].ordinal !== chain[i - 1].ordinal + 1) continue;
      lines.push({ kind: '', fromId: chain[i - 1].node.id, toId: chain[i].node.id });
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

/** 阶段提示：未找到阶段的节点数与列内并列名称如实列出，没有异常时计数为 0、列表为空。 */
function c02StageNotice(columns, unmatchedCount) {
  const variants = [];
  for (const column of columns || []) if (column.variant) variants.push(column.variant);
  return { unmatched: unmatchedCount, variants };
}
