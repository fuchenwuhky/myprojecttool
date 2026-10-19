/**
 * @file modals.ts
 * @description 客户端桌面模态对话框构建器，遵循 A 版纯净无插图与严格安全转义标准。
 */
import type { AppState } from "./state.js";
import type { PlanRevision } from "../../../../packages/contracts/project/plan.js";
import { escapeHtml } from "../../../../packages/ui/src/components/common.js";
import { renderIcon } from "../../../../packages/ui/src/components/icons.js";

/** 构建历史计划修订版本切换标签栏。 */
function buildRevisionTabsHtml(revisions: readonly PlanRevision[], activeId: string): string {
  if (!revisions || revisions.length <= 1) return "";
  let html = '<div class="rev-tabs" style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">';
  for (const r of revisions) {
    const isCur = r.id === activeId;
    const cls = isCur ? "button small primary" : "button small outline";
    const label = `${escapeHtml(r.versionLabel)} (#${r.revisionNumber})${r.parentRevisionId === null ? " (首版)" : ""}`;
    html += `<button class="${cls}" data-action="select-plan-rev" data-rev-id="${escapeHtml(r.id)}">${label}</button>`;
  }
  html += "</div>";
  return html;
}

/** 解析当前选中的计划修订版本。 */
function resolveDisplayedPlan(state: AppState): PlanRevision | null {
  const activeId = state.selectedPlanRevisionId || (state.planRevision ? state.planRevision.id : "");
  const list = state.planRevisions;
  if (list && list.length > 0) {
    for (const r of list) { if (r.id === activeId) return r; }
  }
  return state.planRevision;
}

/** 解析计划快照的元数据展示字段。 */
function resolvePlanDocMeta(plan: PlanRevision | null) {
  if (!plan) {
    return {
      version: "v0.1", rev: 1, bytes: 0,
      hash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      origin: "DEC-20261011-003 首版规划", content: "# 第一周期工作计划\n\n暂无计划文本。", id: ""
    };
  }
  return {
    version: plan.versionLabel, rev: plan.revisionNumber, bytes: plan.contentBytes,
    hash: plan.contentHash, origin: plan.originNote, content: plan.content, id: plan.id
  };
}

/** 构建计划原文查看只读快照模态框。 */
export function buildPlanDocModalHtml(state: AppState): string {
  const plan = resolveDisplayedPlan(state);
  const meta = resolvePlanDocMeta(plan);
  const revTabs = buildRevisionTabsHtml(state.planRevisions, meta.id);

  return `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
    <div class="modal-card modal-wide">
      <div class="modal-header">
        <div>
          <h2 id="modal-title">计划文档权威快照</h2>
          <div class="modal-meta">
            <span class="badge success">${escapeHtml(meta.version)}</span>
            <span>修订序号：#${meta.rev}</span>
            <span>文本大小：${meta.bytes} 字节（上限 2 MiB）</span>
          </div>
        </div>
        <button class="icon-button" data-action="close-dialog" aria-label="关闭">${renderIcon("close")}</button>
      </div>
      <div class="modal-body">
        ${revTabs}
        <div class="doc-meta-box">
          <div><strong>SHA-256 指纹：</strong><code>${escapeHtml(meta.hash)}</code></div>
          <div><strong>立项依据：</strong>${escapeHtml(meta.origin)}</div>
          <div class="notice-muted">说明：计划核对文本 UTF-8 字节上限为 2 MiB（超限将被后端拒绝）。历史各版本只读独立保存，内容指纹不可篡改。支持在上方切换查阅不同历史版本的权威快照。</div>
        </div>
        <pre class="doc-content-viewer"><code>${escapeHtml(meta.content)}</code></pre>
      </div>
      <div class="modal-footer">
        <button class="button outline" data-action="close-dialog">关闭</button>
      </div>
    </div>
  </div>`;
}

