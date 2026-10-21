/**
 * @file render.ts
 * @description 界面渲染调度器：组装骨架布局、挂载子页面视图与弹窗组件。
 */
import type { AppPage, AppState } from "./state.js";
import { renderDashboardView, type DashboardViewModel } from "../../../../packages/ui/src/views/dashboard/view.js";
import { state } from "./state.js";
import type {
  ProjectViewModel,
  StepViewModel,
  RecordViewModel,
  RoleViewModel,
  SourceViewModel
} from "../../../../packages/ui/src/types/models.js";
import type { PlanStage } from "../../../../packages/contracts/project/plan.js";
import type { Role, AssignmentView } from "../../../../packages/contracts/identity/identity.js";
import type { Source, DiscoveryState } from "../../../../packages/contracts/identity/source.js";
import type { ObservationSummary } from "../../../../packages/contracts/observation/observation.js";
import { renderPlanView } from "../../../../packages/ui/src/views/plan.js";
import { renderRecordsView } from "../../../../packages/ui/src/views/records.js";
import { renderSetupView } from "../../../../packages/ui/src/views/setup.js";
import { renderRolesView } from "../../../../packages/ui/src/views/roles.js";
import { renderSourcesView } from "../../../../packages/ui/src/views/sources.js";
import { renderIcon } from "../../../../packages/ui/src/components/icons.js";
import { escapeHtml } from "../../../../packages/ui/src/components/common.js";
import {
  buildPlanDocModalHtml,
  buildNewPlanRevModalHtml,
  buildRoleRenameModalHtml,
  buildAddRoleModalHtml,
  buildAssignRoleModalHtml,
  buildAddTaskModalHtml,
  buildRecordDetailDrawerHtml,
  buildBindRunModalHtml
} from "./modals.js";

/** 映射项目视图模型。 */
function toProjectViewModel(s: AppState): ProjectViewModel {
  return {
    id: s.project?.project.id ?? "PROJ-C01",
    name: s.project?.project.name ?? "myprojecttool",
    localPath: s.selectedDirectoryPath || (s.directoryGrant?.normalizedPath ?? ""),
    remoteBackup: s.project?.project.remoteUrl ?? "https://github.com/fuchenwuhky/myprojecttool",
    remoteInternal: "未启用（合法为空）",
    revision: s.project?.project.revision ?? 1
  };
}

/** 将单个计划阶段转换为步骤展示模型。 */
function mapSingleStage(st: PlanStage, assignee: string, taskType?: string, dependsOn?: string): StepViewModel {
  return {
    id: String(st.ordinal),
    title: st.name,
    subtitle: st.completionCondition,
    status: st.ordinal === 1 ? "已提交" : st.ordinal === 2 ? "进行中" : "未开始",
    task: st.name,
    target: st.completionCondition,
    assignee,
    isCurrent: st.ordinal === 2,
    sourceLocation: st.sourceLocation,
    taskType,
    dependsOn
  };
}

/** 解析阶段对应的任务类型与依赖说明。 */
function resolveStageTaskMeta(st: PlanStage, matchedTask?: any): { taskType: string; dependsOn?: string | undefined } {
  const taskType = matchedTask ? matchedTask.taskType : (st.ordinal === 1 ? "document" : "feature");
  let dependsOn: string | undefined;
  if (matchedTask && matchedTask.dependsOnTaskIds.length > 0) {
    dependsOn = `依赖任务编号：${matchedTask.dependsOnTaskIds.join(", ")}`;
  } else if (st.ordinal > 1) {
    dependsOn = `依赖阶段 #${st.ordinal - 1}`;
  }
  return { taskType, dependsOn };
}

