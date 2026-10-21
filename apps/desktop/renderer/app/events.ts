/**
 * @file events.ts
 * @description 界面事件总线：绑定用户交互、表单提交与安全桥接调度。
 */
import type { AppPage, RecordTab, SetupNoticeType } from "./state.js";
import { state, notifyState } from "./state.js";
import { handleDashboardAction } from "./actions/dashboard.js";
import {
  chooseProjectDirectory, saveProject, saveTask, readProjectSnapshot, getSystemStatus, listTasks,
  readPlan, savePlanRevision, listRoles, saveRole, listAssignments, saveAssignment,
  endAssignment, readSources, setSourceEnabled, listObservations, getOperationResult, bindRun } from "./bridge.js";

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/** 弹出短暂操作反馈提示。 */
export function showToast(msg: string): void {
  state.toastMessage = msg; notifyState();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(/** 倒计时后自动清除提示文本。 */ () => {
    state.toastMessage = null; notifyState();
  }, 3000);
}

/** 检查并标记在途操作，防止用户高频连击导致重复请求。 */
function startInFlight(actionName: string): boolean {
  if (state.inFlightAction) { showToast("当前操作处理中，请勿重复点击"); return false; }
  state.inFlightAction = actionName; notifyState(); return true;
}

/** 结束在途操作状态。 */
function endInFlight(): void {
  state.inFlightAction = null; notifyState();
}

/** 读取输入元素的值，若为空则返回默认值。 */
function getInputValue(id: string, fallback = ""): string {
  const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  const v = el?.value.trim();
  return v ? v : fallback;
}

/** 切换主导航页面。 */
export function switchPage(page: AppPage): void {
  state.page = page; notifyState();
}

/** 处理选择文件夹原生授权。 */
async function handlePickDirectory(): Promise<void> {
  const result = await chooseProjectDirectory("项目根目录授权");
  if (!result.ok) { state.setupNotice = "permission_denied"; notifyState(); return; }
  if (result.data.cancelled) return;
  state.directoryGrant = result.data.grant;
  if (result.data.grant?.normalizedPath) state.selectedDirectoryPath = result.data.grant.normalizedPath;
  state.setupNotice = null; notifyState();
}

/** 根据保存失败类型解析通知状态。 */
function resolveSetupNotice(err: string): SetupNoticeType {
  if (err === "CONFLICT_VERSION" || err === "CONFLICT_REQUEST") return "conflict";
  if (err === "PERMISSION_DENIED" || err === "SCOPE_DENIED") return "permission_denied";
  return null;
}

