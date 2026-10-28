/** 产品桥协议版本；主进程、预加载与业务进程必须同一构建，旧版本明确拒绝。 */
export const PROTOCOL_VERSION = "C02/1" as const;

export const METHODS = [
  "system.getStatus", "system.capabilities", "system.chooseProjectDirectory", "operation.getResult",
  "project.save", "project.read", "project.list", "project.register", "project.setCurrent", "project.scan", "workbench.summary", "node.tree", "node.seed", "evidence.list", "docs.plans", "docs.index", "docs.tree", "docs.list", "docs.search", "docs.read", "docs.save", "docs.restore", "project.overview", "project.roles", "project.createAndInit", "project.initExisting", "project.previewInit", "project.remove", "notifications.list", "notifications.sync", "notifications.read", "signature.create", "signature.list", "templates.list", "templates.preview", "templates.apply", "docs.deliveries", "git.read", "observation.assign", "node.detail", "agent.scanQoder", "agent.scanCodex", "agent.scanGemini", "agent.listRoots", "agent.autoConnect", "agent.setRoot", "agent.removeRoot", "task.save", "task.list",
  "plan.saveRevision", "plan.read", "role.save", "role.list",
  "assignment.save", "assignment.end", "assignment.list", "assignment.activity",
  "source.register", "source.read", "source.setEnabled", "run.bind", "run.read",
  "observation.list", "observation.kinds", "observation.sessions", "scan.list", "audit.list",
  "report.start", "report.deliver", "approval.record", "review.record",
  "notifications.receipt", "question.create", "question.list", "question.read", "question.answer",
  "question.revoke", "question.receive", "question.ack", "question.result"
] as const;

export type Method = typeof METHODS[number];

export interface RequestEnvelope {
  readonly protocolVersion: typeof PROTOCOL_VERSION;
  readonly requestId: string;
  readonly method: Method;
  readonly params: Readonly<Record<string, unknown>>;
  readonly expectedRevision?: number;
}

export type EnvelopeResult =
  | { readonly valid: true; readonly request: RequestEnvelope }
  | { readonly valid: false; readonly error: "INVALID_INPUT" | "UNSUPPORTED_VERSION" };

/** 判断输入是否为普通记录；只识别数据形状，不建立调用身份或访问权限。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** 校验请求信封的必要字段和白名单；拒绝额外身份字段，不回显不合法输入。 */
export function validateEnvelope(value: unknown): EnvelopeResult {
  if (!isRecord(value)) return { valid: false, error: "INVALID_INPUT" };
  if (value.protocolVersion !== PROTOCOL_VERSION) {
    return { valid: false, error: "UNSUPPORTED_VERSION" };
  }
  if (!hasEnvelopeFields(value)) return { valid: false, error: "INVALID_INPUT" };
  return { valid: true, request: value as unknown as RequestEnvelope };
}

/** 检查信封字段、UUID 请求编号和非负修订；此处不检查各操作的业务参数。 */
function hasEnvelopeFields(value: Record<string, unknown>): boolean {
  const allowed = new Set(["protocolVersion", "requestId", "method", "params", "expectedRevision"]);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) return false;
  }
  if (typeof value.requestId !== "string") return false;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.requestId)) return false;
  if (!METHODS.includes(value.method as Method)) return false;
  if (!isRecord(value.params)) return false;
  return hasValidRevision(value);
}

/** 没有修订的读取信封合法；出现修订时只接受安全的非负整数，不默默转换类型。 */
function hasValidRevision(value: Record<string, unknown>): boolean {
  if (!("expectedRevision" in value)) return true;
  return Number.isSafeInteger(value.expectedRevision) && (value.expectedRevision as number) >= 0;
}
