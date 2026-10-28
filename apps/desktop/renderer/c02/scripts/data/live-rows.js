/**
 * C02 项目行存储：按真实服务数据组装页面视图模型；
 * 每个项目一张卡片行，当前项目补全全部切片，失败切片留空不改造。
 */

/** 项目视图模型存储：项目 id → 行对象；展示顺序与登记顺序一致。 */
window.PROJECT_ROWS = {};
window.LIVE_ORDER = [];

/** 问答详情的状态文字：服务状态未列入中文表时原样显示。 */
function c02QuestionLabel(status) {
  return C02_QUESTION_STATUS_LABELS[status] || String(status);
}

/** 取答复正文；没有答复内容返回空串，不补默认文字。 */
function c02ReplyBodyOf(decision) {
  return decision && decision.content ? decision.content : '';
}

/** 取答复动作；没有动作返回空串。 */
function c02DecisionActionOf(decision) {
  return decision && decision.action ? decision.action : '';
}

/** 取答复是否生效；没有答复返回 null，不把未答复写成已生效。 */
function c02DecisionEffectiveOf(decision) {
  return decision ? decision.effective !== false : null;
}

/** 项目行存储与切片刷新入口。 */
const LiveRows = {

  /** 造一张仅有卡片信息的行；切片字段留空，待当前项目刷新补全。 */
  cardRow(item) {
    const name = item.name || item.id;
    return {
      id: item.id, name, shortName: name, rootPath: item.rootPath || '',
      repository: '', defaultBranch: '',
      currentCycle: '未登记周期', cycleStructure: '', currentStage: '',
      lastOpened: c02DateOf(item.createdAt), status: item.isCurrent ? 'active' : 'idle',
      collectorStatus: { connected: false, pluginVersion: '未提供', port: 0, latencyMs: 0, lastHeartbeat: '' },
      directoryCompliance: { status: 'unknown', scannedPaths: 0, validPaths: 0, pendingPaths: 0, noticeMessage: '尚未扫描' },
      cycles: [], stages: [], nodes: [], graphLines: [],
      plans: [], artifacts: [], gitCommits: [], rawRecords: [],
      members: { activeRoles: [], history: [] },
      pendingCount: 0,
      slicesLoaded: false, slicesLoading: false, recordsLoaded: false,
      nodeDetails: {}, planDocs: {}, questionDetails: {},
      settings: {
        project: { name, directory: item.rootPath || '', gitRepo: '', currentCycle: '未登记周期', cycleStructure: '' },
        collector: { dshPlugin: '未提供', port: 0, serverPid: 0, mode: '未提供', autoRetry: '未提供' },
        directoryTemplate: { standardTree: [], configurableNote: '按 .c01 目录规范登记' }
      }
    };
  },

  /** 用登记列表重建存储；当前项目排第一，其余保持登记顺序。 */
  buildAll(items) {
    PROJECT_ROWS = {};
    LIVE_ORDER = [];
    const ordered = items.slice();
    const current = ordered.find(/** 找当前项目。 */ (item) => item.isCurrent === true) || ordered[0];
    const rest = ordered.filter(/** 排除当前项目。 */ (item) => item.id !== current.id);
    for (const item of [current].concat(rest)) {
      PROJECT_ROWS[item.id] = LiveRows.cardRow(item);
      LIVE_ORDER.push(item.id);
    }
  },

  /** 取当前项目 id；存储为空返回 null。 */
  currentId() {
    return LIVE_ORDER.length > 0 ? LIVE_ORDER[0] : null;
  },

  /** 取项目行；缺行返回 null，调用方自行按空态处理。 */
  rowOf(projectId) {
    return PROJECT_ROWS[projectId] || null;
  },

  /** 安全调用一个桥方法并解包；成功清除旧失败记录，失败返回 fallback 并记录原因。 */
  async slice(name, fallback, call) {
    try {
      const result = await call();
      if (window.__c02SliceErrors) delete window.__c02SliceErrors[name];
      return result;
    } catch (error) {
      window.__c02SliceErrors = window.__c02SliceErrors || {};
      window.__c02SliceErrors[name] = String(error.message || error);
      return fallback;
    }
  },

  /** 读取单个切片的统一入口；桥不可用直接返回 fallback。 */
  async fetchSlice(name, fallback, invoke) {
    const bridge = c02Bridge();
    if (!bridge) return fallback;
    return LiveRows.slice(name, fallback, invoke);
  },

  /** 读取卡片级字段：周期与服务状态；启动首屏只调这一项，不取全部切片。 */
  async refreshCard() {
    const projectId = AppState.currentProjectId || LiveRows.currentId();
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    if (!bridge) return;
    const snapshot = await LiveRows.fetchSlice('snapshot', null, /** 读项目快照以取周期。 */ async () => c02Unwrap(await bridge.readProject()));
    if (snapshot && snapshot.cycles && snapshot.cycles.length > 0) {
      const label = snapshot.cycles[snapshot.cycles.length - 1].label;
      row.currentCycle = label;
      row.settings.project.currentCycle = label;
      row.settings.project.cycleStructure = label;
    }
    const status = await LiveRows.fetchSlice('status', null, /** 读服务运行状态。 */ async () => c02Unwrap(await bridge.getStatus()));
    if (status) {
      row.collectorStatus.connected = true;
      row.collectorStatus.lastHeartbeat = status.receivedAt || '';
      row.settings.collector.serverPid = status.servicePid || 0;
    }
  },

  /** 补全当前项目全部切片；逐切片独立容错，互不阻塞。 */
  async refreshCurrent() {
    const projectId = AppState.currentProjectId || LiveRows.currentId();
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    if (!bridge) return;
    await Promise.all([
      LiveRows.refreshNodes(),
      LiveRows.refreshRecords(),
      LiveRows.refreshPlans(),
      LiveRows.refreshArtifacts(),
      LiveRows.refreshGit(),
      LiveRows.refreshMembers(),
      LiveRows.refreshQuestions(),
      LiveRows.refreshCompliance()
    ]);
    await LiveRows.refreshCard();
    row.slicesLoaded = true;
  },

  /** 刷新节点切片：节点树、角色与任职共同决定节点行。 */
  async refreshNodes() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const tree = await LiveRows.fetchSlice('nodes', null, /** 读工序节点树。 */ async () => c02Unwrap(await bridge.nodeTree({ projectId })));
    const roles = await LiveRows.fetchSlice('roles', [], /** 读角色列表。 */ async () => c02Unwrap(await bridge.listRoles({ projectId })));
    const assignments = await LiveRows.fetchSlice('assignments', [], /** 读任职列表。 */ async () => c02Unwrap(await bridge.listAssignments({ projectId })));
    const nodes = tree ? c02MapNodes(tree, c02ItemsOf(roles), c02ItemsOf(assignments)) : [];
    row.nodes = nodes;
    row.cycles = [{ id: 'cycle-current', name: row.currentCycle, period: '', status: 'in_progress', statusLabel: '进行中', stageIds: ['stage-all'] }];
    row.stages = [{
      id: 'stage-all', name: '全部工序', cycle: row.currentCycle, cycleId: 'cycle-current',
      period: '', status: nodes.length > 0 ? 'in_progress' : 'pending',
      statusLabel: nodes.length > 0 ? '进行中' : '未开始',
      nodeIds: nodes.map(/** 取节点编号。 */ (node) => node.id)
    }];
    row.nodeDetails = {};
  },

  /** 刷新记录切片：观察列表与待核对计数分开取，计数以看板为准。 */
  async refreshRecords() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const page = await LiveRows.fetchSlice('records', null, /** 读采集记录列表。 */ async () => c02Unwrap(await bridge.listObservations({ projectId, limit: 100 })));
    row.rawRecords = page ? c02ItemsOf(page).map(c02MapRecord) : [];
    const summary = await LiveRows.fetchSlice('summary', null, /** 读看板待核对计数。 */ async () => c02Unwrap(await bridge.workbenchSummary({ projectId })));
    row.pendingCount = summary ? summary.pending : 0;
    row.recordsLoaded = true;
  },

  /** 刷新档案馆切片：文档条目清单；正文与可编辑性按需读取，换清单即作废旧缓存。 */
  async refreshPlans() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const page = await LiveRows.fetchSlice('plans', null, /** 读文档索引。 */ async () => c02Unwrap(await bridge.listPlanDocs({ projectId })));
    row.plans = page ? c02ItemsOf(page).map(c02MapPlan) : [];
    row.planDocs = {};
  },

  /** 按路径读取文档正文与版本事实并缓存；失败返回 null，不伪造正文。 */
  async planDoc(path) {
    const row = LiveRows.rowOf(AppState.currentProjectId);
    if (!row) return null;
    if (row.planDocs[path] !== undefined) return row.planDocs[path];
    const bridge = c02Bridge();
    const data = await LiveRows.fetchSlice('planContent', null, /** 读文档正文与版本。 */ async () =>
      c02Unwrap(await bridge.readDoc({ projectId: AppState.currentProjectId, path })));
    row.planDocs[path] = data || null;
    LiveRows.applyPlanDoc(row, path, data);
    return row.planDocs[path];
  },

  /** 把读取结果补回文档行：正文、SHA-256 基线与服务给出的可编辑判断。 */
  applyPlanDoc(row, path, data) {
    const plan = row.plans.find(/** 按路径找文档行。 */ (item) => item.id === path);
    if (!plan || !data) return;
    plan.contentMarkdown = typeof data.content === 'string' ? data.content : '';
    plan.docSha256 = data.sha256 || '';
    plan.status = data.status || plan.status;
    plan.statusLabel = data.status === 'approved' ? '已批准定稿' : plan.statusLabel;
    plan.editable = data.editable !== false;
    plan.bytes = typeof data.bytes === 'number' ? data.bytes : plan.bytes;
  },

  /** 刷新成品与证据切片：证据文件与交付物合并成一张列表。 */
  async refreshArtifacts() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const evidence = await LiveRows.fetchSlice('evidence', null, /** 读证据文件。 */ async () => c02Unwrap(await bridge.listEvidence({ projectId, limit: 100 })));
    const deliveries = await LiveRows.fetchSlice('deliveries', null, /** 读交付物清单。 */ async () => c02Unwrap(await bridge.listDeliveryFiles({ projectId })));
    const rows = [];
    if (evidence) rows.push(...c02ItemsOf(evidence).map(/** 证据行。 */ (item) => c02MapArtifact(item, '证据')));
    if (deliveries) rows.push(...c02ItemsOf(deliveries).map(/** 交付物行。 */ (item) => c02MapArtifact(item, '交付物')));
    row.artifacts = rows;
  },

  /** 刷新 Git 切片：当前分支提交，非仓库留空列表。 */
  async refreshGit() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const data = await LiveRows.fetchSlice('git', null, /** 读仓库分支与提交。 */ async () => c02Unwrap(await bridge.readGit({ projectId, limit: 100 })));
    row.gitCommits = data && data.isRepo ? (data.commits || []).map(/** 逐条映射。 */ (commit) => c02MapCommit(commit, data.current)) : [];
    row.repository = data && data.isRepo ? '本地 Git 仓库' : '';
    row.defaultBranch = data && data.isRepo ? data.current : '';
  },

  /** 刷新成员切片：仍生效的任职、已结束的任职历史与可选角色。 */
  async refreshMembers() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const roles = await LiveRows.fetchSlice('memberRoles', null, /** 读可选角色。 */ async () => c02Unwrap(await bridge.listRoles({ projectId })));
    const assignments = await LiveRows.fetchSlice('assignments', null, /** 读任职与历史。 */ async () => c02Unwrap(await bridge.listAssignments({ projectId })));
    const list = assignments ? c02ItemsOf(assignments) : [];
    row.members = {
      activeRoles: c02MapActiveRoles(list),
      history: c02MapMemberHistory(list)
    };
    row.roleOptions = roles ? c02MapRoleOptions(roles.data || roles) : [];
  },

  /** 刷新问答切片：问题列表，待处理数以状态为 open 计数；换列表即作废旧详情缓存。 */
  async refreshQuestions() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    row.questionDetails = {};
    if (typeof bridge.listQuestions !== 'function') {
      window.__c02SliceErrors = window.__c02SliceErrors || {};
      window.__c02SliceErrors.questions = '预加载层没有提供 question.list';
      row.questions = [];
      row.openQuestionCount = 0;
      return;
    }
    const page = await LiveRows.fetchSlice('questions', null, /** 读问答列表。 */ async () => c02Unwrap(await bridge.listQuestions({ projectId, limit: 100 })));
    const items = page ? c02ItemsOf(page).map(c02MapQuestion) : [];
    row.questions = items;
    row.openQuestionCount = items.filter(/** 数待处理问题。 */ (item) => item.status === 'pending').length;
  },

  /** 按编号读取问题详情（答复与回传）并缓存；读取失败返回 null，不补假答复。 */
  async questionDetail(questionId) {
    const row = LiveRows.rowOf(AppState.currentProjectId);
    if (!row) return null;
    if (!row.questionDetails) row.questionDetails = {};
    if (row.questionDetails[questionId] !== undefined) return row.questionDetails[questionId];
    const bridge = c02Bridge();
    if (!bridge || typeof bridge.readQuestion !== 'function') return null;
    const data = await LiveRows.fetchSlice('questionDetail', null, /** 读答复与回传。 */ async () =>
      c02Unwrap(await bridge.readQuestion({ projectId: AppState.currentProjectId, questionId })));
    row.questionDetails[questionId] = data || null;
    LiveRows.applyQuestionDetail(row, questionId, data);
    return row.questionDetails[questionId];
  },

  /** 把服务返回的问答详情写回问题行：状态、答复与回传只认服务结果。 */
  applyQuestionDetail(row, questionId, data) {
    const item = (row.questions || []).find(/** 按编号找问题行。 */ (q) => q.id === questionId);
    if (!item || !data) return;
    const question = data.question || {};
    if (question.status) {
      item.serviceStatus = question.status;
      item.status = question.status === 'open' ? 'pending' : 'closed';
      item.statusLabel = c02QuestionLabel(question.status);
    }
    const decision = data.decision || null;
    item.replyBody = c02ReplyBodyOf(decision);
    item.decision = c02DecisionActionOf(decision);
    item.decisionEffective = c02DecisionEffectiveOf(decision);
    item.receiptCount = Array.isArray(data.receipts) ? data.receipts.length : 0;
  },

  /** 刷新设置切片：目录扫描结果映射为检查表与合规摘要。 */
  async refreshCompliance() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const scan = await LiveRows.fetchSlice('scan', null, /** 读项目根规范扫描。 */ async () => c02Unwrap(await bridge.scanProject({ projectId })));
    if (!scan) return;
    const issues = scan.issues || [];
    const checks = scan.checks || [];
    const valid = checks.filter(/** 统计通过项。 */ (check) => check.category === 'succeeded').length;
    row.directoryCompliance = {
      status: issues.length === 0 ? 'valid' : 'pending',
      scannedPaths: checks.length, validPaths: valid, pendingPaths: issues.length,
      noticeMessage: issues.length === 0 ? '项目结构合规。' : issues.join('；')
    };
    row.settings.directoryTemplate.standardTree = c02MapDirectoryRows(scan);
  }
};