/** 映射步骤列表视图模型。 */
function toStepViewModels(s: AppState): StepViewModel[] {
  const tasks = s.project?.tasks ?? [];
  if (s.planRevision && s.planRevision.stages.length > 0) {
    const assignee = s.assignments[0]?.actor.displayName ?? "后端开发 (dsh)";
    const list: StepViewModel[] = [];
    let i = 0;
    for (const st of s.planRevision.stages) {
      const meta = resolveStageTaskMeta(st, tasks[i++]);
      list.push(mapSingleStage(st, assignee, meta.taskType, meta.dependsOn));
    }
    return list;
  }
  return [
    { id: "1", title: "搭建项目结构与基础检查", subtitle: "完成项目初始配置与代码规范校验", status: "已提交", task: "基础框架搭建", target: "通过结构自检", assignee: "Codex 计划方", isCurrent: false, sourceLocation: "docs/work-items/2026/C01/route/RMP-20261012-002-C01-UI-v0.1.md#L40", taskType: "document", dependsOn: "无前置依赖" },
    { id: "2", title: "制作桌面安装包与本地存储", subtitle: "让软件能在这台电脑安装，并保存项目资料", status: "进行中", task: "桌面端与存储施工", target: "独立验证通过", assignee: "后端开发 (dsh)", isCurrent: true, sourceLocation: "docs/work-items/2026/C01/route/RMP-20261012-002-C01-UI-v0.1.md#L41", taskType: "feature", dependsOn: "依赖任务 #1 基础框架搭建" },
    { id: "3", title: "保存任务与计划内容", subtitle: "实现任务分解、计划多版本保存与历史查阅", status: "未开始", task: "计划版本管理", target: "多版本不覆盖", assignee: "前端开发 (反重力)", isCurrent: false, sourceLocation: "docs/work-items/2026/C01/route/RMP-20261012-002-C01-UI-v0.1.md#L42", taskType: "feature", dependsOn: "依赖任务 #2 桌面端与存储施工" }
  ];
}

/** 将单条观察数据转换为记录展示模型。 */
function mapSingleRecord(obs: ObservationSummary): RecordViewModel {
  const isManual = obs.bindingId !== null && !obs.sourceId.includes("system");
  return {
    id: obs.id,
    title: obs.summary,
    summary: obs.summary,
    stageId: obs.bindingId,
    stageLabel: obs.bindingId ? "已关联步骤" : "等你确认",
    source: obs.sourceId.includes("dsh") ? "dsh" : "manual",
    sourceLabel: obs.sourceId,
    time: obs.occurredAt ? obs.occurredAt.substring(11, 16) : (obs.receivedAt.substring(11, 16) || "刚刚"),
    kind: obs.kind,
    verified: !obs.pendingReview,
    occurredAt: obs.occurredAt,
    collectedAt: obs.receivedAt,
    sessionRef: obs.sessionRef,
    runId: obs.runId,
    isManualStage: isManual
  };
}

/** 映射能力状态字段。 */
function mapCapState(st?: string): "未知" | "待验证" | "已验证可用" | "不支持" {
  if (st === "verified") return "已验证可用";
  if (st === "unverified") return "待验证";
  if (st === "unsupported") return "不支持";
  return "未知";
}

/** 映射观察记录视图模型。 */
function toRecordViewModels(s: AppState): RecordViewModel[] {
  const list: RecordViewModel[] = [];
  for (const obs of s.observations) {
    list.push(mapSingleRecord(obs));
  }
  return list;
}

/** 将单个角色与任职关联转换为角色展示模型。 */
function mapSingleRole(r: Role, assignments: AssignmentView[]): RoleViewModel {
  let matchedView: AssignmentView | undefined;
  for (const a of assignments) {
    if (a.role.id === r.id) {
      matchedView = a;
      break;
    }
  }
  return {
    id: r.id,
    roleId: r.id,
    name: r.name,
    status: r.enabled ? "启用中" : "已停用",
    duty: r.description,
    assignee: matchedView ? `${matchedView.actor.displayName} (${matchedView.actor.tool})` : "尚未指定",
    workspace: matchedView?.actor.environment ?? "本地工作目录",
    scope: matchedView?.assignment.scope ?? "本周期范围内",
    history: r.revision > 1 ? `第 ${r.revision} 版（曾有更名，旧归属已锁定保留）` : "初始版本（无更名变更）",
    revision: r.revision
  };
}