/** 保存工作区项目设置与周期配置。 */
async function handleSaveSetup(): Promise<void> {
  const grantId = state.directoryGrant?.id ?? state.project?.project.directoryGrantId;
  if (!grantId) { showToast("请先点击【选择文件夹】完成目录授权"); return; }
  if (!startInFlight("保存设置")) return;
  try {
    state.setupNotice = "saving"; notifyState();
    const remoteUrl = getInputValue("remote-url") || null;
    const res = await saveProject({
      name: getInputValue("proj-name", "myprojecttool"), remoteKind: remoteUrl ? "personal" : "none",
      remoteUrl, directoryGrantId: grantId, cycleLabel: getInputValue("cycle-label", "C01")
    }, state.project?.project.revision);
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      showToast("项目设置已成功保存"); state.setupNotice = null; await refreshProjectData();
    } else {
      state.setupNotice = resolveSetupNotice(res.error);
      if (!state.setupNotice) showToast(`保存失败：${res.message}`);
      notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 同步首个任务的计划版本及历史修订链。 */
async function syncFirstTaskPlan(tasks: ReadonlyArray<{ id: string }>): Promise<void> {
  const firstTask = tasks[0];
  if (!firstTask) return;
  const planRes = await readPlan(firstTask.id);
  if (!planRes.ok) return;
  state.planRevision = planRes.data;
  const history: any[] = [planRes.data];
  let pId = planRes.data.parentRevisionId;
  while (pId && history.length < 10) {
    const parentRes = await readPlan(firstTask.id, pId);
    if (!parentRes.ok) break;
    history.push(parentRes.data);
    pId = parentRes.data.parentRevisionId;
  }
  state.planRevisions = history;
}

/** 批量装载实体结果列表。 */
function populateEntityLists(rolesRes: any, assignRes: any, srcRes: any, obsRes: any): void {
  if (rolesRes.ok) state.roles = [...rolesRes.data.items];
  if (assignRes.ok) state.assignments = [...assignRes.data.items];
  if (srcRes.ok) state.sources = [...srcRes.data.sources];
  if (obsRes.ok) state.observations = [...obsRes.data.items];
}

let offlineRetryTimer: ReturnType<typeof setTimeout> | undefined;

/** 当服务离线时调度有界自动重试，服务恢复后自动刷新界面。 */
function scheduleOfflineRetry(): void {
  if (offlineRetryTimer) return;
  offlineRetryTimer = setTimeout(/** 离线状态下定时自动重试一次刷新。 */ () => {
    offlineRetryTimer = undefined;
    if (state.isOffline) void refreshProjectData();
  }, 1000);
}

/** 从主进程与后台服务全量拉取刷新数据。 */
export async function refreshProjectData(): Promise<void> {
  try {
    const statusRes = await getSystemStatus();
    if (!statusRes.ok) {
      state.systemStatus = null; state.isOffline = true; scheduleOfflineRetry(); notifyState(); return;
    }
    if (offlineRetryTimer) { clearTimeout(offlineRetryTimer); offlineRetryTimer = undefined; }
    state.systemStatus = statusRes.data; state.isOffline = false;

    const projRes = await readProjectSnapshot();
    if (!projRes.ok || !projRes.data) {
      state.project = null; state.setupNotice = "unconfigured"; notifyState(); return;
    }
    state.project = projRes.data;
    if (state.setupNotice === "unconfigured") state.setupNotice = null;
    if (state.directoryGrant?.normalizedPath) state.selectedDirectoryPath = state.directoryGrant.normalizedPath;

    const pId = state.project.project.id;
    const [tasksRes, rolesRes, assignRes, srcRes, obsRes] = await Promise.all([
      listTasks(pId), listRoles(pId), listAssignments(pId), readSources(pId), listObservations(pId, 50)
    ]);
    populateEntityLists(rolesRes, assignRes, srcRes, obsRes);
    if (tasksRes.ok) await syncFirstTaskPlan(tasksRes.data.items);
  } catch {
    state.isOffline = true; scheduleOfflineRetry();
  }
  notifyState();
}

/** 进入角色更名对话框。 */
function handleEditRole(el: HTMLElement): void {
  state.editingRole = { id: el.dataset.id ?? "", name: el.dataset.name ?? "", duty: el.dataset.duty ?? "", revision: Number(el.dataset.rev ?? "1") };
  state.roleError = null; state.activeDialog = "role-rename"; notifyState();
}

/** 提交角色更名并向后台提交新修订版本。 */
async function handleSubmitRoleRename(): Promise<void> {
  if (!startInFlight("角色更名")) return;
  try {
    const name = getInputValue("role-name-input");
    const duty = getInputValue("role-duty-input");
    if (!name) { state.roleError = "角色名称不能为空"; notifyState(); return; }
    if (!state.project?.project.id || !state.editingRole) return;
    const res = await saveRole({
      projectId: state.project.project.id, roleId: state.editingRole.id, name, description: duty, enabled: true
    }, state.editingRole.revision);
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      state.activeDialog = null; state.editingRole = null; state.roleError = null;
      showToast("角色更名成功，历史归属保持不变"); await refreshProjectData(); return;
    }
    state.roleError = res.error === "CONFLICT_VERSION" ? "该角色已有更新版本，请刷新后重试" : `更名失败：${res.message}`;
    notifyState();
  } finally {
    endInFlight();
  }
}

/** 切换角色的启用或停用状态。 */
async function handleToggleRole(el: HTMLElement): Promise<void> {
  if (!startInFlight("切换角色状态")) return;
  try {
    const roleId = el.dataset.id;
    const rev = Number(el.dataset.rev ?? "1");
    const currentEnabled = el.dataset.enabled === "true";
    const targetRole = state.roles.find(/** 查找指定目标角色。 */ (r) => r.id === roleId);
    if (!targetRole || !state.project?.project.id) return;
    const res = await saveRole({
      projectId: state.project.project.id, roleId: targetRole.id, name: targetRole.name, description: targetRole.description, enabled: !currentEnabled
    }, rev);
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      showToast(currentEnabled ? "角色已停用（历史归属保留）" : "角色已重新启用"); await refreshProjectData();
    } else {
      showToast(`切换状态失败：${res.message}`);
    }
  } finally {
    endInFlight();
  }
}

