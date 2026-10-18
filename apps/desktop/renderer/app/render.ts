/**
 * @file render.ts
 * @description 界面渲染调度器：组装骨架布局、挂载子页面视图与弹窗组件。
 */
import type { AppPage, AppState } from "./state.js";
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

/** 映射项目视图模型。 */
function toProjectViewModel(s: AppState): ProjectViewModel {
  return {
    id: s.project?.project.id ?? "PROJ-C01",
    name: s.project?.project.name ?? "myprojecttool",
    localPath: s.selectedDirectoryPath || (s.directoryGrant?.normalizedPath ?? "D:/myprojecttool"),
    remoteBackup: s.project?.project.remoteUrl ?? "https://github.com/fuchenwuhky/myprojecttool",
    remoteInternal: "未启用（合法为空）",
    revision: s.project?.project.revision ?? 1
  };
}

/** 将单个计划阶段转换为步骤展示模型。 */
function mapSingleStage(st: PlanStage, assignee: string): StepViewModel {
  return {
    id: String(st.ordinal),
    title: st.name,
    subtitle: st.completionCondition,
    status: st.ordinal === 1 ? "已提交" : st.ordinal === 2 ? "进行中" : "未开始",
    task: st.name,
    target: st.completionCondition,
    assignee,
    isCurrent: st.ordinal === 2,
    sourceLocation: st.sourceLocation
  };
}

/** 映射步骤列表视图模型。 */
function toStepViewModels(s: AppState): StepViewModel[] {
  if (s.planRevision && s.planRevision.stages.length > 0) {
    const assignee = s.assignments[0]?.actor.displayName ?? "后端开发 (dsh)";
    const list: StepViewModel[] = [];
    for (const st of s.planRevision.stages) {
      list.push(mapSingleStage(st, assignee));
    }
    return list;
  }
  return [
    { id: "1", title: "搭建项目结构与基础检查", subtitle: "完成项目初始配置与代码规范校验", status: "已提交", task: "基础框架搭建", target: "通过结构自检", assignee: "Codex 计划方", isCurrent: false, sourceLocation: "docs/work-items/2026/C01/route/RMP-20261012-002-C01-UI-v0.1.md#L40" },
    { id: "2", title: "制作桌面安装包与本地存储", subtitle: "让软件能在这台电脑安装，并保存项目资料", status: "进行中", task: "桌面端与存储施工", target: "独立验证通过", assignee: "后端开发 (dsh)", isCurrent: true, sourceLocation: "docs/work-items/2026/C01/route/RMP-20261012-002-C01-UI-v0.1.md#L41" },
    { id: "3", title: "保存任务与计划内容", subtitle: "实现任务分解、计划多版本保存与历史查阅", status: "未开始", task: "计划版本管理", target: "多版本不覆盖", assignee: "前端开发 (反重力)", isCurrent: false, sourceLocation: "docs/work-items/2026/C01/route/RMP-20261012-002-C01-UI-v0.1.md#L42" }
  ];
}

