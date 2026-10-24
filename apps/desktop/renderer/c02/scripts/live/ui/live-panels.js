/**
 * C02 真实数据面板：记录、节点、成员、证据、提交与归属选择。
 * 依赖 live-data.js 注入的 window.__c02Data 与 window.myprojecttool。
 */

/** 合并记录面板状态：保留分页大小、类型与类型分布。 */
function c02NextRecordState(previous, result, mode) {
  var before = previous || {};
  var cursor = result && result.data ? result.data.nextCursor : null;
  return { mode: mode || 'all', pageSize: before.pageSize || 100, kind: before.kind || null,
    sessionRef: before.sessionRef || null, kinds: before.kinds || [], sessions: before.sessions || [],
    items: c02ItemsOf(result), cursor, total: 0 };
}

/** 读取真实记录并渲染；首次加载 100 条，支持“加载更多”直到取完。 */
async function c02LoadRecords(mode) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var generation = c02Generation();
  try {
    var result = await bridge.listObservations(c02RecordParams(projectId, mode));
    if (c02Stale(generation)) return;
    window.__c02RecordState = c02NextRecordState(window.__c02RecordState, result, mode);
    await c02LoadRecordTotal(projectId);
    await c02LoadRecordKinds(projectId);
    await c02LoadRecordSessions(projectId);
    if (c02Stale(generation)) return;
    c02RenderRecords(window.__c02RecordState.items, mode || 'all');
  } catch { /* 记录读取失败不打扰用户 */ }
}

/** 读取项目记录总数，用于“已加载/总计”显示。 */
async function c02LoadRecordTotal(projectId) {
  var bridge = window.myprojecttool;
  try {
    var summary = (await bridge.workbenchSummary({ projectId: projectId })).data;
    if (window.__c02RecordState) window.__c02RecordState.total = summary ? summary.records : 0;
  } catch { /* 总数读取失败不影响列表 */ }
}

/** 会话筛选下拉；没有会话数据时返回空串。 */
function c02SessionSelectHtml(state) {
  var sessions = state.sessions || [];
  if (sessions.length === 0) return '';
  var options = '<option value="">全部会话</option>';
  for (var i = 0; i < sessions.length; i += 1) {
    var item = sessions[i];
    var label = String(item.sessionRef || '').slice(0, 40) + '（' + item.count + '）';
    options += '<option value="' + item.sessionRef + '"' + (item.sessionRef === state.sessionRef ? ' selected' : '') + '>'
      + label + '</option>';
  }
  return '<div style="margin:6px 0"><select data-c02-session style="border:1px solid #e5e7eb;border-radius:6px;padding:2px 4px">'
    + options + '</select></div>';
}

/** 读取事件类型分布，用于记录面板的类型筛选。 */
async function c02LoadRecordKinds(projectId) {
  var bridge = window.myprojecttool;
  if (!bridge || typeof bridge.observationKinds !== 'function') return;
  try {
    var result = await bridge.observationKinds({ projectId: projectId });
    if (window.__c02RecordState) window.__c02RecordState.kinds = (result && result.data ? result.data.items : []) || [];
  } catch { /* 类型读取失败时不显示下拉 */ }
}

/** 读取会话分布，用于记录面板的会话筛选。 */
async function c02LoadRecordSessions(projectId) {
  var bridge = window.myprojecttool;
  if (!bridge || typeof bridge.observationSessions !== 'function') return;
  try {
    var result = await bridge.observationSessions({ projectId: projectId });
    if (window.__c02RecordState) window.__c02RecordState.sessions = (result && result.data ? result.data.items : []) || [];
  } catch { /* 会话读取失败时不显示下拉 */ }
}