/** 格式化任务保存失败原因。 */
function formatTaskError(res: { error: string; message: string }): string {
  const msg = res.message.toLowerCase();
  return (res.error === "INVALID_INPUT" && (msg.includes("cycle") || msg.includes("depend")))
    ? "保存失败：不能将自身设为前置依赖，且不能形成循环依赖"
    : `保存任务失败：${res.message}`;
}

/** 处理登记新任务。 */
async function handleSubmitAddTask(): Promise<void> {
  if (!startInFlight("登记任务")) return;
  try {
    const name = getInputValue("task-name-input");
    const taskType = (getInputValue("task-type-select") as any) || "feature";
    const scope = getInputValue("task-scope-input");
    const dependsOn = getInputValue("task-depends-select");
    state.newTaskDraft = { name, taskType, scope, dependsOn };
    if (!name) { state.taskError = "任务名称不能为空"; notifyState(); return; }
    if (!state.project?.project.id) return;
    const res = await saveTask({
      projectId: state.project.project.id, cycleId: state.project.cycles[0]?.id ?? "CYCLE-01",
      name, taskType, scope, dependsOnTaskIds: dependsOn ? [dependsOn] : []
    });
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      state.activeDialog = null; state.taskError = null; state.newTaskDraft = null;
      showToast("任务登记成功，依赖关系已确立"); await refreshProjectData();
    } else {
      state.taskError = formatTaskError(res); notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理提交计划新修订。 */
async function handleSubmitPlanRev(): Promise<void> {
  if (!startInFlight("提交计划修订")) return;
  try {
    const versionLabel = getInputValue("new-plan-ver", "v0.2");
    const originNote = getInputValue("new-plan-note");
    const content = (document.getElementById("new-plan-content") as HTMLTextAreaElement | null)?.value ?? "";
    state.newPlanRevDraft = { versionLabel, originNote, content };
    const bytes = new TextEncoder().encode(content).length;
    if (bytes > 2 * 1024 * 1024) {
      state.planRevisionError = `计划文本大小 (${bytes} 字节) 超过 2 MiB 上限，已被拒绝`; notifyState(); return;
    }
    const res = await savePlanRevision({
      taskId: state.project?.tasks[0]?.id ?? "TASK-01", documentId: "DOC-PLAN",
      versionLabel, originNote, content, parentRevisionId: state.planRevision?.id ?? null,
      stages: state.planRevision?.stages ?? []
    });
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      state.activeDialog = null; state.planRevisionError = null; state.newPlanRevDraft = null;
      showToast("计划新修订已保存，历史版本保持只读"); await refreshProjectData();
    } else {
      state.planRevisionError = `保存修订失败：${res.message}`; notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理新增角色提交。 */
async function handleSubmitAddRole(): Promise<void> {
  if (!startInFlight("新增角色")) return;
  try {
    const name = getInputValue("add-role-name");
    const duty = getInputValue("add-role-duty");
    if (!name) { state.addRoleError = "角色名称不能为空"; notifyState(); return; }
    if (!state.project?.project.id) return;
    const res = await saveRole({ projectId: state.project.project.id, name, description: duty, enabled: true });
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      state.activeDialog = null; state.addRoleError = null;
      showToast("角色新增成功，已分配唯一持久编号"); await refreshProjectData();
    } else {
      state.addRoleError = `新增角色失败：${res.message}`; notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 打开角色任职建立弹窗。 */
function handleOpenAssignRole(el: HTMLElement): void {
  const targetRole = state.roles.find(/** 查找待任职角色。 */ (r) => r.id === el.dataset.id);
  if (!targetRole) return;
  state.assigningRole = targetRole; state.activeDialog = "assignRole"; state.assignError = null; notifyState();
}

/** 处理建立新任职。 */
async function handleSubmitSaveAssignment(): Promise<void> {
  if (!startInFlight("建立任职")) return;
  try {
    if (!state.project?.project.id || !state.assigningRole) return;
    const actor = {
      id: null, displayName: getInputValue("assign-actor-name", "新执行者"),
      tool: getInputValue("assign-tool", "dsh"), model: getInputValue("assign-model", "none"),
      environment: getInputValue("assign-env", "本地环境")
    };
    const res = await saveAssignment({
      projectId: state.project.project.id, taskId: state.project.tasks[0]?.id ?? "TASK-01",
      roleId: state.assigningRole.id, actor, scope: getInputValue("assign-scope", "全项目范围"),
      grantedBasis: getInputValue("assign-basis", "DEC-20261011-001"),
      startsAt: new Date().toISOString(), endsAt: null, predecessorId: null
    });
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      state.activeDialog = null; state.assignError = null;
      showToast("任职建立成功，执行者已绑定"); await refreshProjectData();
    } else {
      state.assignError = `建立任职失败：${res.message}`; notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理结束当前任职。 */
async function handleSubmitEndAssignment(el: HTMLElement): Promise<void> {
  if (!startInFlight("结束任职") || !el.dataset.assignId) return;
  try {
    const res = await endAssignment({
      assignmentId: el.dataset.assignId, endedAt: new Date().toISOString(), reason: "任期结束或正常轮换"
    }, Number(el.dataset.assignRev ?? "1"));
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      state.activeDialog = null; showToast("任职已结束，历史归属保持不变"); await refreshProjectData();
    } else {
      state.assignError = `结束任职失败：${res.message}`; notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理未知操作结果查询。 */
async function handleQueryOperationResult(): Promise<void> {
  if (!state.lastRequestId) { showToast("暂无可查询的操作编号"); return; }
  const res = await getOperationResult(state.lastRequestId);
  showToast(res.ok ? `操作已确认完成 (请求编号: ${state.lastRequestId.slice(0, 8)})` : `查询结果：${res.message}`);
  if (res.ok) await refreshProjectData();
}

/** 切换工具来源的启用与停用。 */
async function handleToggleSource(el: HTMLElement): Promise<void> {
  if (!startInFlight("切换来源状态")) return;
  try {
    const sourceId = el.dataset.sourceId;
    const rev = Number(el.dataset.rev ?? "1");
    const currentEnabled = el.dataset.enabled === "true";
    if (!sourceId || !state.project?.project.id) return;
    const res = await setSourceEnabled({
      projectId: state.project.project.id, sourceId, enabled: !currentEnabled,
      ...(currentEnabled ? {} : { discoverySeconds: 120 })
    }, rev);
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      showToast(currentEnabled ? "工具来源已停用（历史观察保留）" : "工具来源已启用"); await refreshProjectData();
    } else {
      showToast(`切换来源失败：${res.message}`);
    }
  } finally {
    endInFlight();
  }
}

/** 打开工作记录详情只读查看抽屉。 */
function handleOpenRecordDetail(el: HTMLElement): void {
  const recId = el.dataset.recordId || el.dataset.record;
  if (!recId) return;
  state.activeRecordId = recId; state.activeDialog = "recordDetail"; notifyState();
}

/** 提交运行与阶段人工绑定。 */
async function handleSubmitBindRun(): Promise<void> {
  if (!startInFlight("绑定运行")) return;
  try {
    const projectId = state.project?.project.id;
    const sourceId = getInputValue("bind-source-id");
    if (!projectId) return;
    if (!sourceId) {
      state.bindError = "请先选择有效的已启用工具来源（无可用来源时禁止绑定）"; notifyState(); return;
    }
    const res = await bindRun({
      projectId, taskId: getInputValue("bind-task-id", state.project?.tasks[0]?.id ?? "TASK-001"),
      sourceId, sessionRef: getInputValue("bind-session-ref", "sess-20261013-004"),
      planRevisionId: state.planRevision?.id ?? "PLAN-REV-01",
      stageId: getInputValue("bind-stage-id", getInputValue("bind-target-stage", "1")),
      assignmentId: getInputValue("bind-assign-id", getInputValue("bind-target-role", "ASSIGN-001"))
    });
    if (res.requestId) state.lastRequestId = res.requestId;
    if (res.ok) {
      state.activeDialog = null; state.bindError = null;
      showToast("运行阶段绑定成功（工具记录，阶段由人工关联）"); await refreshProjectData();
    } else {
      state.bindError = `绑定失败：${res.message}`; notifyState();
    }
  } finally {
    endInFlight();
  }
}

/** 处理模态弹窗与修订选择控制动作。 */
function handleModalControlAction(action: string, target?: HTMLElement): boolean {
  if (action === "open-plan-doc") { state.selectedPlanRevisionId = state.planRevision?.id ?? null; state.activeDialog = "plan"; }
  else if (action === "select-plan-rev") { if (target?.dataset.revId) state.selectedPlanRevisionId = target.dataset.revId; }
  else if (action === "open-new-plan-rev") { state.activeDialog = "newPlanRev"; state.planRevisionError = null; }
  else if (action === "open-add-task") { state.activeDialog = "addTask"; state.taskError = null; }
  else if (action === "open-add-role") { state.activeDialog = "addRole"; state.addRoleError = null; }
  else if (action === "cancel-setup") { state.setupNotice = null; }
  else if (action === "close-dialog") { state.activeDialog = null; state.editingRole = null; state.assigningRole = null; state.activeRecordId = null; }
  else { return false; }
  notifyState(); return true;
}

/** 执行系统设置与页面导航相关动作。 */
function executeSystemAndNav(action: string): boolean {
  if (action === "nav-setup") { switchPage("setup"); return true; }
  if (action === "jump-records") { switchPage("records"); void refreshProjectData(); return true; }
  if (handleDashboardAction(action, { switchPage, setTab: /** 记录页签由调用方设置。 */ (tab: RecordTab) => { state.tab = tab; }, refresh: /** 重新拉取项目数据。 */ () => { void refreshProjectData(); } })) return true;
  if (action === "pick-dir") { void handlePickDirectory(); return true; }
  if (action === "save-setup") { void handleSaveSetup(); return true; }
  if (action === "retry-connection") { void refreshProjectData(); return true; }
  if (action === "query-operation-result") { void handleQueryOperationResult(); return true; }
  return false;
}

/** 执行角色配置相关动作。 */
function executeRoleActions(action: string, target?: HTMLElement): boolean {
  if (action === "edit-role" && target) { handleEditRole(target); return true; }
  if (action === "toggle-role" && target) { void handleToggleRole(target); return true; }
  if (action === "assign-role" && target) { handleOpenAssignRole(target); return true; }
  if (action === "submit-role-rename") { void handleSubmitRoleRename(); return true; }
  if (action === "submit-add-role") { void handleSubmitAddRole(); return true; }
  return false;
}

/** 执行任务登记与任职委派动作。 */
function executeTaskAndAssign(action: string, target?: HTMLElement): boolean {
  if (action === "submit-add-task") { void handleSubmitAddTask(); return true; }
  if (action === "submit-plan-revision") { void handleSubmitPlanRev(); return true; }
  if (action === "submit-save-assignment") { void handleSubmitSaveAssignment(); return true; }
  if (action === "submit-end-assignment" && target) { void handleSubmitEndAssignment(target); return true; }
  return false;
}

/** 执行真实来源、运行绑定与观测记录动作。 */
function executeSourceAndRecord(action: string, target?: HTMLElement): boolean {
  if (action === "toggle-source" && target) { void handleToggleSource(target); return true; }
  if (action === "open-record-detail" && target) { handleOpenRecordDetail(target); return true; }
  if (action === "confirm-bind" || action === "open-bind-run") {
    state.bindError = null; state.activeDialog = "bindRun"; notifyState(); return true;
  }
  if (action === "submit-bind-run") { void handleSubmitBindRun(); return true; }
  return false;
}

/** 分发页面各动作按钮的点击操作。 */
function executeAction(action: string, target?: HTMLElement): void {
  if (executeSystemAndNav(action) || handleModalControlAction(action, target)) return;
  if (executeRoleActions(action, target) || executeTaskAndAssign(action, target)) return;
  executeSourceAndRecord(action, target);
}

/** 绑定委托到整个 DOM 的全局点击事件。 */
function handleGlobalClick(e: MouseEvent): void {
  const target = (e.target as HTMLElement).closest<HTMLElement>("[data-page], [data-action], [data-tab], [data-step]");
  if (!target) return;
  if (target.dataset.page) { switchPage(target.dataset.page as AppPage); return; }
  if (target.dataset.tab) { state.tab = target.dataset.tab as RecordTab; notifyState(); return; }
  if (target.dataset.step) {
    state.expandedStepId = state.expandedStepId === target.dataset.step ? null : target.dataset.step;
    notifyState(); return;
  }
  if (target.dataset.action) executeAction(target.dataset.action, target);
}

/** 处理全局键盘快捷操作（Esc 键退出弹窗或抽屉）。 */
function handleGlobalKeydown(e: KeyboardEvent): void {
  if (e.key === "Escape" && (state.activeDialog || state.activeRecordId)) {
    state.activeDialog = null; state.activeRecordId = null; notifyState();
  }
}

/** 初始化并安装事件监听器。 */
export function initEventListeners(): void {
  document.addEventListener("click", handleGlobalClick);
  document.addEventListener("keydown", handleGlobalKeydown);
}
