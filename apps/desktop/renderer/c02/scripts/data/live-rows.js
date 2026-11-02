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
function c02ReplyBodyOf(decision) { return (decision && decision.content) ? decision.content : ''; }

/** 取答复动作；没有动作返回空串。 */
function c02DecisionActionOf(decision) { return (decision && decision.action) ? decision.action : ''; }

/** 取答复是否生效；没有答复返回 null，不把未答复写成已生效。 */
function c02DecisionEffectiveOf(decision) { return decision ? decision.effective !== false : null; }

/** 状态只认服务返回值：没返回状态就不改，返回了原样映射，不猜中间态。 */
function c02ApplyQuestionStatus(item, question) {
  if (!question.status) return;
  item.serviceStatus = question.status; item.status = question.status === 'open' ? 'pending' : 'closed'; item.statusLabel = c02QuestionLabel(question.status);
}

/** 各页面渲染要读的切片组；不在这张表里的页只读卡片字段，进页不再等全部切片。 */
const C02_PAGE_SLICES = {
  workbench: ['nodes', 'records', 'questions', 'compliance'],
  nodetree: ['nodes', 'records'],
  'node-detail': ['nodes', 'records', 'artifacts', 'members', 'plans'],
  plans: ['plans', 'artifacts', 'nodes', 'capabilities'],
  artifacts: ['artifacts', 'plans', 'nodes', 'capabilities', 'records'],
  git: ['git', 'records'],
  'raw-records': ['records', 'git'],
  questions: ['questions', 'capabilities'],
  team: ['members', 'sources', 'capabilities', 'nodes'],
  settings: ['compliance', 'sources', 'capabilities', 'members']
};

/** 取某一页要读的切片组；文档索引只在档案馆与成品证据页读，冷启动重建数千份要十几秒。 */
function c02PageSlices(page) {
  return C02_PAGE_SLICES[page] || [];
}

/** 解析切片中的记录错误信息。 */
function resolveSliceRecordsError() {
  const errs = window.__c02SliceErrors;
  return errs ? (errs.records || errs.summary || '') : '';
}

/** 映射分页项为视图数据条目。 */
function mapSliceRecords(page) {
  return page ? c02ItemsOf(page).map(c02MapRecord) : [];
}

/** 解析待核实切片与看板汇总的统一计数。 */
function resolveSlicePendingCount(summary, pendingPage, pendingRecords, recordsError) {
  if (summary && typeof summary.pending === 'number') return summary.pending;
  if (pendingPage) return pendingRecords.length;
  return recordsError ? null : 0;
}