/** 继续加载下一页记录并追加渲染。 */
async function c02LoadMoreRecords() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  var state = window.__c02RecordState;
  if (!bridge || projectId === null || !state || !state.cursor) return;
  var generation = c02Generation();
  try {
    var params = c02RecordParams(projectId, state.mode);
    params.cursor = state.cursor;
    var result = await bridge.listObservations(params);
    if (c02Stale(generation)) return;
    state.items = state.items.concat(c02ItemsOf(result));
    state.cursor = result.data ? result.data.nextCursor : null;
    c02RenderRecords(state.items, state.mode);
  } catch { /* 加载更多失败保留已加载内容 */ }
}

/** 渲染节点面板；无节点时给出空态说明。 */
function c02RenderNodes(nodes, issues) {
  var existed = document.getElementById('c02-live-nodes-panel');
  if (existed) existed.remove();
  var panel = document.createElement('div');
  panel.id = 'c02-live-nodes-panel';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;width:420px;max-height:50vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  var header = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实节点 · ' + nodes.length + ' 个</strong>'
    + '<button id="c02-nodes-close" style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">关闭</button></div>';
  var rows = nodes.map(/** 渲染一个节点。 */ function row(node) {
    var evidence = node.hasEvidence ? '已有证据' : '缺证据';
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6">'
      + '<strong>' + node.id + '</strong> · ' + node.name + ' · ' + node.status + ' · ' + evidence + '</div>';
  }).join('');
  var issueText = issues.length > 0
    ? '<div style="margin-top:6px;color:#b45309">' + issues.join('；') + '</div>'
    : '';
  var empty = nodes.length === 0
    ? '<div style="padding:8px 0;color:#6b7280">该项目还没有登记节点（.c01/nodes.json 为空或不存在）</div>'
    : '';
  panel.innerHTML = header + rows + empty + issueText;
  document.body.appendChild(panel);
  var close = panel.querySelector('#c02-nodes-close');
  if (close) close.onclick = /** 关闭节点面板。 */ function closePanel() { panel.remove(); };
}

/** 取当前数据里的首个项目编号；没有时返回 null。 */
function c02PrimaryId() {
  var ids = window.__c02Data && window.__c02Data.ids;
  return ids && ids.length > 0 ? ids[0] : null;
}

/** 读取节点树；读取失败返回 null，由调用方静默跳过。 */
async function c02NodeTreeOf(bridge, projectId) {
  try {
    var result = await bridge.nodeTree({ projectId: projectId });
    return (result && result.data) || {};
  } catch {
    return null;
  }
}

/** 读取真实节点树并渲染。 */
async function c02LoadNodes() {
  var bridge = window.myprojecttool;
  var projectId = c02PrimaryId();
  if (!bridge || projectId === null) return;
  var generation = c02Generation();
  var data = await c02NodeTreeOf(bridge, projectId);
  if (data === null || c02Stale(generation)) return;
  c02RenderNodes(data.nodes || [], data.issues || []);
}

/** 统计在职角色 id；结束时间非空视为已离任。 */
function c02ActiveRoleIds(assignments) {
  var ids = {};
  for (var i = 0; i < assignments.length; i += 1) {
    var item = assignments[i];
    if (item.endedAt === null) ids[item.roleId] = true;
  }
  return ids;
}

/** 渲染成员面板；每行给出角色、智能体、模型与在职状态。 */
function c02RenderMembers(roles, assignments) {
  var existed = document.getElementById('c02-live-members-panel');
  if (existed) existed.remove();
  var panel = document.createElement('div');
  panel.id = 'c02-live-members-panel';
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;width:460px;max-height:50vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  var active = c02ActiveRoleIds(assignments);
  var header = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>真实成员 · ' + roles.length + ' 个角色 / ' + assignments.length + ' 条任职</strong>'
    + '<button id="c02-members-close" style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">关闭</button></div>';
  var rows = roles.map(/** 渲染一个角色。 */ function row(role) {
    var state = active[role.id] ? '在职' : '未任职';
    var enabled = role.enabled ? '启用' : '停用';
    var note = role.description ? (' · ' + role.description) : '';
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6"><strong>' + role.name + '</strong> · '
      + enabled + ' · ' + state + note + '</div>';
  }).join('');
  var empty = roles.length === 0 ? '<div style="padding:8px 0;color:#6b7280">该项目还没有登记角色</div>' : '';
  panel.innerHTML = header + rows + empty;
  document.body.appendChild(panel);
  var close = panel.querySelector('#c02-members-close');
  if (close) close.onclick = /** 关闭成员面板。 */ function closePanel() { panel.remove(); };
}


