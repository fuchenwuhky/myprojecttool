/**
 * @file identity.ts
 * @description 声明身份读取与核对分类：能对上时引用来源登记，未知只写未知，
 *  与开工记录或来源登记冲突时转待核对；哈希只证明字节，不参与身份判断。
 */
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireEnum, requireText } from "../../contracts/common/validate.js";
import { MODEL_STATUSES, UNKNOWN_MODEL, type DeclaredIdentity, type IdentityResult } from "../../contracts/report/report.js";
import type { SourceRow } from "../permissions/rows.js";
import { startIdentity, type StartReportRow } from "./rows.js";

/** 核对结论：结果、观察身份、引用来源与说明。 */
export interface IdentityVerdict {
  readonly result: IdentityResult;
  readonly observed: DeclaredIdentity;
  readonly citedSourceId: string | null;
  readonly note: string;
}

/** 比较两个文本是否同一登记值；忽略首尾空白与大小写。 */
function sameText(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** 读取并校验声明身份；模型未核到时只允许写“未知”，不沿用历史型号。 */
export function readDeclaredIdentity(params: Record<string, unknown>): DeclaredIdentity {
  const agent = requireText(params.agent, 100);
  const tool = requireText(params.tool, 100);
  const modelStatus = requireEnum(params.modelStatus, MODEL_STATUSES);
  if (modelStatus === "unknown") {
    const model = optionalText(params.model, 100);
    if (model !== null && model !== UNKNOWN_MODEL) fail("INVALID_INPUT");
    return { agent, tool, model: UNKNOWN_MODEL, modelStatus };
  }
  const model = requireText(params.model, 100);
  if (model === UNKNOWN_MODEL) fail("INVALID_INPUT");
  return { agent, tool, model, modelStatus };
}

/** 冲突结论：写明哪一层对不上，便于进入待核对。 */
function conflict(observed: DeclaredIdentity, note: string): IdentityVerdict {
  return { result: "conflict", observed, citedSourceId: null, note };
}

/** 未知结论：没有可引用来源或型号未核到，不补历史值。 */
function unknown(observed: DeclaredIdentity, note: string): IdentityVerdict {
  return { result: "unknown", observed, citedSourceId: null, note };
}

/** 核对交付声明身份：先对齐开工记录，再对齐来源登记；对不上不冒充认证。 */
export function classifyIdentity(start: StartReportRow, claimed: DeclaredIdentity,
  source: SourceRow | null): IdentityVerdict {
  const observed = startIdentity(start);
  if (!sameText(observed.agent, claimed.agent)) return conflict(observed, "执行者与开工记录不一致，转待核对。");
  if (!sameText(observed.tool, claimed.tool)) return conflict(observed, "工具与开工记录不一致，转待核对。");
  if (claimed.modelStatus === "unknown" || observed.modelStatus === "unknown") {
    return unknown(observed, "模型未核到，按未知记录，不补历史型号。");
  }
  if (!sameText(observed.model, claimed.model)) return conflict(observed, "模型与开工记录不一致，转待核对。");
  if (source === null) return unknown(observed, "人工代录没有可核对来源，不冒充来源认证。");
  if (!sameText(source.tool_name, claimed.tool)) return conflict(observed, "工具与来源登记不一致，转待核对。");
  return { result: "match", observed, citedSourceId: source.id,
    note: "执行者、工具与模型和开工记录一致，并引用来源登记；哈希只证明字节，不证明身份认证。" };
}
