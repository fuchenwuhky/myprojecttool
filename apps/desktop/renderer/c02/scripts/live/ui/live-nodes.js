/**
 * C02 节点版式：节点坐标与连线，供页面注入真实节点时使用。
 */

/** 节点坐标：沿用草案的折线轨道分布，最多 5 个循环使用。 */
function c02NodePos(index) {
  var layout = [[180, 60], [350, 150], [420, 90], [500, 170], [620, 110]];
  var spot = layout[index % layout.length];
  return { x: spot[0], y: spot[1], cardX: spot[0], cardY: spot[1] + 22 };
}

/** 单个真实节点映射成草案节点形状；字段缺失用中性默认值。 */
function c02DraftNode(node, index, names) {
  var period = node.updatedAt ? node.updatedAt.slice(0, 10) : '';
  return {
    id: node.id,
    title: node.name,
    graphPos: c02NodePos(index),
    period: period,
    stageId: node.id,
    stageName: node.name,
    role: node.ownerRoleId || '',
    roleName: names[node.ownerRoleId] || node.ownerRoleId || '未登记',
    roleColor: 'neutral',
    assignee: '未登记',
    model: '未登记',
    appointmentId: '',
    timeline: { planStart: period, planEnd: period, actualStart: period, actualEnd: period, progressPercent: 0 },
    status: index === 0 ? 'in_progress' : 'pending',
    statusLabel: index === 0 ? '进行中' : '未开始',
    timeBucket: index === 0 ? 'current' : 'future',
    isCurrent: index === 0,
    summary: { received: '（未登记）', delivered: '（未登记）', evidenceHash: '' },
    inputs: [],
    outputs: [],
    relatedRecords: [],
    relatedPlanId: ''
  };
}

/** 把真实节点映射成草案节点形状，供折线图/节点树渲染；字段缺失用中性默认值。 */
function c02DraftNodes(nodes, roleNames) {
  var names = roleNames || {};
  return nodes.map(/** 逐节点映射。 */ function map(node, index) {
    return c02DraftNode(node, index, names);
  });
}

/** 按节点顺序生成连线，保证折线图有主干可见。 */
function c02NodeLines(nodes) {
  var lines = [];
  for (var i = 1; i < nodes.length; i += 1) {
    var from = nodes[i - 1].graphPos;
    var to = nodes[i].graphPos;
    var kinds = ['solid', 'future', 'branch'];
    lines.push({ type: kinds[(i - 1) % kinds.length], points: from.x + ',' + from.y + ' ' + to.x + ',' + to.y, label: '' });
  }
  return lines;
}