/** 映射角色列表视图模型。 */
function toRoleViewModels(s: AppState): RoleViewModel[] {
  if (s.roles.length > 0) {
    const list: RoleViewModel[] = [];
    for (const r of s.roles) {
      list.push(mapSingleRole(r, s.assignments));
    }
    return list;
  }
  return [
    { id: "ROLE-001", roleId: "ROLE-001", name: "后端开发", status: "启用中", duty: "系统服务、持久化存储与 dsh 插件通信", assignee: "dsh + deepseek", workspace: "D:/myprojecttool-worktrees/C01-BE", scope: "backend/C01", history: "无更名变更", revision: 1 },
    { id: "ROLE-002", roleId: "ROLE-002", name: "前端开发", status: "启用中", duty: "桌面界面组件、视图状态与桥接交互", assignee: "反重力 + Gemini", workspace: "D:/myprojecttool-worktrees/C01-UI", scope: "frontend/C01", history: "无更名变更", revision: 1 }
  ];
}

/** 将单个工具来源转换为来源展示模型。 */
function mapSingleSource(src: Source, discovery: DiscoveryState | null): SourceViewModel {
  const caps = src.capabilities;
  return {
    id: src.id,
    name: src.toolName,
    version: src.toolVersion,
    status: src.enabled ? (src.connectionState === "observable" ? "正常可用" : "手动记录模式") : "已停用",
    duty: src.entryKind,
    basis: src.lastVerifiedAt ? `已于 ${src.lastVerifiedAt.substring(0, 10)} 独立验证` : "待下阶段验证",
    currentSession: discovery?.candidates[0]?.sessionRef ?? "未连接活动会话",
    runtimeDir: src.allowedRoot ?? "本机项目根目录",
    allowedRoot: src.allowedRoot,
    enabled: src.enabled,
    revision: src.revision,
    capabilities: {
      eventIdentity: mapCapState(caps?.eventIdentity),
      stageRecognition: mapCapState(caps?.stageRecognition),
      backfill: mapCapState(caps?.backfill),
      fieldSummary: mapCapState(caps?.fieldSummary)
    }
  };
}

/** 映射工具来源视图模型。 */
function toSourceViewModels(s: AppState): SourceViewModel[] {
  if (s.sources.length > 0) {
    const list: SourceViewModel[] = [];
    for (const src of s.sources) {
      list.push(mapSingleSource(src, s.discovery));
    }
    return list;
  }
  return [
    { id: "SRC-001", name: "dsh 监控插件 0.2.5", status: "正常可用", duty: "本地命令行与会话生命周期探测", basis: "已通过 H03 真实验证", currentSession: "sess-20261018-001", runtimeDir: "D:/myprojecttool" },
    { id: "SRC-002", name: "反重力客户端", status: "未开放远程端口", duty: "界面操作与编辑活动观测", basis: "待下阶段验证", currentSession: "未连接活动会话", runtimeDir: "D:/myprojecttool-worktrees/C01-UI" }
  ];
}

/** 计算待人工确认记录的条数。 */
function countPending(observations: ObservationSummary[]): number {
  let count = 0;
  for (const o of observations) {
    if (o.pendingReview) count += 1;
  }
  return count;
}

/** 构建单项导航按钮 HTML。 */
function buildNavItem(
  target: AppPage,
  label: string,
  icon: "home" | "list" | "history" | "folder" | "users" | "tool",
  s: AppState
): string {
  const isSelected = target === s.page;
  const count = target === "records" ? countPending(s.observations) : 0;
  const selectedCls = isSelected ? "selected" : "";
  const ariaCurrent = isSelected ? 'aria-current="page"' : "";
  const badgeHtml = count > 0 ? `<span class="nav-count">${count}</span>` : "";
  return `<button class="nav-item ${selectedCls}" data-page="${target}" ${ariaCurrent}>
    ${renderIcon(icon)}<span>${label}</span>${badgeHtml}
  </button>`;
}

