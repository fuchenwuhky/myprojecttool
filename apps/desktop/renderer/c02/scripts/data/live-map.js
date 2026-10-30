/**
 * C02 真实数据映射：把服务返回的项目、节点、记录、文档、成员等
 * 映射为页面视图模型行；服务没有的字段留空，由页面按未提供显示。
 */

/** 取 ISO 时间戳的日期部分；无值返回空串。 */
function c02DateOf(value) {
  return /^\d{4}-\d{2}-\d{2}/.test(String(value || '')) ? String(value).slice(0, 10) : '';
}

/** 取文字值；字段缺失或为空时返回兜底文字，不把 null 当内容。 */
function c02TextOf(value, fallback) {
  return typeof value === 'string' && value ? value : fallback;
}

/** 取路径最后一段；空路径返回空串。 */
function c02BaseName(path) {
  return String(path || '').split('/').pop() || '';
}

/** 把服务节点映射为页面节点；阶段与坐标由库内阶段事实在布局时写入，这里不预设。 */
function c02MapNode(node, roleName, assignee) {
  return {
    id: node.id,
    title: node.name || node.id,
    stageId: null,
    stageName: '阶段未提供',
    stageOrdinal: null,
    role: node.ownerRoleId || 'unassigned',
    roleName: roleName || '未分配',
    roleColor: 'frontend',
    assignee: assignee || '',
    model: '',
    appointmentId: node.ownerRoleId || '',
    timeline: { planStart: '', planEnd: '', actualStart: '', actualEnd: '', progressPercent: 0 },
    status: node.status || 'pending',
    period: '',
    timeBucket: 'present',
    isCurrent: false,
    summary: { received: '', delivered: '', evidenceHash: '' },
    inputs: [], outputs: [], relatedRecords: [], relatedPlanId: '',
    hasEvidence: Boolean(node.hasEvidence),
    updatedAt: node.updatedAt || '',
    graphPos: { x: 120, y: 120 }
  };
}

/** 为节点列表补角色名与负责人，并标出当前焦点节点；阶段与坐标留给阶段布局。 */
function c02MapNodes(tree, roles, assignments) {
  const nodes = ((tree && tree.nodes) || []).map(/** 逐节点映射。 */ (node) => {
    const role = roles.find(/** 按角色编号匹配。 */ (r) => r.id === node.ownerRoleId);
    const assignee = assignments.find(/** 找该角色在职任职。 */ (a) => {
      const row = a.assignment ? a.assignment : a;
      return row.roleId === node.ownerRoleId && row.endedAt === null;
    });
    const actor = assignee ? (assignee.actor || {}) : {};
    return c02MapNode(node, role ? role.name : '', actor.displayName || '');
  });
  const focus = nodes.find(/** 优先进行中节点。 */ (n) => n.status === 'in_progress') || nodes[0] || null;
  if (focus) focus.isCurrent = true;
  return nodes;
}

/** 阶段列的落格规则：每列最多 10 行，限制画布高度；列距与行距沿用原有视觉尺度。 */
const C02_STAGE_ROWS = 10;
const C02_STAGE_COL_GAP = 260;
const C02_STAGE_ROW_GAP = 90;
const C02_STAGE_ORIGIN_X = 120;
const C02_STAGE_ORIGIN_Y = 120;

/** 库内找不到对应阶段的节点单独成列，明确写「阶段未提供」，不参与连线。 */
const C02_STAGE_UNMATCHED = { id: 'stage-unmatched', name: '阶段未提供' };

/** 按节点编号建阶段事实索引；服务没给的节点不在索引里。 */
function c02StageFactIndex(facts) {
  const index = {};
  for (const fact of facts || []) if (fact && fact.nodeId) index[fact.nodeId] = fact;
  return index;
}

/** 同一计划版本内的节点链：任务与计划版本都相同才成链，跨任务、跨版本一律分开。 */
function c02StageChains(nodes, index) {
  const chains = new Map();
  for (const node of nodes) {
    const fact = index[node.id];
    if (!fact) continue;
    const key = fact.taskId + '|' + fact.revisionId;
    if (!chains.has(key)) chains.set(key, new Map());
    chains.get(key).set(fact.ordinal, node);
  }
  return [...chains.values()];
}

