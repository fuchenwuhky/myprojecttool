/**
 * C02 生产渲染层桥接引导：只经 window.myprojecttool 读本地服务；
 * 服务不可达进入离线态，没有项目进入空态，不回退任何示例数据。
 */

/** 取桥接对象；无桥返回 null。 */
function c02Bridge() {
  return window.myprojecttool || null;
}

/** 解开 OperationResult：成功返回 data，失败抛出带稳定编号的异常。 */
function c02Unwrap(result) {
  if (result && result.ok === true) return result.data;
  const error = result && result.error ? result.error : 'SERVICE_UNAVAILABLE';
  const message = result && result.message ? result.message : '本地服务调用失败';
  throw new Error(error + ': ' + message);
}

/** 取分页结果条目数组；无数据返回空数组。 */
function c02ItemsOf(page) {
  const data = page && page.data ? page.data : page;
  return data && Array.isArray(data.items) ? data.items : [];
}

/** 当前项目代次；切换或重载时递增，用于丢弃旧项目的迟到响应。 */
function c02Generation() {
  return window.__c02Generation || 0;
}

/** 开始新一代：递增代次并清空按项目缓存的页面状态。 */
function c02BeginGeneration() {
  window.__c02Generation = c02Generation() + 1;
  return window.__c02Generation;
}

/** 响应是否已过期；过期时调用方不得写入数据或重绘。 */
function c02Stale(gen) {
  return gen !== c02Generation();
}

/** 等一段时间再试；用于服务主进程尚未就绪的窗口期。 */
function c02Wait(ms) {
  return new Promise(/** 定时结算。 */ (resolve) => setTimeout(resolve, ms));
}

/** 单次尝试读取项目列表；服务未就绪时抛出异常由调用方重试。 */
async function c02ListOnce(bridge) {
  const list = await bridge.listProjects();
  return c02Unwrap(list).items || [];
}

/** 依次尝试读取项目列表，服务未就绪时按固定次数重试。 */
async function c02BootList(bridge) {
  let lastError = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      return await c02ListOnce(bridge);
    } catch (error) {
      lastError = error;
    }
    await c02Wait(500);
  }
  throw lastError || new Error('SERVICE_UNAVAILABLE');
}

/** 引导成功后的统一收尾：写入行数据、恢复界面状态并渲染当前页。 */
function c02BootFinish(scenario) {
  AppState.scenario = scenario;
  const currentId = typeof LiveRows.currentId === 'function' ? LiveRows.currentId() : null;
  if (currentId) AppState.currentProjectId = currentId;
  updateSidebarProjectCard();
  updateSidebarSelection();
  updateTopBar();
  renderCurrentView();
}

/** 引导入口：服务不可达进入离线态，无项目进入空态，均不回退示例。 */
async function c02BootLive() {
  const bridge = c02Bridge();
  if (!bridge) {
    c02BootFinish('offline');
    return;
  }
  let items = [];
  try {
    items = await c02BootList(bridge);
  } catch {
    c02BootFinish('offline');
    return;
  }
  if (items.length === 0) {
    c02BootFinish('empty');
    return;
  }
  c02BeginGeneration();
  LiveRows.buildAll(items);
  // 首屏只需要项目选择：先取卡片级字段（周期、服务状态），其余切片在打开页面时按需读取。
  await LiveRows.refreshCard();
  c02BootFinish('normal');
}

/** 切换当前项目：登记 setCurrent 后重建当前项目行并重绘；失败退回原项目，不假装已切换。 */
async function c02SwitchProject(projectId) {
  const bridge = c02Bridge();
  if (!bridge || !projectId) return;
  const generation = c02BeginGeneration();
  try {
    c02Unwrap(await bridge.setCurrentProject({ projectId }));
  } catch {
    AppState.scenario = 'normal';
    renderCurrentView();
    return;
  }
  AppState.currentProjectId = projectId;
  resetProjectLocalState(getProject());
  await LiveRows.refreshCurrent();
  if (c02Stale(generation)) return;
  AppState.scenario = 'normal';
  updateSidebarProjectCard();
  updateTopBar();
  renderCurrentView();
}