/** 构建侧边导航栏 HTML。 */
function buildSidebarHtml(s: AppState): string {
  const projectName = s.project?.project.name ?? "myprojecttool";
  const statusText = s.isOffline ? "暂时连接不上" : s.systemStatus ? `服务正常 (PID ${s.systemStatus.servicePid})` : "服务连接中";

  return `<aside class="sidebar" aria-label="项目导航">
    <div class="brand">
      <span class="brand-mark">${renderIcon("layers")}</span>
      <span>开发进度</span>
    </div>
    <button class="project-switch" data-action="nav-setup" aria-label="查看项目设置">
      <span class="project-avatar">${escapeHtml(projectName.charAt(0))}</span>
      <span><strong>${escapeHtml(projectName)}</strong><small>我的开发工具</small></span>
      <span class="project-chevron">${renderIcon("chevron")}</span>
    </button>
    <div class="nav-label">第一周期</div>
    <nav aria-label="周期任务">
      ${buildNavItem("dashboard", "工作台", "home", s)}
        ${buildNavItem("plan", "工作计划", "list", s)}
      ${buildNavItem("records", "工作记录", "history", s)}
    </nav>
    <div class="sidebar-secondary">
      <span class="nav-label">项目设置</span>
      ${buildNavItem("setup", "项目文件夹", "folder", s)}
      ${buildNavItem("roles", "成员与分工", "users", s)}
      ${buildNavItem("sources", "工具关联", "tool", s)}
    </div>
    <div class="sidebar-bottom">
      <div class="draft-note"><span class="small-dot ${s.isOffline ? "" : "dark"}"></span>MyProjectTool C01<span>${escapeHtml(statusText)}</span></div>
    </div>
  </aside>`;
}

/** 构建顶部栏 HTML。 */
function buildTopbarHtml(s: AppState): string {
  const projectName = s.project?.project.name ?? "myprojecttool";
  return `<header class="topbar">
    <div class="breadcrumb">
      ${renderIcon("folder")}<span>${escapeHtml(projectName)}</span>
      <span class="slash">/</span><span>第一周期</span>
    </div>
    <span class="demo-label">内部验证版 · v0.1.0</span>
  </header>`;
}

/** 构建离线告警横幅 HTML。 */
function buildOfflineNoticeHtml(s: AppState): string {
  if (!s.isOffline) return "";
  return `<div id="connection-notice" class="notice danger" role="status">
    ${renderIcon("alert")}
    <div><strong>暂时连接不上后台服务</strong><p>本地服务进程异常或尚未就绪，展示为离线缓存数据。写入操作已被阻止。</p></div>
    <button class="button subtle" data-action="retry-connection">重试连接</button>
  </div>`;
}