/** 项目行存储与切片刷新入口。 */
const LiveRows = {

  /** 造一张仅有卡片信息的行；切片字段留空，待当前项目刷新补全。 */
  cardRow(item) {
    const name = item.name || item.id;
    return {
      id: item.id, name, shortName: name, rootPath: item.rootPath || '',
      directory: item.directory || { available: true, checkedPath: item.rootPath || '', reason: '' },
      repository: '', defaultBranch: '',
      currentCycle: '未登记周期', cycleStructure: '', currentStage: '',
      lastOpened: c02DateOf(item.createdAt), status: item.isCurrent ? 'active' : 'idle',
      collectorStatus: { connected: false, pluginVersion: '未提供', port: 0, latencyMs: 0, lastHeartbeat: '' },
      directoryCompliance: { status: 'unknown', scannedPaths: 0, validPaths: 0, pendingPaths: 0, noticeMessage: '尚未扫描' },
      cycles: [], stages: [], nodes: [], stageFacts: [], dependencies: [], tracks: [],
      plans: [], artifacts: [], gitCommits: [], gitBranches: [], gitCurrent: '', gitIsRepo: null,
      gitNextCursor: null, gitBranch: null, rawRecords: [], members: { activeRoles: [], history: [] },
      sources: [], scanBatches: [], scanEntries: [], scanBatch: null, capabilities: [], capabilityError: '',
      pendingCount: 0, workbenchSummary: null, pendingItems: [], loadedSlices: {}, slicesLoaded: false, slicesLoading: null,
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
      row.currentCycle = label; row.settings.project.currentCycle = label; row.settings.project.cycleStructure = label;
    }
    const status = await LiveRows.fetchSlice('status', null, /** 读服务运行状态。 */ async () => c02Unwrap(await bridge.getStatus()));
    if (status) {
      row.collectorStatus.connected = true; row.collectorStatus.lastHeartbeat = status.receivedAt || ''; row.settings.collector.serverPid = status.servicePid || 0;
    }
  },

  /** 当前页要读的切片是否都已到位；未到位时页面画读取中，不按空数据画空态。 */
  pageReady(page) {
    const row = LiveRows.rowOf(AppState.currentProjectId);
    if (!row) return false;
    return c02PageSlices(page).every(/** 逐组核对已读标记。 */ (name) => row.loadedSlices[name] === true);
  },

  /** 只补读当前页缺少的切片并记账；读失败的组也记账，由各页自己的错误态显示。 */
  async refreshForPage(page) {
    const row = LiveRows.rowOf(AppState.currentProjectId);
    if (!row || !c02Bridge()) return false;
    const pending = c02PageSlices(page).filter(/** 找出还没读的组。 */ (name) => row.loadedSlices[name] !== true);
    await Promise.all(pending.map(/** 读一组并记账。 */ async (name) => {
      try {
        await C02_SLICE_LOADERS[name]();
      } finally {
        row.loadedSlices[name] = true;
      }
    }));
    await LiveRows.refreshCard();
    row.slicesLoaded = LiveRows.pageReady(page);
    return row.slicesLoaded;
  },

  /** 刷新节点切片：节点树、角色与任职共同决定节点行；阶段列与顺序连线只取库内阶段事实。 */
  async refreshNodes() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const tree = await LiveRows.fetchSlice('nodes', null, /** 读工序节点树。 */ async () => c02Unwrap(await bridge.nodeTree({ projectId })));
    const roles = await LiveRows.fetchSlice('roles', [], /** 读角色列表。 */ async () => c02Unwrap(await bridge.listRoles({ projectId })));
    const assignments = await LiveRows.fetchSlice('assignments', [], /** 读任职列表。 */ async () => c02Unwrap(await bridge.listAssignments({ projectId })));
    const nodes = tree ? c02MapNodes(tree, c02ItemsOf(roles), c02ItemsOf(assignments)) : [];
    c02ApplyStageRows(row, nodes, tree);
    row.nodeDetails = {};
  },

  /** 刷新记录切片：常规与待核实专线拉取，三处统一待核对计数。 */
  async refreshRecords() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    if (!bridge) { row.recordsError = '未连接服务桥接'; row.pendingCount = null; return; }
    const page = await LiveRows.fetchSlice('records', null, /** 读采集记录列表。 */ async () => c02Unwrap(await bridge.listObservations({ projectId, limit: 100 })));
    const pendingPage = await LiveRows.fetchSlice('pendingRecords', null, /** 读待核实专线列表。 */ async () => c02Unwrap(await bridge.listObservations({ projectId, pendingOnly: true, limit: 100 })));
    const summary = await LiveRows.fetchSlice('summary', null, /** 读看板待核对计数。 */ async () => c02Unwrap(await bridge.workbenchSummary({ projectId })));
    row.recordsError = resolveSliceRecordsError();
    row.rawRecords = mapSliceRecords(page);
    row.pendingRecords = mapSliceRecords(pendingPage);
    const sessionsPage = (bridge && typeof bridge.observationSessions === 'function') ? await LiveRows.fetchSlice('sessions', null, /** 读会话列表。 */ async () => c02Unwrap(await bridge.observationSessions({ projectId }))) : null;
    row.observationSessions = sessionsPage ? c02ItemsOf(sessionsPage) : [];
    row.workbenchSummary = summary || null;
    row.pendingCount = resolveSlicePendingCount(summary, pendingPage, row.pendingRecords, row.recordsError);
    row.pendingItems = (summary && Array.isArray(summary.pendingItems)) ? summary.pendingItems : [];
  },

  /** 刷新档案馆切片：全部分类文档索引；正文与可编辑性按需读取，换清单即作废旧缓存。 */
  async refreshPlans() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const page = await LiveRows.fetchSlice('plans', null, /** 读全量文档索引。 */ async () => c02Unwrap(await bridge.indexDocs({ projectId })));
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
    plan.docRevision = typeof data.revision === 'number' ? data.revision : 0;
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

  /** 组装 Git 读取参数：分支与游标只在有值时带上，缺省由服务按当前分支读。 */
  gitParams(projectId, branch, cursor) {
    const params = { projectId, limit: 60 };
    if (branch) params.branch = branch;
    if (cursor) params.cursor = cursor;
    return params;
  },

  /** 把 Git 读取结果写回行；追加失败时保留已加载提交，首读失败留空，不伪造。 */
  applyGit(row, data, target, append) {
    if (!data) {
      if (!append) row.gitCommits = [];
      return;
    }
    LiveRows.applyGitState(row, data, target);
    const branch = row.gitBranch || '';
    const rows = (data.commits || []).map(/** 逐条映射。 */ (commit) => c02MapCommit(commit, branch));
    row.gitCommits = append ? row.gitCommits.concat(rows) : rows;
  },

  /** 写入分支清单、当前分支、分页游标与仓库标量字段。 */
  applyGitState(row, data, target) {
    row.gitIsRepo = data.isRepo === true;
    row.gitBranches = data.branches || [];
    row.gitCurrent = data.current || '';
    row.gitBranch = target || row.gitCurrent;
    row.gitNextCursor = data.nextCursor;
    row.repository = data.isRepo ? '本地 Git 仓库' : '';
    row.defaultBranch = data.isRepo ? row.gitCurrent : '';
  },

  /** 刷新 Git 切片：可换分支、可追加下一页；非仓库与读失败由页面按行状态显示。 */
  async refreshGit(branch, cursor, append) {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const target = typeof branch === 'string' ? branch : row.gitBranch;
    const data = await LiveRows.fetchSlice('git', null, /** 读分支与提交。 */ async () =>
      c02Unwrap(await bridge.readGit(LiveRows.gitParams(projectId, target, cursor))));
    LiveRows.applyGit(row, data, target, append);
  },

  /** 换分支后从第一页重新读取，旧提交不留在列表里。 */
  async switchGitBranch(branch) {
    const row = LiveRows.rowOf(AppState.currentProjectId);
    if (!row) return;
    row.gitBranch = branch;
    await LiveRows.refreshGit(branch, null, false);
  },

  /** 读下一页提交并追加；没有下一页时不动。 */
  async loadMoreGit() {
    const row = LiveRows.rowOf(AppState.currentProjectId);
    if (!row || !row.gitNextCursor) return;
    await LiveRows.refreshGit(row.gitBranch, row.gitNextCursor, true);
  },

  /** 刷新成员切片：仍生效的任职、已结束的任职历史、四类条数与可选角色。 */
  async refreshMembers() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const roles = await LiveRows.fetchSlice('memberRoles', null, /** 读可选角色。 */ async () => c02Unwrap(await bridge.listRoles({ projectId })));
    const assignments = await LiveRows.fetchSlice('assignments', null, /** 读任职与历史。 */ async () => c02Unwrap(await bridge.listAssignments({ projectId })));
    const activity = await LiveRows.fetchSlice('assignmentActivity', null, /** 读四类条数。 */ async () => c02Unwrap(await bridge.assignmentActivity({ projectId })));
    const list = assignments ? c02ItemsOf(assignments) : [];
    const index = c02MapActivityIndex(activity);
    row.members = {
      activeRoles: c02AttachActivity(c02MapActiveRoles(list), index),
      history: c02AttachActivity(c02MapMemberHistory(list), index)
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

  /** 把答复写回问题行：正文、动作、是否生效与来源信息全取服务值，缺项留空。 */
  applyDecision(item, decision) {
    item.replyBody = c02ReplyBodyOf(decision); item.decision = c02DecisionActionOf(decision); item.decisionEffective = c02DecisionEffectiveOf(decision);
    item.decisionScope = c02TextOf(decision && decision.scope, ''); item.decisionBasis = c02TextOf(decision && decision.basis, '');
    item.decidedBy = c02TextOf(decision && decision.decidedBy, ''); item.decidedAt = c02TextOf(decision && decision.createdAt, '');
  },

  /** 把服务返回的问答详情写回问题行：状态、答复与回传只认服务结果。 */
  applyQuestionDetail(row, questionId, data) {
    const item = (row.questions || []).find(/** 按编号找问题行。 */ (q) => q.id === questionId);
    if (!item || !data) return;
    c02ApplyQuestionStatus(item, data.question || {});
    LiveRows.applyDecision(item, data.decision || null);
    item.receiptCount = Array.isArray(data.receipts) ? data.receipts.length : 0;
  },

  /** 刷新设置切片：只读扫描账本，取本项目最近一次项目扫描批次的逐项结果，不触发扫描。 */
  async refreshCompliance() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const ledger = await LiveRows.fetchSlice('scan', null, /** 读扫描批次清单。 */ async () => c02Unwrap(await bridge.scanList({ projectId, limit: 20 })));
    const batches = ledger ? ledger.batches || [] : [];
    row.scanBatches = batches;
    const projectBatch = batches.find(/** 只认项目结构扫描批次。 */ (batch) => batch.agent === 'project') || null;
    row.scanBatch = projectBatch;
    if (!projectBatch) {
      row.scanEntries = [];
      row.directoryCompliance = {
        status: 'unknown', scannedPaths: 0, validPaths: 0, pendingPaths: 0,
        noticeMessage: '本项目还没有项目结构扫描批次'
      };
      row.settings.directoryTemplate.standardTree = [];
      return;
    }
    const detail = await LiveRows.fetchSlice('scanEntries', null, /** 读该批次逐项结果。 */ async () =>
      c02Unwrap(await bridge.scanList({ projectId, batchId: projectBatch.id, limit: 100 })));
    row.scanEntries = detail ? detail.items || [] : [];
    const valid = row.scanEntries.filter(/** 统计通过项。 */ (entry) => entry.category === 'succeeded').length;
    const issues = row.scanEntries.filter(/** 统计未通过项。 */ (entry) => entry.category !== 'succeeded');
    row.directoryCompliance = {
      status: issues.length === 0 ? 'valid' : 'pending',
      scannedPaths: row.scanEntries.length, validPaths: valid, pendingPaths: issues.length,
      noticeMessage: issues.length === 0 ? '项目结构合规。' : `最近批次有 ${issues.length} 项待核对`
    };
    row.settings.directoryTemplate.standardTree = c02MapDirectoryRows({ checks: row.scanEntries });
  },

  /** 刷新来源切片：只读来源清单与许可核验状态，不改启用开关。 */
  async refreshSources() {
    const projectId = AppState.currentProjectId;
    const row = LiveRows.rowOf(projectId);
    if (!row) return;
    const bridge = c02Bridge();
    const data = await LiveRows.fetchSlice('sources', null, /** 读来源与许可。 */ async () => c02Unwrap(await bridge.readSources({ projectId })));
    row.sources = data ? data.sources || [] : [];
  },

  /** 把文件读取结果写回证据行：正文、图片、实算哈希与不一致标记。 */
  applyArtifactDoc(art, data) {
    if (!data) {
      art.docState = 'failed';
      return;
    }
    art.docState = 'ready';
    art.previewContent = typeof data.content === 'string' ? data.content : null;
    art.imageSrc = typeof data.dataUrl === 'string' ? data.dataUrl : '';
    art.readSha256 = data.sha256 || '';
    art.hashMismatch = Boolean(art.sha256 && data.sha256 && art.sha256 !== data.sha256);
    art.editableReason = data.editableReason || '';
  },

  /** 读取单份证据的真实内容；已读到就不再请求，刷新时重读并比对哈希。 */
  async artifactDoc(art, refresh) {
    const row = LiveRows.rowOf(AppState.currentProjectId);
    const bridge = c02Bridge();
    if (!row || !bridge || !art) return;
    if (!refresh && art.docState === 'ready') return;
    art.docState = 'loading';
    renderCurrentView();
    const data = await LiveRows.fetchSlice('artifactDoc', null, /** 读文件正文或图片数据。 */ async () =>
      c02Unwrap(await bridge.readDoc({ projectId: AppState.currentProjectId, path: art.path })));
    LiveRows.applyArtifactDoc(art, data);
    renderCurrentView();
  },

  /** 读取当前入口的能力清单；只用于入口可见性，不写任何记录。 */
  async refreshCapabilities() {
    const row = LiveRows.rowOf(AppState.currentProjectId);
    if (!row) return;
    const bridge = c02Bridge();
    if (!bridge || typeof bridge.getCapabilities !== 'function') {
      row.capabilities = []; row.capabilityError = '预加载层没有提供 system.capabilities'; return;
    }
    const data = await LiveRows.fetchSlice('capabilities', null, /** 读能力清单。 */ async () => c02Unwrap(await bridge.getCapabilities()));
    row.capabilities = data ? data.capabilities || [] : [];
    row.capabilityError = data ? '' : (window.__c02SliceErrors || {}).capabilities || '';
  }
};