/** 构建新计划修订提交模态框。 */
export function buildNewPlanRevModalHtml(state: AppState): string {
  const draft = state.newPlanRevDraft ?? { versionLabel: "v0.2", originNote: "", content: "" };
  const errHtml = state.planRevisionError ? `<div class="error-banner">${escapeHtml(state.planRevisionError)}</div>` : "";

  return `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-rev-title">
    <div class="modal-card modal-wide">
      <div class="modal-header">
        <h2 id="new-rev-title">提交计划新修订</h2>
        <button class="icon-button" data-action="close-dialog" aria-label="关闭">${renderIcon("close")}</button>
      </div>
      <div class="modal-body form-body">
        ${errHtml}
        <div class="form-group">
          <label for="new-plan-ver">版本标识</label>
          <input id="new-plan-ver" type="text" value="${escapeHtml(draft.versionLabel)}" placeholder="如 v0.2" />
        </div>
        <div class="form-group">
          <label for="new-plan-note">修订单号 / 依据说明</label>
          <input id="new-plan-note" type="text" value="${escapeHtml(draft.originNote)}" placeholder="如 DEC-20261018-007 界面选定后计划调整" />
        </div>
        <div class="form-group">
          <label for="new-plan-content">计划全文 Markdown（上限 2 MiB）</label>
          <textarea id="new-plan-content" rows="10" placeholder="输入新的完整计划内容...">${escapeHtml(draft.content)}</textarea>
        </div>
        <div class="notice-muted">提示：新旧计划版本独立保存，历史版本只读查阅不可篡改；提交后将作为当前最新基准。</div>
      </div>
      <div class="modal-footer">
        <button class="button outline" data-action="close-dialog">取消</button>
        <button class="button primary" data-action="submit-plan-revision">确认提交新版本</button>
      </div>
    </div>
  </div>`;
}

/** 构建任务类型下拉选项 HTML。 */
function buildTaskTypeOptions(selectedType: string): string {
  const types = [
    ["feature", "新功能 (feature)"],
    ["fix", "缺陷修复 (fix)"],
    ["research", "技术调研 (research)"],
    ["review", "代码审查 (review)"],
    ["document", "文档整理 (document)"]
  ];
  let html = "";
  for (const [val, label] of types) {
    const sel = val === selectedType ? "selected" : "";
    html += `<option value="${val}" ${sel}>${label}</option>`;
  }
  return html;
}

/** 构建任务登记模态框。 */
export function buildAddTaskModalHtml(state: AppState): string {
  const draft = state.newTaskDraft ?? { name: "", taskType: "feature", scope: "", dependsOn: "" };
  const errHtml = state.taskError ? `<div class="error-banner">${escapeHtml(state.taskError)}</div>` : "";
  const existingTasks = state.project?.tasks ?? [];
  let optHtml = `<option value="">-- 无前置依赖 --</option>`;
  for (const t of existingTasks) {
    const sel = draft.dependsOn === t.id ? "selected" : "";
    optHtml += `<option value="${escapeHtml(t.id)}" ${sel}>${escapeHtml(t.name)} (${escapeHtml(t.taskType)})</option>`;
  }
  const typeOptions = buildTaskTypeOptions(draft.taskType);

  return `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-task-title">
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="add-task-title">登记项目任务</h2>
        <button class="icon-button" data-action="close-dialog" aria-label="关闭">${renderIcon("close")}</button>
      </div>
      <div class="modal-body form-body">
        ${errHtml}
        <div class="form-group">
          <label for="task-name-input">任务名称</label>
          <input id="task-name-input" type="text" value="${escapeHtml(draft.name)}" placeholder="如 桌面客户端主窗口与生命周期" />
        </div>
        <div class="form-group">
          <label for="task-type-select">任务类型</label>
          <select id="task-type-select">${typeOptions}</select>
        </div>
        <div class="form-group">
          <label for="task-scope-input">任务范围与目标</label>
          <input id="task-scope-input" type="text" value="${escapeHtml(draft.scope)}" placeholder="简明任务目标与范围" />
        </div>
        <div class="form-group">
          <label for="task-depends-select">前置依赖任务</label>
          <select id="task-depends-select">${optHtml}</select>
          <small class="form-hint">后端严格校验依赖合法性；若存在自依赖或循环依赖将直白拒绝并展示原因。</small>
        </div>
      </div>
      <div class="modal-footer">
        <button class="button outline" data-action="close-dialog">取消</button>
        <button class="button primary" data-action="submit-add-task">确认登记</button>
      </div>
    </div>
  </div>`;
}