/** 从接口返回里取列表；缺失时返回空数组。 */
function c02ItemsOf(result) {
  return (result && result.data && result.data.items) || [];
}

/** 读取真实角色与任职并渲染。 */
async function c02LoadMembers() {
  var bridge = window.myprojecttool;
  var ids = window.__c02Data && window.__c02Data.ids;
  if (!bridge || !ids || ids.length === 0) return;
  var generation = c02Generation();
  try {
    var roles = c02ItemsOf(await bridge.listRoles({ projectId: ids[0] }));
    var assignments = c02ItemsOf(await bridge.listAssignments({ projectId: ids[0] }));
    if (c02Stale(generation)) return;
    c02RenderMembers(roles, assignments);
  } catch { /* 成员读取失败不打扰用户 */ }
}

/** 建一个通用浮层面板；重复打开会替换旧面板。 */
function c02Panel(id, title, body) {
  var old = document.getElementById(id);
  if (old) old.remove();
  var panel = document.createElement('div');
  panel.id = id;
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:10000;width:560px;max-height:55vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">'
    + '<strong>' + title + '</strong>'
    + '<button data-c02-panel-close="' + id + '" style="border:1px solid #e5e7eb;border-radius:6px;'
    + 'background:#f9fafb;cursor:pointer">关闭</button></div>' + body;
  document.body.appendChild(panel);
  var close = panel.querySelector('[data-c02-panel-close]');
  if (close) close.onclick = /** 关闭面板。 */ function closePanel() { panel.remove(); };
  return panel;
}

/** 渲染证据清单；给出数量、前 10 条路径与短哈希。 */
function c02RenderEvidence(data) {
  var items = (data && data.items) || [];
  var lines = items.slice(0, 10).map(/** 渲染一条证据。 */ function row(item) {
    var short = (item.sha256 || '').slice(0, 12);
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6">' + item.path + ' · ' + item.bytes + ' 字节'
      + (short ? (' · ' + short + '…') : ' · 未计算哈希') + '</div>';
  }).join('');
  var title = '真实证据 · ' + items.length + ' 个文件' + (data && data.truncated ? '（已截断）' : '');
  c02Panel('c02-live-evidence-panel', title, lines || '<div style="padding:8px 0;color:#6b7280">该项目还没有证据文件</div>');
}

/** 渲染仓库信息；给出当前分支与最近 10 条提交。 */
function c02RenderGit(data) {
  if (!data || data.isRepo !== true) {
    c02Panel('c02-live-git-panel', '真实提交', '<div style="padding:8px 0;color:#6b7280">该项目根不是 Git 仓库</div>');
    return;
  }
  var commits = data.commits || [];
  var lines = commits.slice(0, 10).map(/** 渲染一条提交。 */ function row(commit) {
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6"><span style="color:#6b7280">'
      + (commit.hash || '').slice(0, 8) + '</span> · ' + commit.subject
      + '<div style="color:#6b7280">' + commit.author + ' · ' + commit.committedAt + '</div></div>';
  }).join('');
  c02Panel('c02-live-git-panel', '真实提交 · ' + data.current + ' · ' + commits.length + ' 条',
    lines || '<div style="padding:8px 0;color:#6b7280">该分支还没有提交</div>');
}

/** 读取证据清单并渲染。 */
async function c02LoadEvidence() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var generation = c02Generation();
  try {
    var result = await bridge.listEvidence({ projectId });
    if (c02Stale(generation)) return;
    c02RenderEvidence(c02ItemsOf(result));
  } catch { /* 证据读取失败不打扰用户 */ }
}