/** 切片名 → 读取函数；按页面组逐个调用，每组各自容错。 */
const C02_SLICE_LOADERS = {
  nodes: /** 读节点、角色与任职。 */ () => LiveRows.refreshNodes(),
  records: /** 读记录与待核对计数。 */ () => LiveRows.refreshRecords(),
  plans: /** 读全量文档索引。 */ () => LiveRows.refreshPlans(),
  artifacts: /** 读证据与交付物。 */ () => LiveRows.refreshArtifacts(),
  git: /** 读分支与提交。 */ () => LiveRows.refreshGit(),
  members: /** 读任职、历史与条数。 */ () => LiveRows.refreshMembers(),
  questions: /** 读问题列表。 */ () => LiveRows.refreshQuestions(),
  compliance: /** 读最近一次扫描账本。 */ () => LiveRows.refreshCompliance(),
  sources: /** 读来源与许可。 */ () => LiveRows.refreshSources(),
  capabilities: /** 读当前入口能力清单。 */ () => LiveRows.refreshCapabilities()
};

/** 当前项目行是否具备某项能力；未读到能力清单时返回 false，页面据此隐藏可写入口。 */
function c02HasCapability(name) {
  const row = LiveRows.rowOf(AppState.currentProjectId);
  if (!row || !row.capabilities) return false;
  return row.capabilities.indexOf(name) >= 0;
}