/** 构建角色更名与职责调整模态框。 */
export function buildRoleRenameModalHtml(state: AppState): string {
  const role = state.editingRole;
  if (!role) return "";
  const errHtml = state.roleError ? `<div class="error-banner">${escapeHtml(state.roleError)}</div>` : "";

  return `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rename-title">
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="rename-title">角色更名与职责调整</h2>
        <button class="icon-button" data-action="close-dialog" aria-label="关闭">${renderIcon("close")}</button>
      </div>
      <div class="modal-body form-body">
        ${errHtml}
        <div class="form-group">
          <label>角色标识（只读唯一键）</label>
          <input type="text" value="${escapeHtml(role.id)}" disabled class="input-disabled" />
        </div>
        <div class="form-group">
          <label for="role-name-input">角色显示名称</label>
          <input id="role-name-input" type="text" value="${escapeHtml(role.name)}" placeholder="输入新的角色名称" />
        </div>
        <div class="form-group">
          <label for="role-duty-input">职责与分工描述</label>
          <textarea id="role-duty-input" rows="3" placeholder="输入角色的具体职责范围">${escapeHtml(role.duty)}</textarea>
        </div>
        <div class="notice-muted">注意：角色更名仅更新展示与职责描述，其唯一标识与历史操作归属均保持永久不变。</div>
      </div>
      <div class="modal-footer">
        <button class="button outline" data-action="close-dialog">取消</button>
        <button class="button primary" data-action="submit-role-rename">保存修改</button>
      </div>
    </div>
  </div>`;
}

/** 构建新增角色模态框。 */
export function buildAddRoleModalHtml(state: AppState): string {
  const errHtml = state.addRoleError ? `<div class="error-banner">${escapeHtml(state.addRoleError)}</div>` : "";

  return `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="add-role-title">
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="add-role-title">新增成员角色</h2>
        <button class="icon-button" data-action="close-dialog" aria-label="关闭">${renderIcon("close")}</button>
      </div>
      <div class="modal-body form-body">
        ${errHtml}
        <div class="form-group">
          <label for="add-role-name">角色名称</label>
          <input id="add-role-name" type="text" placeholder="如 规划与集成工程师" />
        </div>
        <div class="form-group">
          <label for="add-role-duty">职责描述</label>
          <textarea id="add-role-duty" rows="3" placeholder="输入该角色主要承担的职责与工作内容"></textarea>
        </div>
        <div class="notice-muted">提示：新增角色分配稳定唯一标识，后续更名、停用与任职变更不会改写已有历史记录。</div>
      </div>
      <div class="modal-footer">
        <button class="button outline" data-action="close-dialog">取消</button>
        <button class="button primary" data-action="submit-add-role">确认新增</button>
      </div>
    </div>
  </div>`;
}

/** 构建任职建立与结束模态框。 */
export function buildAssignRoleModalHtml(state: AppState): string {
  const role = state.assigningRole;
  if (!role) return "";
  const errHtml = state.assignError ? `<div class="error-banner">${escapeHtml(state.assignError)}</div>` : "";
  const draft = state.assignDraft ?? { displayName: "当前施工者", tool: "dsh", model: "deepseekv4.1flash", environment: "本机开发机", scope: "全项目范围", grantedBasis: "DEC-20261011-001", startsAt: new Date().toISOString().slice(0, 10), endsAt: "" };

  let activeAssignHtml = "";
  for (const a of state.assignments) {
    if (a.role.id === role.id && !a.assignment.endedAt) {
      activeAssignHtml += `<div class="active-assign-card">
        <div><strong>当前执行：</strong>${escapeHtml(a.actor.displayName)}（工具：${escapeHtml(a.actor.tool)} / 模型：${escapeHtml(a.actor.model)}）</div>
        <div><strong>任期起止：</strong>${escapeHtml(a.assignment.startsAt)} ~ ${escapeHtml(a.assignment.endsAt ?? "至今")}</div>
        <button class="button subtle" data-action="submit-end-assignment" data-assign-id="${escapeHtml(a.assignment.id)}" data-assign-rev="${a.assignment.revision}">结束当前任职</button>
      </div>`;
    }
  }

  return `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="assign-title">
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="assign-title">建立或调整任职 · ${escapeHtml(role.name)}</h2>
        <button class="icon-button" data-action="close-dialog" aria-label="关闭">${renderIcon("close")}</button>
      </div>
      <div class="modal-body form-body">
        ${errHtml}
        ${activeAssignHtml}
        <div class="form-section-title">建立新任职</div>
        <div class="form-group">
          <label for="assign-actor-name">执行者名称</label>
          <input id="assign-actor-name" type="text" value="${escapeHtml(draft.displayName)}" />
        </div>
        <div class="form-row">
          <div class="form-group">
            <label for="assign-tool">执行工具</label>
            <input id="assign-tool" type="text" value="${escapeHtml(draft.tool)}" />
          </div>
          <div class="form-group">
            <label for="assign-model">执行模型</label>
            <input id="assign-model" type="text" value="${escapeHtml(draft.model)}" />
          </div>
        </div>
        <div class="form-group">
          <label for="assign-env">执行环境</label>
          <input id="assign-env" type="text" value="${escapeHtml(draft.environment)}" />
        </div>
        <div class="form-group">
          <label for="assign-scope">任务范围与依据</label>
          <input id="assign-scope" type="text" value="${escapeHtml(draft.scope)}" />
        </div>
        <div class="form-group">
          <label for="assign-basis">授权依据文件</label>
          <input id="assign-basis" type="text" value="${escapeHtml(draft.grantedBasis)}" />
        </div>
      </div>
      <div class="modal-footer">
        <button class="button outline" data-action="close-dialog">取消</button>
        <button class="button primary" data-action="submit-save-assignment">建立任职</button>
      </div>
    </div>
  </div>`;
}

