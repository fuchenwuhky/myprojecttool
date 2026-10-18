/**
 * @file events.ts
 * @description 界面事件总线：绑定用户交互、表单提交与安全桥接调度。
 */
import type { AppPage, RecordTab } from "./state.js";
import { state, notifyState } from "./state.js";
import {
  chooseProjectDirectory,
  saveProject,
  readProjectSnapshot,
  getSystemStatus,
  listTasks,
  readPlan,
  listRoles,
  listAssignments,
  readSources,
  listObservations
} from "./bridge.js";

let toastTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * 弹出短暂操作反馈提示。
 * @param msg 提示文本
 */
export function showToast(msg: string): void {
  state.toastMessage = msg;
  notifyState();
  if (toastTimer) clearTimeout(toastTimer);
  /** 倒计时后自动清除提示文本。 */
  function autoClear(): void {
    state.toastMessage = null;
    notifyState();
  }
  toastTimer = setTimeout(autoClear, 3000);
}

/**
 * 切换主导航页面。
 * @param page 目标页面
 */
export function switchPage(page: AppPage): void {
  state.page = page;
  notifyState();
}

/**
 * 处理选择文件夹原生授权。
 */
async function handlePickDirectory(): Promise<void> {
  const result = await chooseProjectDirectory("项目根目录授权");
  if (!result.ok) {
    state.setupNotice = "permission_denied";
    notifyState();
    return;
  }
  if (result.data.cancelled) {
    return;
  }
  if (result.data.grant) {
    state.directoryGrant = result.data.grant;
    state.selectedDirectoryPath = result.data.grant.normalizedPath;
    state.setupNotice = null;
    notifyState();
  }
}

/**
 * 保存项目设置与目录授权。
 */
async function handleSaveSetup(): Promise<void> {
  const nameInput = document.getElementById("proj-name") as HTMLInputElement | null;
  const remoteInput = document.getElementById("proj-remote") as HTMLInputElement | null;
  const name = nameInput?.value.trim() || "myprojecttool";
  const remoteUrl = remoteInput?.value.trim() || null;
  const grantId = state.directoryGrant?.id ?? state.project?.project.directoryGrantId;

  if (!grantId) {
    showToast("请先点击【选择文件夹】完成目录授权");
    return;
  }

  state.setupNotice = "saving";
  notifyState();

  const expectedRev = state.project?.project.revision;
  const result = await saveProject(
    { name, remoteKind: "personal", remoteUrl, directoryGrantId: grantId, cycleLabel: "第一周期" },
    expectedRev
  );

  if (result.ok) {
    state.setupNotice = null;
    showToast("项目设置已成功保存落库");
    await refreshProjectData();
    return;
  }

  if (result.error === "CONFLICT_VERSION" || result.error === "CONFLICT_REQUEST") {
    state.setupNotice = "conflict";
  } else if (result.error === "PERMISSION_DENIED" || result.error === "SCOPE_DENIED") {
    state.setupNotice = "permission_denied";
  } else {
    state.setupNotice = null;
    showToast(`保存失败：${result.message}`);
  }
  notifyState();
}

/**
 * 读取关联的计划文档与角色分工。
 * @param pId 项目标识
 */
async function loadPlanAndRoles(pId: string): Promise<void> {
  const [tasksRes, rolesRes, assignRes] = await Promise.all([
    listTasks(pId),
    listRoles(pId),
    listAssignments(pId)
  ]);
  if (tasksRes.ok && tasksRes.data.items[0]) {
    const planRes = await readPlan(tasksRes.data.items[0].id);
    if (planRes.ok) state.planRevision = planRes.data;
  }
  if (rolesRes.ok) state.roles = [...rolesRes.data.items];
  if (assignRes.ok) state.assignments = [...assignRes.data.items];
}

/**
 * 读取工具来源与观测记录数据。
 * @param pId 项目标识
 */
async function loadSourcesAndObservations(pId: string): Promise<void> {
  const [srcRes, obsRes] = await Promise.all([
    readSources(pId),
    listObservations(pId, 50)
  ]);
  if (srcRes.ok) {
    state.sources = [...srcRes.data.sources];
    state.discovery = srcRes.data.discovery;
  }
  if (obsRes.ok) state.observations = [...obsRes.data.items];
}

/**
 * 全量刷新后台数据快照。
 */
export async function refreshProjectData(): Promise<void> {
  try {
    const statusRes = await getSystemStatus();
    if (!statusRes.ok) {
      state.isOffline = true;
      notifyState();
      return;
    }
    state.systemStatus = statusRes.data;
    state.isOffline = false;

    const projRes = await readProjectSnapshot();
    if (!projRes.ok) {
      state.project = null;
      state.setupNotice = "unconfigured";
      notifyState();
      return;
    }
    state.project = projRes.data;
    state.selectedDirectoryPath = projRes.data.project.directoryGrantId ? "D:/myprojecttool" : "";
    state.setupNotice = null;

    const pId = projRes.data.project.id;
    await Promise.all([loadPlanAndRoles(pId), loadSourcesAndObservations(pId)]);
  } catch {
    state.isOffline = true;
  }
  notifyState();
}

/**
 * 分发页面各动作按钮的点击操作。
 * @param action 动作标识字符串
 */
function executeAction(action: string): void {
  switch (action) {
    case "nav-setup": switchPage("setup"); break;
    case "jump-records": switchPage("records"); break;
    case "pick-dir": void handlePickDirectory(); break;
    case "save-setup": void handleSaveSetup(); break;
    case "retry-connection": void refreshProjectData(); break;
    case "open-plan-doc": state.activeDialog = "plan"; notifyState(); break;
    case "close-dialog": state.activeDialog = null; notifyState(); break;
    case "cancel-setup": state.setupNotice = null; notifyState(); break;
    default: break;
  }
}

/**
 * 绑定委托到整个 DOM 的全局点击事件。
 * @param e 点击事件
 */
function handleGlobalClick(e: MouseEvent): void {
  const target = (e.target as HTMLElement).closest<HTMLElement>("[data-page], [data-action], [data-tab]");
  if (!target) return;

  if (target.dataset.page) {
    switchPage(target.dataset.page as AppPage);
    return;
  }
  if (target.dataset.tab) {
    state.tab = target.dataset.tab as RecordTab;
    notifyState();
    return;
  }
  if (target.dataset.action) {
    executeAction(target.dataset.action);
  }
}

/**
 * 初始化并安装事件监听器。
 */
export function initEventListeners(): void {
  document.addEventListener("click", handleGlobalClick);
}