/** 读取仓库信息并渲染。 */
async function c02LoadGit() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var generation = c02Generation();
  try {
    var result = await bridge.readGit({ projectId });
    if (c02Stale(generation)) return;
    c02RenderGit((result && result.data) || null);
  } catch { /* 仓库读取失败不打扰用户 */ }
}

/** 任职列表项可能是 {assignment, role, actor}，统一取 assignment 本体。 */
function c02AssignmentRow(item) {
  return item && item.assignment ? item.assignment : item;
}

/** 取第一个任务 id；无任务返回 null。 */
async function c02FirstTask(bridge, projectId) {
  var tasks = c02ItemsOf(await bridge.listTasks({ projectId }));
  return tasks.length > 0 ? tasks[0].id : null;
}

/** 取计划上下文：任务、计划版本、阶段与在职任职；缺什么返回对应原因。 */
async function c02PlanContext(bridge, projectId) {
  var taskId = await c02FirstTask(bridge, projectId);
  if (taskId === null) return { error: '缺少任务' };
  var plan = (await bridge.readPlan({ taskId })).data;
  if (!plan || !plan.id) return { error: '缺少计划版本' };
  var assignments = c02ItemsOf(await bridge.listAssignments({ projectId }));
  var active = assignments.find(/** 找同任务且未结束的任职。 */ function find(item) {
    var row = c02AssignmentRow(item);
    return row.taskId === taskId && row.endedAt === null;
  });
  if (!active) return { error: '缺少在职任职' };
  return { taskId: taskId, revisionId: plan.id, stages: plan.stages || [], assignmentId: c02AssignmentRow(active).id };
}

/** 打开阶段选择面板；点击阶段即归属该记录。 */
async function c02OpenAssign(observationId) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var ctx = await c02PlanContext(bridge, projectId);
  if (ctx.error) {
    c02Panel('c02-live-assign-panel', '指定步骤', '<div style="padding:8px 0;color:#6b7280">无法归属：' + ctx.error + '</div>');
    return;
  }
  var body = ctx.stages.map(/** 生成阶段按钮。 */ function button(stage) {
    return '<button data-c02-assign-stage="' + stage.id + '" style="display:block;width:100%;margin-top:6px;'
      + 'border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">' + stage.name + '</button>';
  }).join('');
  var panel = c02Panel('c02-live-assign-panel', '指定步骤 · ' + observationId.slice(0, 8), body);
  var buttons = panel.querySelectorAll('[data-c02-assign-stage]');
  for (var i = 0; i < buttons.length; i += 1) {
    buttons[i].onclick = /** 执行归属。 */ function assign(event) {
      void c02DoAssign(observationId, ctx, event.currentTarget.getAttribute('data-c02-assign-stage'));
    };
  }
}

/** 调用归属接口并刷新记录面板。 */
async function c02DoAssign(observationId, ctx, stageId) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  try {
    await bridge.assignObservation({ projectId: projectId, observationId: observationId,
      planRevisionId: ctx.revisionId, stageId: stageId, assignmentId: ctx.assignmentId });
    var panel = document.getElementById('c02-live-assign-panel');
    if (panel) panel.remove();
    void c02LoadRecords('pending');
  } catch { /* 归属失败保留原面板 */ }
}