/** 构建工作记录详情只读查看抽屉模态框。 */
export function buildRecordDetailDrawerHtml(state: AppState): string {
  const obs = state.observations.find(/** 匹配当前选中的观测编号。 */ (o) => o.id === state.activeRecordId);
  if (!obs) return "";
  const stageNotice = obs.bindingId
    ? `已关联步骤 #${escapeHtml(obs.bindingId)}（工具记录，阶段由人工关联）`
    : "等你确认（尚未关联步骤）";

  return `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="record-drawer-title">
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="record-drawer-title">观测记录详情</h2>
        <button class="icon-button" data-action="close-dialog" aria-label="关闭">${renderIcon("close")}</button>
      </div>
      <div class="modal-body form-body">
        <div class="form-group">
          <strong>记录编号：</strong><span>${escapeHtml(obs.id)}</span>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>工具来源</label>
            <div>${escapeHtml(obs.sourceId)}</div>
          </div>
          <div class="form-group">
            <label>观察性质</label>
            <div>${escapeHtml(obs.kind)}</div>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>发生时间</label>
            <div>${escapeHtml(obs.occurredAt ?? "未提供")}</div>
          </div>
          <div class="form-group">
            <label>取得时间</label>
            <div>${escapeHtml(obs.receivedAt)}</div>
          </div>
        </div>
        <div class="form-group">
          <label>所属步骤与阶段性质</label>
          <div>${stageNotice}</div>
        </div>
        <div class="form-group">
          <label>会话引用</label>
          <div>${escapeHtml(obs.sessionRef)}</div>
        </div>
        <div class="form-group">
          <label>记录摘要 (白名单纯文本，上限 500 字符)</label>
          <div class="code-block" style="padding:10px;background:var(--bg-soft);border-radius:6px;font-size:13px;word-break:break-all;">${escapeHtml(obs.summary.slice(0, 500))}</div>
        </div>
        <div class="form-group">
          <label>审查状态与统计</label>
          <div>${obs.pendingReview ? "待核对确认" : "已确认"} · 重复记录计数：${obs.duplicateCount}</div>
        </div>
      </div>
      <div class="modal-footer">
        <button class="button primary" data-action="close-dialog">完成查看</button>
      </div>
    </div>
  </div>`;
}