/** 按 ordinal 归并阶段列：每列记下节点，以及该列出现过的名称与条数。 */
function c02StageGroups(nodes, index) {
  const groups = new Map();
  for (const node of nodes) {
    const fact = index[node.id];
    if (!fact) continue;
    if (!groups.has(fact.ordinal)) groups.set(fact.ordinal, { ordinal: fact.ordinal, nodes: [], names: new Map() });
    const group = groups.get(fact.ordinal);
    group.nodes.push(node);
    group.names.set(fact.name, (group.names.get(fact.name) || 0) + 1);
  }
  return [...groups.values()].sort(/** 按 ordinal 升序。 */ (a, b) => a.ordinal - b.ordinal);
}

/** 取阶段列名：出现最多的一种；并列时按名称排序取第一，结果不随输入顺序抖动。 */
function c02StageColumnName(names) {
  const ordered = [...names.entries()].sort(/** 条数降序，名称升序。 */ (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return ordered.length > 0 ? ordered[0][0] : C02_STAGE_UNMATCHED.name;
}

/** 给一列节点落坐标并返回占用的子列数：每列 10 行，满了向右开子列，坐标互不重复。 */
function c02PlaceStageNodes(nodes, offset) {
  let used = 1;
  for (const [position, node] of nodes.entries()) {
    const sub = Math.floor(position / C02_STAGE_ROWS);
    used = Math.max(used, sub + 1);
    node.graphPos = { x: C02_STAGE_ORIGIN_X + (offset + sub) * C02_STAGE_COL_GAP,
      y: C02_STAGE_ORIGIN_Y + (position % C02_STAGE_ROWS) * C02_STAGE_ROW_GAP };
  }
  return used;
}

/** 一列在页面上的形状：编号、名称、周期、状态与包含的节点。 */
function c02StageColumn(id, name, nodes, ordinal) {
  const inProgress = nodes.some(/** 找进行中节点。 */ (node) => node.status === 'in_progress');
  return {
    id, name, stageOrdinal: ordinal, cycle: '', cycleId: 'cycle-current',
    period: `共 ${nodes.length} 项`, status: inProgress ? 'in_progress' : 'pending',
    statusLabel: inProgress ? '进行中' : '未开始',
    nodeIds: nodes.map(/** 取节点编号。 */ (node) => node.id)
  };
}

/** 同一列内按任务与计划版本排序，保证同一份数据每次落格一致。 */
function c02SortStageNodes(nodes, index) {
  return nodes.slice().sort(/** 任务与版本升序，再按节点编号。 */ (a, b) => {
    const left = index[a.id].taskId + index[a.id].revisionId;
    const right = index[b.id].taskId + index[b.id].revisionId;
    return left.localeCompare(right) || a.id.localeCompare(b.id);
  });
}

/** 顺序连线：只连同任务同一计划版本内 ordinal 相邻的两点，跨任务、跨版本、隔号都不连。 */
function c02StageLines(nodes, index) {
  const lines = [];
  for (const chain of c02StageChains(nodes, index)) {
    for (const [ordinal, from] of chain) {
      const to = chain.get(ordinal + 1);
      if (!to) continue;
      lines.push({ type: 'solid', points: `${from.graphPos.x},${from.graphPos.y} ${to.graphPos.x},${to.graphPos.y}` });
    }
  }
  return lines;
}

/** 阶段提示：列内名称并列与未找到阶段的节点数如实列出，没有异常时为空。 */
function c02StageNotice(groups, unmatched) {
  const variants = [];
  for (const group of groups) {
    if (group.names.size < 2) continue;
    variants.push({ ordinal: group.ordinal,
      names: [...group.names.entries()].sort(/** 条数降序。 */ (a, b) => b[1] - a[1]) });
  }
  return { unmatched: unmatched.length, variants };
}

/** 把节点阶段写成真值：库内有对应阶段就用它的编号与名称，没有就写「阶段未提供」。 */
function c02ApplyNodeStage(node, fact) {
  node.stageId = fact ? 'stage-ordinal-' + fact.ordinal : C02_STAGE_UNMATCHED.id;
  node.stageName = fact ? fact.name : C02_STAGE_UNMATCHED.name;
  node.stageOrdinal = fact ? fact.ordinal : null;
}

/** 生成阶段列、顺序连线与提示；阶段事实只读用于呈现，不写回任何记录。 */
function c02StageLayout(nodes, facts) {
  const index = c02StageFactIndex(facts);
  const groups = c02StageGroups(nodes, index);
  const unmatched = nodes.filter(/** 挑出库内没有对应阶段的节点。 */ (node) => !index[node.id]);
  const columns = [];
  let offset = 0;
  for (const group of groups) {
    const members = c02SortStageNodes(group.nodes, index);
    offset += c02PlaceStageNodes(members, offset);
    const id = 'stage-ordinal-' + group.ordinal;
    columns.push(c02StageColumn(id, c02StageColumnName(group.names), members, group.ordinal));
  }
  if (unmatched.length > 0) {
    offset += c02PlaceStageNodes(unmatched, offset);
    columns.push(c02StageColumn(C02_STAGE_UNMATCHED.id, C02_STAGE_UNMATCHED.name, unmatched, null));
  }
  for (const node of nodes) c02ApplyNodeStage(node, index[node.id]);
  return { stages: columns, graphLines: c02StageLines(nodes, index), notice: c02StageNotice(groups, unmatched) };
}

/** 把节点与阶段事实写回项目行：节点、阶段列、顺序连线、提示与当前周期一次成形。 */
function c02ApplyStageRows(row, nodes, tree) {
  const layout = c02StageLayout(nodes, tree && Array.isArray(tree.stages) ? tree.stages : []);
  row.nodes = nodes;
  row.stages = layout.stages;
  row.graphLines = layout.graphLines;
  row.stageNotice = layout.notice;
  row.cycles = [{ id: 'cycle-current', name: row.currentCycle, period: '', status: 'in_progress',
    statusLabel: '进行中', stageIds: layout.stages.map(/** 取阶段编号。 */ (column) => column.id) }];
}

/** 把观察摘要映射为原始事实记录行。 */
function c02MapRecord(item) {
  const status = item.pendingReview ? 'pending' : 'confirmed';
  return {
    id: item.id,
    type: c02TextOf(item.kind, 'record'),
    content: c02TextOf(item.summary, ''),
    displaySummary: c02TextOf(item.summary, ''),
    tool: c02TextOf(item.sourceId, '未提供来源'),
    session: c02TextOf(item.sessionRef, '未提供会话'),
    occurredAt: c02TextOf(item.occurredAt, ''),
    receivedAt: c02TextOf(item.receivedAt, ''),
    status: status,
    associatedNode: c02TextOf(item.attributedTaskId, ''),
    stageName: c02TextOf(item.attributedStageName, ''),
    bindingId: c02TextOf(item.bindingId, '')
  };
}

/** 从文件名取出文档编号（前缀 + 日期 + 序号），取不到时退回去掉扩展名的文件名。 */
function c02DocNumber(base) {
  const stem = base.replace(/\.(md|txt|json|log)$/i, '');
  const match = stem.match(/^([A-Z]{2,4})-(\d+)(?:-(\d+))?/);
  if (!match) return stem;
  return match[3] ? `${match[1]}-${match[2]}-${match[3]}` : `${match[1]}-${match[2]}`;
}

/** 文档版本显示文字：保存版本用修订号，没有保存版本时用文件名里的 vX.Y 标注，两者都没有才写明未登记。 */
function c02PlanVersionText(version, base) {
  if (version) return 'r' + version.revision;
  const marked = String(base || '').match(/-v(\d+(?:\.\d+)*)\.(?:md|txt)$/i);
  return marked ? `文件名 v${marked[1]}` : '未登记版本';
}

/** 文档状态标签：已批准、未登记版本或编制中草案。 */
function c02PlanStatusLabel(status) {
  if (status === 'approved') return '已批准定稿';
  if (status === null) return '未登记版本';
  return '编制中草案';
}

/** 把文档条目映射为档案馆文档行；正文与可编辑性由读取结果补全，不在这里猜。 */
function c02MapPlan(item) {
  const base = c02BaseName(item.path);
  const version = item.version || null;
  const status = version ? version.status : null;
  return {
    id: item.path,
    number: c02DocNumber(base),
    title: item.title || base,
    version: c02PlanVersionText(version, base),
    date: c02DateOf(item.updatedAt),
    status: status || 'unversioned',
    statusLabel: c02PlanStatusLabel(status),
    coveredStages: '',
    nodeCount: 0,
    author: '',
    contentMarkdown: '',
    editable: status === 'approved' ? false : undefined,
    docSha256: item.sha256 || '',
    bytes: item.bytes || 0
  };
}

/** 按扩展名判定证据类型；只分不支持的与可预览的两类，不猜内容。 */
const C02_ARTIFACT_KINDS = {
  md: 'Markdown 文档', txt: '纯文本', log: '日志', json: 'JSON 数据',
  png: 'PNG 图片', jpg: 'JPEG 图片', jpeg: 'JPEG 图片', webp: 'WebP 图片'
};

/** 取小写扩展名；无扩展名返回空串。 */
function c02ExtOf(path) {
  const match = String(path || '').toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

/** 证据类型文字：按扩展名给出真实类型，未列出的写扩展名原文。 */
function c02ArtifactKind(path) {
  const ext = c02ExtOf(path);
  if (C02_ARTIFACT_KINDS[ext]) return C02_ARTIFACT_KINDS[ext];
  return ext ? `其它格式 (.${ext})` : '无扩展名';
}

/** 字节数显示：小于 1 KiB 用字节，其余按 KiB/MiB 一位小数。 */
function c02SizeText(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size < 0) return '未提供大小';
  if (size < 1024) return `${size} 字节`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KiB`;
  return `${(size / 1024 / 1024).toFixed(1)} MiB`;
}

/** 证据版本关联文字：按保存版本与磁盘哈希是否一致说明关联、过期或未关联。 */
function c02ArtifactVersionText(version) {
  if (!version) return '未关联保存版本';
  if (version.matchesDisk === false) return `关联版本 r${version.revision}（已过期）`;
  return `关联版本 r${version.revision}（${version.status === 'approved' ? '已批准' : '草稿'}）`;
}

/** 把证据或交付物条目映射为成品与证据行；哈希与类型都取服务与扩展名的真实值。 */
function c02MapArtifact(item, typeName) {
  const ext = c02ExtOf(item.path || '');
  const sha = item.sha256 || '';
  const date = c02DateOf(item.updatedAt);
  return {
    id: item.path,
    title: c02BaseName(item.path) || String(item.path || ''),
    type: ext || 'unknown',
    typeName: typeName,
    typeLabel: c02ArtifactKind(item.path),
    category: typeName,
    path: item.path || '',
    size: item.bytes || 0,
    sizeText: c02SizeText(item.bytes),
    date: date,
    createdAt: date,
    author: '',
    sha256: sha,
    sha: sha,
    versionText: c02ArtifactVersionText(item.version || null),
    previewable: ext in C02_ARTIFACT_KINDS,
    stage: '',
    nodeId: item.nodeId || '',
    nodeTitle: '',
    previewContent: null
  };
}

/** 把提交记录映射为 Git 提交行；父关系只认服务给的值，缺字段写 null 表示未知，不用空数组冒充根提交。 */
function c02MapCommit(commit, branch) {
  return {
    hash: String(commit.hash || '').slice(0, 7),
    fullHash: commit.hash || '',
    author: commit.author || '',
    date: c02DateOf(commit.committedAt),
    committedAt: commit.committedAt || '',
    message: commit.subject || '',
    branch: branch || '',
    parents: Array.isArray(commit.parents) ? commit.parents.map(/** 原样保留完整编号。 */ (hash) => String(hash)) : null,
    parentRelation: ''
  };
}

/** 拆出任职载荷：兼容 {assignment, role, actor} 与纯任职行两种返回。 */
function c02AssignmentRow(item) {
  return item.assignment ? item.assignment : item;
}

/** 把一条仍生效的任职映射为在岗成员卡片；来源未给的字段写明未提供。 */
function c02ActiveRoleOf(item, row) {
  const role = item.role || {};
  const actor = item.actor || {};
  return {
    id: row.id,
    roleName: c02TextOf(role.name, '未命名角色'),
    roleType: '',
    assignee: c02TextOf(actor.displayName, '未命名'),
    model: c02TextOf(actor.model, '未提供'),
    scope: row.scope || role.description || '',
    lastHeartbeat: c02DateOf(row.startsAt),
    currentNode: c02TextOf(row.taskId, ''),
    currentNodeTitle: '',
    status: 'online',
    statusText: '在岗',
    reportStatus: 'reported',
    reportStatusText: '已登记在岗',
    startDate: c02DateOf(row.startsAt)
  };
}

/** 把仍生效的任职记录映射为在岗成员卡片列表。 */
function c02MapActiveRoles(assignments) {
  const active = [];
  for (const item of assignments || []) {
    const row = c02AssignmentRow(item);
    if (row.endedAt === null) active.push(c02ActiveRoleOf(item, row));
  }
  return active;
}

/** 把角色列表映射为登记新任职时的角色选项。 */
function c02MapRoleOptions(rolePage) {
  const roles = (rolePage && rolePage.items) || [];
  return roles.map(/** 逐角色取编号与名称。 */ (role) => ({ id: role.id, name: role.name }));
}

/** 把一条已结束任职映射为历史条目；结束时间优先 endedAt，其次计划 endsAt。 */
function c02MemberHistoryOf(item, row) {
  const role = item.role || {};
  const actor = item.actor || {};
  const started = c02DateOf(row.startsAt) || '?';
  const ended = c02DateOf(row.endedAt || row.endsAt) || '?';
  return {
    id: row.id,
    roleName: c02TextOf(role.name, ''),
    assignee: c02TextOf(actor.displayName, ''),
    model: c02TextOf(actor.model, ''),
    period: started + ' ~ ' + ended,
    reason: c02TextOf(row.endReason, ''),
    completedNodes: []
  };
}

/** 把已结束任职映射为成员历史条目。 */
function c02MapMemberHistory(assignments) {
  const history = [];
  for (const item of assignments || []) {
    const row = c02AssignmentRow(item);
    if (row.endedAt === null && row.endsAt === null) continue;
    history.push(c02MemberHistoryOf(item, row));
  }
  return history;
}

/** 四类记录条数映射：任职编号 → 开工/交付/观察/核对条数与最近时间；缺行按 0 计。 */
function c02MapActivityIndex(activity) {
  const index = {};
  for (const row of (activity && activity.items) || []) index[row.assignmentId] = row;
  return index;
}

/** 把四类条数补到成员卡与任职历史上；服务没给该任职就按 0 计，不猜。 */
function c02AttachActivity(rows, index) {
  for (const row of rows) {
    const found = index[row.id];
    row.activity = {
      startReports: found ? found.startReports : 0,
      deliveries: found ? found.deliveries : 0,
      identityChecks: found ? found.identityChecks : 0,
      observations: found ? found.observations : 0,
      lastActivityAt: found ? found.lastActivityAt : null
    };
  }
  return rows;
}

/** 服务问题状态的中文标签；未列出的状态原样显示，不猜测。 */
const C02_QUESTION_STATUS_LABELS = {
  open: '待处理', answered: '已答复', received: '已回传', acknowledged: '已收到',
  'in-progress': '执行中', 'result-succeeded': '结果已声明·成功', 'result-failed': '结果已声明·失败',
  'result-unknown': '结果未知', expired: '已过期', revoked: '已撤回'
};

/** 问答状态文字：未列入中文表的状态原样显示，不猜测。 */
function c02QuestionStatusLabel(status) {
  return C02_QUESTION_STATUS_LABELS[status] || String(status || '状态未登记');
}

/** 把问答条目映射为消息与业务问答行；答复与回执随详情读取，列表阶段不补答复。 */
function c02MapQuestion(item) {
  const open = item.status === 'open';
  return {
    id: item.id,
    kind: 'question',
    status: open ? 'pending' : 'closed',
    statusLabel: c02QuestionStatusLabel(item.status),
    role: '',
    roleName: c02TextOf(item.sourceId, ''),
    nodeId: c02TextOf(item.nodeId, ''),
    taskId: c02TextOf(item.taskId, ''),
    title: c02TextOf(item.question, ''),
    action: c02TextOf(item.action, ''),
    impact: c02TextOf(item.impact, ''),
    suggestion: c02TextOf(item.suggestion, ''),
    replyBody: '',
    decision: '',
    decisionEffective: null,
    date: c02DateOf(item.createdAt),
    serviceStatus: item.status,
    objectVersion: c02TextOf(item.objectVersion, ''),
    revision: item.revision
  };
}

/** 把目录扫描结果映射为设置页目录模板检查表。 */
function c02MapDirectoryRows(scan) {
  const checks = (scan && scan.checks) || [];
  return checks.map(/** 逐检查映射。 */ (check) => ({
    path: check.itemRef || '',
    desc: check.label || '',
    status: check.category === 'succeeded' ? 'valid' : check.category === 'missing' ? 'missing' : 'pending',
    notice: check.reason || ''
  }));
}
