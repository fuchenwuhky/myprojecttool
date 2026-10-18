import type { SystemStatus } from "../../../packages/contracts/common/status.js";
import { installConsole } from "./panels/console.js";
import { installRelations } from "./panels/relations.js";

const state = document.querySelector<HTMLParagraphElement>("#state");
const values = document.querySelector<HTMLTableSectionElement>("#values");
const refresh = document.querySelector<HTMLButtonElement>("#refresh");
let loading = false;

/** 用文本节点显示实际状态，不执行后台返回的文字或展示敏感路径。 */
function show(status: SystemStatus): void {
  if (!values) return;
  const rows: [string, string][] = [
    ["接口版本", status.protocolVersion], ["业务进程 PID", String(status.servicePid)],
    ["实际 Electron", status.electronVersion], ["业务进程 Node", status.nodeVersion],
    ["实际 SQLite", status.sqliteVersion], ["数据结构版本", String(status.schemaVersion)],
    ["已保存启动探针", String(status.savedProbeCount)], ["最早保存时间", status.oldestProbeTime],
    ["本次后台确认时间", status.receivedAt], ["工具采集", "尚未接入；本页不能证明 dsh 已接通"]
  ];
  values.replaceChildren();
  for (const [label, text] of rows) {
    const row = document.createElement("tr");
    const heading = document.createElement("th");
    const cell = document.createElement("td");
    heading.textContent = label;
    cell.textContent = text;
    row.append(heading, cell);
    values.append(row);
  }
}

/** 只请求公开的只读状态，失败显示未确认，不清空已知结果或重复写入数据。 */
async function read(): Promise<void> {
  if (loading || !state || !refresh) return;
  loading = true;
  refresh.disabled = true;
  try {
    const result = await window.myprojecttool.getStatus();
    if (!result.ok) {
      state.textContent = result.message;
      return;
    }
    show(result.data);
    state.textContent = "后台已确认：真实数据库可读。此处没有阶段完成或验收结论。";
  } catch {
    state.textContent = "诊断入口未就绪；没有取得后台确认，请稍后重读。";
  } finally {
    loading = false;
    refresh.disabled = false;
  }
}

refresh?.addEventListener("click", /** 用户点击只重新读取状态，不执行写入。 */ () => { void read(); });
installConsole();
installRelations();
void read();
