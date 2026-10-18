import type { OperationResult } from "../../../../packages/contracts/common/result.js";

/** 以受限入口名为键的调用表；只使用页面实际暴露的方法。 */
type CallTable = Record<string, (params: Record<string, unknown>, expectedRevision?: number) => Promise<OperationResult<unknown>>>;

const table = window.myprojecttool as unknown as CallTable;

/** 在结果区显示一次调用的实际结果；失败显示稳定编号与直白说明，不回显原始输入。 */
function renderResult(result: OperationResult<unknown>): void {
  const output = document.querySelector<HTMLPreElement>("#result");
  if (!output) return;
  if (result.ok) {
    output.textContent = `成功｜请求 ${result.requestId}｜对象 ${result.objectId ?? "无"}｜修订 ${result.revision ?? "无"}\n`
      + `确认时间 ${result.confirmedAt}\n${JSON.stringify(result.data, null, 2)}`;
    return;
  }
  output.textContent = `失败｜${result.error}\n原因：${result.message}\n影响：${result.impact}\n`
    + `可否重试：${result.retryable ? "可以" : "不可以"}\n下一步：${result.nextStep}\n请求 ${result.requestId}`;
}

/** 解析参数输入；不是普通对象时返回空，交由调用方拒绝，不把文本当参数发送。 */
function readParams(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** 在结果区显示一条本地提示，不冒充后台确认。 */
function notice(text: string): void {
  const output = document.querySelector<HTMLPreElement>("#result");
  if (output) output.textContent = text;
}

/** 发送一次受限调用；参数非法或入口未知时不发送，并显示明确原因。 */
async function send(): Promise<void> {
  const method = document.querySelector<HTMLSelectElement>("#method")?.value ?? "";
  const params = readParams(document.querySelector<HTMLTextAreaElement>("#params")?.value ?? "{}");
  if (params === null) {
    notice("参数不是 JSON 对象，未发送；请修正后重试。");
    return;
  }
  const caller = table[method];
  if (!caller) {
    notice("该操作不在页面已批准入口内，未发送。");
    return;
  }
  notice("已发送，等待后台确认……");
  const revisionText = document.querySelector<HTMLInputElement>("#revision")?.value ?? "";
  try {
    renderResult(await caller(params, revisionText.trim() === "" ? undefined : Number(revisionText)));
  } catch {
    notice("没有取得后台确认；未把本次调用显示为成功。");
  }
}

/** 建立受限调用台：按实际暴露的入口填充列表并绑定发送按钮。 */
export function installConsole(): void {
  const select = document.querySelector<HTMLSelectElement>("#method");
  if (select) {
    select.replaceChildren();
    for (const name of Object.keys(table).sort()) {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.append(option);
    }
  }
  document.querySelector<HTMLButtonElement>("#send")?.addEventListener("click", /** 用户点击只发送一次调用。 */ () => { void send(); });
}
