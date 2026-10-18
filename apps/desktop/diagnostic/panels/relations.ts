import type { OperationResult } from "../../../../packages/contracts/common/result.js";
import type { SourceReadResult } from "../../../../packages/contracts/identity/source.js";

/** 一行关系摘要：显示标签与真实值。 */
type Row = [string, string];

/** 把关系行渲染到表格；只用文本节点，不执行服务返回的文字。 */
function render(rows: Row[]): void {
  const body = document.querySelector<HTMLTableSectionElement>("#relations");
  if (!body) return;
  body.replaceChildren();
  for (const [label, text] of rows) {
    const row = document.createElement("tr");
    const heading = document.createElement("th");
    const cell = document.createElement("td");
    heading.textContent = label;
    cell.textContent = text;
    row.append(heading, cell);
    body.append(row);
  }
}

/** 组装来源与发现状态两行文字；读取失败时明确说明，不显示为空数据。 */
function sourceRows(sources: OperationResult<SourceReadResult>): Row[] {
  if (!sources.ok) return [["来源", "读取失败"], ["会话发现", "读取失败"]];
  const state = sources.data.discovery;
  return [
    ["来源", sources.data.sources.map(/** 显示实际连接状态与启用状态。 */ (item) => `${item.toolName} ${item.toolVersion}（${item.connectionState}${item.enabled ? "，已启用" : "，未启用"}）`).join("；")],
    ["会话发现", `窗口到期 ${state.windowExpiresAt ?? "未登记"}；候选 ${state.candidates.length} 个（需人工确认）`]
  ];
}

/** 读取项目关系；没有项目时显示尚未登记，不把空数据显示为已接通。 */
async function refresh(): Promise<void> {
  const state = document.querySelector<HTMLParagraphElement>("#relations-state");
  if (!state) return;
  state.textContent = "正在读取……";
  const project = await window.myprojecttool.readProject();
  if (!project.ok) {
    render([]);
    state.textContent = project.error === "NOT_FOUND" ? "尚未登记项目。" : `读取失败：${project.message}`;
    return;
  }
  const projectId = project.data.project.id;
  const tasks = await window.myprojecttool.listTasks({ projectId });
  const roles = await window.myprojecttool.listRoles({ projectId });
  const assignments = await window.myprojecttool.listAssignments({ projectId });
  const sources = await window.myprojecttool.readSources({ projectId });  const audit = await window.myprojecttool.listAudit({ projectId, limit: 20 });
  render([
    ["项目编号", projectId],
    ["项目名称", project.data.project.name],
    ["企业仓库", project.data.project.enterpriseState === "not_applicable" ? "不适用（合法为空）" : project.data.project.enterpriseState],
    ["周期", project.data.cycles.map(/** 按顺序显示周期。 */ (cycle) => `${cycle.ordinal}.${cycle.label}`).join("；")],
    ["任务", tasks.ok ? tasks.data.items.map(/** 显示类型与依赖条数。 */ (task) => `${task.name}（${task.taskType}，依赖 ${task.dependsOnTaskIds.length}）`).join("；") : "读取失败"],
    ["角色", roles.ok ? roles.data.items.map(/** 显示启用状态。 */ (role) => `${role.name}（${role.enabled ? "启用" : "停用"}）`).join("；") : "读取失败"],
    ["任职", assignments.ok ? assignments.data.items.map(/** 显示角色、执行者与是否仍生效。 */ (item) => `${item.role.name}／${item.actor.displayName}（${item.assignment.endsAt === null ? "生效中" : "已结束"}）`).join("；") : "读取失败"],
    ...sourceRows(sources),
    ["观察记录", "本期没有采集写入者；列表为空不代表已接通"],
    ["更改记录条数", audit.ok ? String(audit.data.items.length) : "读取失败"]
  ]);
  state.textContent = "已读取真实服务；此处没有阶段完成或验收结论。";
}

/** 建立项目关系面板；用户点击只重新读取，不执行任何写入。 */
export function installRelations(): void {
  document.querySelector<HTMLButtonElement>("#relations-refresh")?.addEventListener("click", /** 用户点击只重新读取关系。 */ () => { void refresh(); });
}