/** 将单条观察数据转换为记录展示模型。 */
function mapSingleRecord(obs: ObservationSummary): RecordViewModel {
  return {
    id: obs.id,
    title: obs.summary,
    summary: obs.summary,
    stageId: obs.bindingId,
    stageLabel: obs.bindingId ? "已关联步骤" : "尚未确认",
    source: obs.sourceId.includes("dsh") ? "dsh" : "manual",
    sourceLabel: obs.sourceId,
    time: (obs.occurredAt ?? obs.receivedAt).substring(11, 16) || "刚刚",
    kind: obs.kind,
    verified: !obs.pendingReview
  };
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
  return {
    id: src.id,
    name: `${src.toolName} ${src.toolVersion}`,
    status: src.enabled ? "正常可用" : "未开放远程端口",
    duty: src.entryKind,
    basis: src.capabilities.stageRecognition === "verified" ? "已验证可用" : "待验证",
    currentSession: discovery?.candidates[0]?.sessionRef ?? "未连接活动会话",
    runtimeDir: src.allowedRoot ?? "本机项目根目录"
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
  icon: "list" | "history" | "folder" | "users" | "tool",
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

/** 渲染当前主内容页面 HTML。 */
function buildActivePageHtml(s: AppState): string {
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

/** 构建计划文档只读查看弹窗 HTML。 */
function buildPlanDocModalHtml(s: AppState): string {
  if (s.activeDialog !== "plan") return "";
  const rev = s.planRevision;
  const ver = rev?.versionLabel ?? "v0.1";
  const num = rev?.revisionNumber ?? 1;
  const hash = rev?.contentHash ? rev.contentHash.substring(0, 16) + "…" : "未计算";
  const bytes = rev?.contentBytes ?? 0;
  const origin = rev?.originNote ?? "初始基线";
  const time = rev?.createdAt ? rev.createdAt.replace("T", " ").substring(0, 19) : "2026-10-18";

  return `<dialog id="plan-dialog" class="document-dialog" open>
    <div class="dialog-heading">
      <h2>工作计划原文文档</h2>
      <button class="text-button" data-action="close-dialog">${renderIcon("close")}</button>
    </div>
    <div class="dialog-tools" style="display: flex; gap: 16px; flex-wrap: wrap; padding: 10px 16px; background: #f7f7f8; border-bottom: 1px solid #e6e7e9; font-size: 12px; color: #686a70;">
      <span>版本：<strong style="color: #25262a;">${escapeHtml(ver)}</strong> (修订 #${num})</span>
      <span>哈希：<code>${escapeHtml(hash)}</code></span>
      <span>大小：${bytes} 字节</span>
      <span>来源：${escapeHtml(origin)}</span>
      <span>时间：${escapeHtml(time)}</span>
    </div>
    <div style="padding: 8px 16px; background: #fafafa; border-bottom: 1px solid #e6e7e9; font-size: 12px; color: #8c8e94;">
      ℹ 只读快照：依据 A04/A10 标准，历史版本不可篡改覆盖；任何新计划将作为新修订版本追加保存。
    </div>
    <div class="dialog-body">
      <pre style="white-space: pre-wrap; font-size: 13px; line-height: 1.6; font-family: monospace;">${escapeHtml(rev?.content ?? "暂无计划内容")}</pre>
    </div>
  </dialog>`;
}

/** 构建角色更名与职责编辑弹窗 HTML。 */
function buildRoleRenameModalHtml(s: AppState): string {
  if (s.activeDialog !== "role-rename" || !s.editingRole) return "";
  const role = s.editingRole;
  const errHtml = s.roleError ? `<div class="notice danger" style="margin-bottom: 12px;">${escapeHtml(s.roleError)}</div>` : "";

  return `<dialog id="role-rename-dialog" class="document-dialog" open style="max-width: 520px;">
    <div class="dialog-heading">
      <h2>分工角色更名与职责调整</h2>
      <button class="text-button" data-action="close-dialog">${renderIcon("close")}</button>
    </div>
    <div style="padding: 16px 20px;">
      ${errHtml}
      <div style="margin-bottom: 12px; font-size: 12px; color: #686a70;">
        角色稳定标识：<code>${escapeHtml(role.id)}</code> · 当前修订版本：#${role.revision}
      </div>
      <div class="field" style="margin-bottom: 12px;">
        <label for="role-rename-name" style="display: block; font-size: 13px; font-weight: 500; margin-bottom: 4px;">角色名称</label>
        <input id="role-rename-name" type="text" value="${escapeHtml(role.name)}" maxlength="100" style="width: 100%; padding: 8px 10px; border: 1px solid #d7d9dc; border-radius: 6px; font-size: 13px;">
      </div>
      <div class="field" style="margin-bottom: 14px;">
        <label for="role-rename-duty" style="display: block; font-size: 13px; font-weight: 500; margin-bottom: 4px;">职责与范围说明</label>
        <textarea id="role-rename-duty" rows="3" maxlength="300" style="width: 100%; padding: 8px 10px; border: 1px solid #d7d9dc; border-radius: 6px; font-size: 13px; resize: vertical;">${escapeHtml(role.duty)}</textarea>
      </div>
      <div style="padding: 8px 12px; background: #f5f6f7; border-radius: 6px; font-size: 12px; color: #686a70; margin-bottom: 16px;">
        合规保障：依据 A05 标准，更名仅更新角色当前名称与修订版，已绑定的历史任职、工作记录与审计日志均锁定保留原有归属，不被改写。
      </div>
      <div style="display: flex; justify-content: flex-end; gap: 8px;">
        <button class="button outline" data-action="close-dialog">取消</button>
        <button class="button primary" data-action="submit-role-rename">保存更名</button>
      </div>
    </div>
  </dialog>`;
}

/** 构建弹窗与 Toast HTML。 */
function buildOverlaysHtml(s: AppState): string {
  const planModal = buildPlanDocModalHtml(s);
  const roleModal = buildRoleRenameModalHtml(s);
  const toastHtml = s.toastMessage ? `<div class="toast" role="status">${escapeHtml(s.toastMessage)}</div>` : "";
  return planModal + roleModal + toastHtml;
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