/** 登记新项目：调 register 后重建列表并切到新项目。 */
async function c02RegisterProject(name, rootPath) {
  const bridge = c02Bridge();
  if (!bridge || !name || !rootPath) return '缺少项目名称或目录';
  try {
    const data = c02Unwrap(await bridge.registerProject({ name, rootPath }));
    const items = await c02ListOnce(bridge);
    LiveRows.buildAll(items);
    await c02SwitchProject(data.project.id);
    return null;
  } catch (error) {
    return String(error.message || error);
  }
}

/** 取计划上下文：任务、最新计划版本与在职任职；缺什么返回对应原因。 */
async function c02PlanContext(bridge, projectId) {
  const tasks = c02ItemsOf(await bridge.listTasks({ projectId }));
  const taskId = tasks.length > 0 ? tasks[0].id : null;
  if (taskId === null) return { error: '缺少任务' };
  const plan = c02Unwrap(await bridge.readPlan({ taskId }));
  if (!plan || !plan.id) return { error: '缺少计划版本' };
  const assignments = c02ItemsOf(await bridge.listAssignments({ projectId }));
  const active = assignments.find(/** 找未结束任职。 */ (item) => {
    const row = item.assignment ? item.assignment : item;
    return row.taskId === taskId && row.endedAt === null;
  });
  if (!active) return { error: '缺少在职任职' };
  return {
    taskId,
    revisionId: plan.id,
    stages: plan.stages || [],
    assignmentId: (active.assignment ? active.assignment : active).id
  };
}

/** 归属一条观察到指定阶段：写归属账本后刷新记录切片。 */
async function c02AssignObservation(observationId, stageId) {
  const bridge = c02Bridge();
  const projectId = AppState.currentProjectId;
  if (!bridge || !projectId) return '本地服务不可用';
  try {
    const ctx = await c02PlanContext(bridge, projectId);
    if (ctx.error) return ctx.error;
    await bridge.assignObservation({
      projectId, observationId, planRevisionId: ctx.revisionId,
      stageId, assignmentId: ctx.assignmentId, reason: 'manual'
    });
    await LiveRows.refreshRecords();
    return null;
  } catch (error) {
    return String(error.message || error);
  }
}

/** 结束一条任职并刷新成员切片；失败返回原因。 */
async function c02EndAssignment(assignmentId, reason) {
  const bridge = c02Bridge();
  const projectId = AppState.currentProjectId;
  if (!bridge || !projectId) return '本地服务不可用';
  try {
    await c02Unwrap(await bridge.endAssignment({
      projectId, assignmentId, endedAt: new Date().toISOString(), reason
    }));
    await LiveRows.refreshMembers();
    return null;
  } catch (error) {
    return String(error.message || error);
  }
}

/** 登记一条新任职并刷新成员切片；失败返回原因。 */
async function c02SaveAssignment(form) {
  const bridge = c02Bridge();
  const projectId = AppState.currentProjectId;
  if (!bridge || !projectId) return '本地服务不可用';
  try {
    await c02Unwrap(await bridge.saveAssignment({
      projectId, taskId: form.taskId, roleId: form.roleId,
      actor: { displayName: form.assignee, tool: form.tool, model: form.model, environment: form.environment },
      scope: form.scope, grantedBasis: form.grantedBasis,
      startsAt: new Date().toISOString(), endsAt: null, predecessorId: null
    }));
    await LiveRows.refreshMembers();
    return null;
  } catch (error) {
    return String(error.message || error);
  }
}

/** 启动引导：先渲染加载态，再异步读取真实数据决定正常、空态或离线。 */
function c02InitLive() {
  AppState.scenario = 'loading';
  renderCurrentView();
  void c02BootLive();
}

window.addEventListener('DOMContentLoaded', c02InitLive);
