import type { RequestEnvelope } from "../../contracts/common/protocol.js";
import { failure, type OperationResult } from "../../contracts/common/result.js";
import { optionalText } from "../../contracts/common/validate.js";
import type { Capability } from "../../contracts/identity/capabilities.js";
import { executeOperation, readSavedResult } from "../operations/result.js";
import type { TrustedContext } from "../permissions/context.js";
import { hasCapability } from "../permissions/context.js";
import { recordCapacityRejection } from "../questions/create.js";
import { recordBlockedDelivery } from "../questions/relay.js";
import { expireDue } from "../questions/rows.js";
import type { Handler, ServiceDeps, WriteAction } from "./dispatch.js";

/** 到期落库独立提交；本次动作失败也不撤销已经到点的边界。 */
function expireBeforeWrite(deps: ServiceDeps, request: RequestEnvelope): void {
  const projectId = optionalText(request.params.projectId, 64);
  if (projectId === null) return;
  try {
    deps.database.transact(/** 只落过期状态与不含正文的审计。 */ () => {
      expireDue(deps.database, projectId, new Date().toISOString());
    });
  } catch {
    // 预写失败不改变本次结论；实际动作会再核期限与状态。
  }
}

/** 失败后补记事实：停用来源记失败回执，容量已满记拒绝原因；补记失败不改变稳定编号。 */
function compensateFailure(deps: ServiceDeps, request: RequestEnvelope, context: TrustedContext, error: string): void {
  try {
    if (error === "SOURCE_UNAVAILABLE") recordBlockedDelivery(deps.database, request.params, context);
    if (error === "RESOURCE_LIMIT") recordCapacityRejection(deps.database, request.params, context.entry);
  } catch {
    // 补记失败不改变本次结论；已经回滚的业务写入不会因此变成成功。
  }
}

/** 问题写入入口：先把到期未终态在独立事务里落成过期，再执行本次动作；失败另在事务外补记事实。 */
export function questionWrite(action: WriteAction, capability: Capability): Handler {
  return /** 执行一次问题写入并在失败后补记事实。 */ (deps, request, context) => {
    if (!hasCapability(context, capability)) return failure(request.requestId, "PERMISSION_DENIED");
    const saved: OperationResult<unknown> | null = readSavedResult<unknown>(deps.database, request);
    if (saved) return saved;
    expireBeforeWrite(deps, request);
    const result = executeOperation(deps.database, request, context.entry, /** 调用实际写入动作。 */ () => action(deps, request, context));
    if (!result.ok) compensateFailure(deps, request, context, result.error);
    return result;
  };
}