/** 打开新建任职面板：选角色、填姓名，提交即建立任职。 */
async function c02OpenNewAssignment() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var roles = c02ItemsOf(await bridge.listRoles({ projectId }));
  if (roles.length === 0) {
    c02Panel('c02-live-new-assignment', '新建任职', '<div style="padding:8px 0;color:#6b7280">该项目还没有角色，先到成员页登记角色</div>');
    return;
  }
  var options = roles.map(/** 生成角色选项。 */ function option(role) {
    return '<option value="' + role.id + '">' + role.name + '</option>';
  }).join('');
  var body = '<label style="display:block;margin-bottom:6px">角色<select id="c02-assign-role" style="width:100%">'
    + options + '</select></label>'
    + '<label style="display:block;margin-bottom:6px">开工人员<input id="c02-assign-name" value="本次施工" '
    + 'style="width:100%;border:1px solid #e5e7eb;border-radius:6px;padding:2px 4px"></label>'
    + '<button id="c02-assign-save" style="width:100%;border:1px solid #e5e7eb;border-radius:6px;'
    + 'background:#f9fafb;cursor:pointer">开工</button>'
    + '<div id="c02-assign-result" style="margin-top:6px;color:#6b7280"></div>';
  var panel = c02Panel('c02-live-new-assignment', '新建任职', body);
  var save = panel.querySelector('#c02-assign-save');
  if (save) save.onclick = /** 提交任职。 */ function submit() { void c02SaveAssignment(panel); };
}

/** 提交任职：取第一个任务，按当前角色与姓名建立任职。 */
async function c02SaveAssignment(panel) {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  var result = panel.querySelector('#c02-assign-result');
  if (!bridge || projectId === null) return;
  var taskId = await c02FirstTask(bridge, projectId);
  if (taskId === null) {
    if (result) result.textContent = '缺少任务，无法开工';
    return;
  }
  var roleId = panel.querySelector('#c02-assign-role').value;
  var name = panel.querySelector('#c02-assign-name').value || '本次施工';
  try {
    await bridge.saveAssignment({ projectId: projectId, taskId: taskId, roleId: roleId,
      actor: { displayName: name, tool: 'dsh', model: 'deepseekv4.1flash', environment: 'Windows 本机' },
      scope: 'C02 页面与接口施工', grantedBasis: '用户在本次会话中直接指示', startsAt: new Date().toISOString(),
      endsAt: null, predecessorId: null });
    if (result) result.textContent = '任职已建立，可回到待核对记录执行归属';
  } catch {
    if (result) result.textContent = '任职建立失败，请检查角色与任务';
  }
}


/** 渲染计划正文：有草案 Markdown 渲染器就用它，否则按纯文本转义。 */
function c02Markdown(content) {
  if (typeof renderMarkdownToHtml === 'function') return renderMarkdownToHtml(content);
  return content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 渲染计划面板：版本、阶段清单与 Markdown 正文。 */
function c02RenderPlan(plan) {
  var stages = (plan.stages || []).map(/** 渲染一个阶段。 */ function row(stage) {
    return '<div style="padding:4px 0;border-top:1px solid #f3f4f6">' + stage.name + '</div>';
  }).join('');
  var body = '<div style="margin-bottom:6px;color:#6b7280">版本 ' + (plan.versionLabel || plan.id || '')
    + ' · ' + (plan.stages || []).length + ' 个阶段</div>' + stages
    + '<div style="margin-top:8px;max-height:28vh;overflow:auto;background:#f9fafb;padding:8px;border-radius:6px">'
    + c02Markdown(plan.content || '') + '</div>';
  c02Panel('c02-live-plan-panel', '真实计划', body);
}

/** 读取当前任务的最新计划并渲染。 */
async function c02LoadPlan() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var generation = c02Generation();
  var taskId = await c02FirstTask(bridge, projectId);
  if (c02Stale(generation)) return;
  if (taskId === null) {
    c02Panel('c02-live-plan-panel', '真实计划', '<div style="padding:8px 0;color:#6b7280">该项目还没有任务</div>');
    return;
  }
  try {
    var plan = (await bridge.readPlan({ taskId })).data;
    if (c02Stale(generation)) return;
    if (!plan) {
      c02Panel('c02-live-plan-panel', '真实计划', '<div style="padding:8px 0;color:#6b7280">该任务还没有计划版本</div>');
      return;
    }
    c02RenderPlan(plan);
  } catch { /* 计划读取失败不打扰用户 */ }
}