/** 构造运行绑定的下拉选项集合。 */
function buildBindOptions(state: AppState): { sourceOpts: string; taskOpts: string; stageOpts: string; assignOpts: string; hasSources: boolean } {
  const sources = state.sources.filter(/** 过滤有效启用的来源。 */ (s) => s.enabled !== false);
  const hasSources = sources.length > 0;
  const sourceOpts = hasSources
    ? sources.map(/** 构造来源选择项。 */ (s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.toolName)} ${escapeHtml(s.toolVersion)} (${escapeHtml(s.entryKind)})</option>`).join("")
    : '<option value="">暂无可用来源（请先在来源页配置或启用）</option>';
  const tasks = state.project?.tasks ?? [];
  const taskOpts = tasks.length > 0
    ? tasks.map(/** 构造任务选择项。 */ (t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)} (${escapeHtml(t.taskType)})</option>`).join("")
    : '<option value="TASK-001">当前核心任务</option>';
  const stages = state.planRevision?.stages ?? [];
  const stageOpts = stages.length > 0
    ? stages.map(/** 构造阶段选择项。 */ (st) => `<option value="${escapeHtml(st.name)}">第 ${st.ordinal} 阶段 · ${escapeHtml(st.name)}</option>`).join("")
    : '<option value="STAGE-002">第 2 步 · 制作桌面安装包与本地存储</option>';
  const activeAssigns = state.assignments.filter(/** 只选有效未结束的任职。 */ (a) => !a.assignment.endedAt);
  const assignOpts = activeAssigns.length > 0
    ? activeAssigns.map(/** 构造任职选择项。 */ (a) => `<option value="${escapeHtml(a.assignment.id)}">${escapeHtml(a.role.name)} (${escapeHtml(a.actor.displayName)} · ${escapeHtml(a.actor.tool)})</option>`).join("")
    : '<option value="ASSIGN-001">后端开发 (dsh + deepseek)</option>';
  return { sourceOpts, taskOpts, stageOpts, assignOpts, hasSources };
}

/** 构建运行阶段人工绑定对话框。 */
export function buildBindRunModalHtml(state: AppState): string {
  const errHtml = state.bindError ? `<div class="error-banner">${escapeHtml(state.bindError)}</div>` : "";
  const { sourceOpts, taskOpts, stageOpts, assignOpts, hasSources } = buildBindOptions(state);
  const noSourceWarning = hasSources ? "" : `<div class="notice danger" style="margin-bottom:12px;"><strong>无法绑定</strong><p>当前暂无可用的已启用工具来源。请先前往【工具来源】页面配置并启用来源后再执行绑定。</p></div>`;
  const defaultSession = state.discovery?.candidates[0]?.sessionRef ?? "sess-20261013-004";

  return `<div class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="bind-modal-title">
    <div class="modal-card">
      <div class="modal-header">
        <h2 id="bind-modal-title">将工具运行与业务阶段绑定</h2>
        <button class="icon-button" data-action="close-dialog" aria-label="关闭">${renderIcon("close")}</button>
      </div>
      <div class="modal-body form-body">
        ${errHtml}
        ${noSourceWarning}
        <div class="form-group">
          <label for="bind-source-id">选择有效工具来源</label>
          <select id="bind-source-id">${sourceOpts}</select>
        </div>
        <div class="form-group">
          <label for="bind-session-ref">工具会话引用 (需经真实来源上报或发现)</label>
          <input id="bind-session-ref" type="text" value="${escapeHtml(defaultSession)}" />
        </div>
        <div class="form-group">
          <label for="bind-task-id">目标任务</label>
          <select id="bind-task-id">${taskOpts}</select>
        </div>
        <div class="form-group">
          <label for="bind-stage-id">目标计划阶段</label>
          <select id="bind-stage-id">${stageOpts}</select>
        </div>
        <div class="form-group">
          <label for="bind-assign-id">对应有效任职</label>
          <select id="bind-assign-id">${assignOpts}</select>
        </div>
        <div class="bind-preview-box" style="margin-top:12px;padding:10px;background:var(--bg-soft);border-radius:6px;border:1px solid var(--border-color);">
          <strong style="color:var(--text-primary);font-size:13px;">关联核对说明</strong>
          <p style="margin:4px 0 0;font-size:12px;color:var(--text-secondary);">工具记录，阶段由人工关联。该操作将建立新绑定区间，不修改历史事件归属。</p>
        </div>
      </div>
      <div class="modal-footer">
        <button class="button outline" data-action="close-dialog">取消</button>
        <button class="button primary" data-action="submit-bind-run"${hasSources ? "" : " disabled"}>确认绑定</button>
      </div>
    </div>
  </div>`;
}