/** 把 ISO 时间格式化成 HH:mm，供看板与最近记录展示。 */
function shortTime(iso: string | null): string {
  if (iso === null || iso.length < 16) return "未提供";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "未提供";
  const pad = /** 两位补零。 */ (value: number): string => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 汇总工作台视图模型：全部指标取自当前状态，不新增请求。 */
function toDashboardViewModel(s: AppState): DashboardViewModel {
  const records = s.observations;
  const today = new Date().toDateString();
  const todayCount = records.filter(/** 发生时间在今天的记录。 */ (item) => item.occurredAt !== null
    && new Date(item.occurredAt).toDateString() === today).length;
  const pendingCount = records.filter(/** 等人工确认的记录。 */ (item) => item.pendingReview).length;
  const anomalyCount = records.filter(/** 发生时间缺失或重复的记录。 */ (item) => item.occurredAt === null
    || item.duplicateCount > 0).length;
  const enabledSources = s.sources.filter(/** 当前启用中的来源。 */ (item) => item.enabled).length;
  const steps = s.planRevision?.stages ?? [];
  const recent = [...records]
    .sort(/** 最近的排前面。 */ (a, b) => (b.receivedAt ?? "").localeCompare(a.receivedAt ?? ""))
    .slice(0, 5)
    .map(/** 转成看板行。 */ (item) => ({ id: item.id, summary: item.summary,
      occurredText: shortTime(item.occurredAt), pending: item.pendingReview }));
  const first = recent[0];
  const lastAt = first === undefined ? "暂无" : first.occurredText;
  return {
    projectName: s.project?.project.name ?? "",
    cycleName: "第一周期",
    serviceText: s.systemStatus === null ? "服务状态未知" : "服务正常",
    cards: [
      { title: "本周期步骤", value: `${steps.length} 步`, hint: "点击查看工作计划", action: "jump-plan", tone: "normal" },
      { title: "待核对记录", value: `${pendingCount} 条`, hint: pendingCount > 0 ? "需要你确认归属" : "暂无待处理",
        action: "jump-records-pending", tone: pendingCount > 0 ? "warn" : "ok" },
      { title: "今天活动", value: `${todayCount} 条`, hint: `最近 50 条中统计 · 最近发生 ${lastAt}`, action: "jump-records-today", tone: "normal" },
      { title: "采集状态", value: `${enabledSources} / ${s.sources.length}`, hint: "启用中的来源数", action: "jump-sources",
        tone: enabledSources > 0 ? "ok" : "warn" },
      { title: "数据健康", value: `${anomalyCount} 条异常`, hint: "发生时间缺失或重复", action: "jump-records",
        tone: anomalyCount > 0 ? "warn" : "ok" }
    ],
    recent
  };
}

/** 渲染当前主内容页面 HTML。 */
function buildActivePageHtml(s: AppState): string {
  if (s.page === "dashboard") {
    return renderDashboardView(toDashboardViewModel(s));
  }
  if (s.page === "plan") {
    return renderPlanView(toStepViewModels(s), toRecordViewModels(s), s.expandedStepId);
  }
  if (s.page === "records") {
    const records = toRecordViewModels(s);
    return renderRecordsView(records, s.tab);
  }
  if (s.page === "setup") {
    return renderSetupView({ project: toProjectViewModel(s), noticeType: s.setupNotice });
  }
  if (s.page === "roles") {
    return renderRolesView(toRoleViewModels(s));
  }
  return renderSourcesView(toSourceViewModels(s));
}

/** 构建弹窗与 Toast HTML。 */
function buildOverlaysHtml(s: AppState): string {
  let modalHtml = "";
  if (s.activeDialog === "plan") {
    modalHtml = buildPlanDocModalHtml(s);
  } else if (s.activeDialog === "newPlanRev") {
    modalHtml = buildNewPlanRevModalHtml(s);
  } else if (s.activeDialog === "role-rename") {
    modalHtml = buildRoleRenameModalHtml(s);
  } else if (s.activeDialog === "addRole") {
    modalHtml = buildAddRoleModalHtml(s);
  } else if (s.activeDialog === "assignRole") {
    modalHtml = buildAssignRoleModalHtml(s);
  } else if (s.activeDialog === "addTask") {
    modalHtml = buildAddTaskModalHtml(s);
  } else if (s.activeDialog === "recordDetail") {
    modalHtml = buildRecordDetailDrawerHtml(s);
  } else if (s.activeDialog === "bindRun") {
    modalHtml = buildBindRunModalHtml(s);
  }
  const toastHtml = s.toastMessage ? `<div class="toast" role="status">${escapeHtml(s.toastMessage)}</div>` : "";
  return modalHtml + toastHtml;
}

/** 渲染完整应用程序结构并挂载到 DOM。 */
export function renderApp(): void {
  const appEl = document.getElementById("app");
  if (!appEl) return;

  appEl.innerHTML = `
    ${buildSidebarHtml(state)}
    <div class="workspace">
      ${buildTopbarHtml(state)}
      <main id="main-content" tabindex="-1">
        <div class="content">
          ${buildOfflineNoticeHtml(state)}
          ${buildActivePageHtml(state)}
        </div>
      </main>
    </div>
    ${buildOverlaysHtml(state)}
  `;
}
