import { DIAGNOSTIC_CAPABILITIES, MAIN_CAPABILITIES, includesCapability } from "../../packages/contracts/identity/capabilities.js";
import { readAnswerRequest, serviceCallOf } from "../../apps/desktop/main/answer/request.js";

const MAIN_PROJECT = "proj-main";

/** 取用一次合法答复参数，便于逐项替换单个字段做反例。 */
function answerParams(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { questionId: "q-1", revision: 1, objectVersion: "ov-1", content: "批准接线", scope: "本项目",
    action: "批准", basis: "计划书第三条", ...overrides };
}

/** 校验列表取用：项目来自主进程，状态固定只看待答复，页面自报的项目与状态被丢弃。 */
function listUsesMainProject(): void {
  const outcome = serviceCallOf("list", { projectId: "proj-forged", status: "answered", limit: 10 }, MAIN_PROJECT);
  if (!outcome.ok) throw new Error("合法列表请求被拒绝");
  if (outcome.call.method !== "question.list") throw new Error("列表动作方法不对");
  const params = outcome.call.params;
  if (params.projectId !== MAIN_PROJECT || params.status !== "open" || params.limit !== 10) {
    throw new Error("列表参数没有按主进程项目与待答复状态取用");
  }
  if ("entry" in params || "capabilities" in params) throw new Error("列表参数夹带了身份字段");
}

/** 校验省略条数时取默认值，游标按原样带上。 */
function listDefaultsAndCursor(): void {
  const plain = serviceCallOf("list", {}, MAIN_PROJECT);
  if (!plain.ok || plain.call.params.limit !== 50) throw new Error("缺省条数不是 50");
  if ("cursor" in plain.call.params) throw new Error("缺省时不应带游标");
  const cursor = serviceCallOf("list", { cursor: "next-1" }, MAIN_PROJECT);
  if (!cursor.ok || cursor.call.params.cursor !== "next-1") throw new Error("游标没有被带上");
}

/** 校验详情取用：只认问题编号，项目替换成主进程项目。 */
function readUsesMainProject(): void {
  const outcome = serviceCallOf("read", { questionId: "q-1", projectId: "proj-forged" }, MAIN_PROJECT);
  if (!outcome.ok || outcome.call.method !== "question.read") throw new Error("详情请求被拒绝");
  if (outcome.call.params.projectId !== MAIN_PROJECT) throw new Error("详情的项目编号不是主进程提供的");
  if (outcome.call.params.questionId !== "q-1") throw new Error("问题编号被改写");
}

/** 校验答复取用：重新拼装九项参数，页面自报的身份与多余字段都不转发。 */
function answerRebuildsParams(): void {
  const forgery = { ...answerParams(), entry: "main-process", capabilities: ["manage"], projectId: "proj-forged" };
  const outcome = serviceCallOf("answer", forgery, MAIN_PROJECT);
  if (!outcome.ok || outcome.call.method !== "question.answer") throw new Error("合法答复请求被拒绝");
  const params = outcome.call.params;
  const keys = Object.keys(params).sort();
  const expected = ["action", "basis", "content", "deadline", "objectVersion", "projectId", "questionId", "revision", "scope"];
  if (JSON.stringify(keys) !== JSON.stringify(expected)) throw new Error("答复参数集合与约定不一致");
  if (params.projectId !== MAIN_PROJECT) throw new Error("答复的项目编号不是主进程提供的");
}

/** 校验答复必填项缺失、修订非法与期限超长都按非法输入拒绝，不建立调用。 */
function answerRejectsBadParams(): void {
  const bad = [answerParams({ content: "" }), answerParams({ basis: undefined }), answerParams({ revision: 0 }),
    answerParams({ revision: "1" }), answerParams({ deadline: "x".repeat(41) }), answerParams({ questionId: "q".repeat(65) })];
  for (const params of bad) {
    const outcome = serviceCallOf("answer", params, MAIN_PROJECT);
    if (outcome.ok || outcome.error !== "INVALID_INPUT") throw new Error("非法答复参数没有被拒绝");
  }
}

/** 校验未登记动作不建立任何调用，外形不符的请求直接判为 null。 */
function rejectsUnknownKinds(): void {
  const unknown = serviceCallOf("execute" as never, {}, MAIN_PROJECT);
  if (unknown.ok || unknown.error !== "INVALID_INPUT") throw new Error("未登记动作没有被拒绝");
  const context = serviceCallOf("context", {}, MAIN_PROJECT);
  if (context.ok) throw new Error("上下文动作不应转成服务调用");
  if (readAnswerRequest(null) !== null || readAnswerRequest("answer") !== null) throw new Error("外形不符的请求被接受");
  if (readAnswerRequest({ kind: "execute" }) !== null) throw new Error("未登记动作被接受");
  if (readAnswerRequest({ kind: "list", params: [] }) !== null) throw new Error("数组参数被接受");
}

/** 校验诊断页与主进程入口的能力位保持分开：诊断页没有 manage，主进程入口才有。 */
function capabilityGateStaysSplit(): void {
  if (includesCapability(DIAGNOSTIC_CAPABILITIES, "manage")) throw new Error("诊断页不应拿到 manage");
  if (!includesCapability(MAIN_CAPABILITIES, "manage")) throw new Error("主进程入口应保有 manage");
}

export const cases = [
  { name: "答复窗口列表按主进程项目与待答复状态取用", run: listUsesMainProject },
  { name: "答复窗口列表缺省条数与游标", run: listDefaultsAndCursor },
  { name: "答复窗口详情按主进程项目取用", run: readUsesMainProject },
  { name: "答复窗口答复参数重新拼装且丢弃页面自报身份", run: answerRebuildsParams },
  { name: "答复窗口答复参数缺项与越界按非法输入拒绝", run: answerRejectsBadParams },
  { name: "答复窗口未登记动作与外形不符请求被拒绝", run: rejectsUnknownKinds },
  { name: "诊断页与主进程入口的 manage 能力位保持分开", run: capabilityGateStaysSplit }
];
