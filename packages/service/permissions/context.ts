import { CAPABILITIES, DIAGNOSTIC_CAPABILITIES, MAIN_CAPABILITIES, includesCapability,
  type Capability } from "../../contracts/identity/capabilities.js";
import { isRecord } from "../../contracts/common/protocol.js";

/** 可信入口种类；诊断窗口来自页面，主进程入口只由本应用主进程自身发起。 */
export const ENTRY_KINDS = ["diagnostic-window", "main-process"] as const;
export type EntryKind = typeof ENTRY_KINDS[number];

/** 主进程随调用附带的可信上下文；页面自报的角色、能力、执行者或路径一律不参与判定。 */
export interface TrustedContext {
  readonly entry: EntryKind;
  readonly nativeDirectoryChoice: string | null;
  readonly capabilities: readonly Capability[];
}

/** 判断上下文是否具备某项能力；缺失即不具备，不按入口名推断。 */
export function hasCapability(context: TrustedContext, capability: Capability): boolean {
  return includesCapability(context.capabilities, capability);
}

/** 读取并校验能力数组；出现未登记能力、重复项或空数组时整体不建立信任。 */
function readCapabilities(value: unknown): readonly Capability[] | null {
  if (!Array.isArray(value)) return null;
  const list: Capability[] = [];
  for (const item of value) {
    if (typeof item !== "string" || !(CAPABILITIES as readonly string[]).includes(item)) return null;
    if (list.includes(item as Capability)) return null;
    list.push(item as Capability);
  }
  return list.length > 0 ? list : null;
}

/** 读取并校验主进程附带的上下文；缺失、形状不符或能力为空时不建立任何信任。 */
export function readTrustedContext(value: unknown): TrustedContext | null {
  if (!isRecord(value)) return null;
  const entry = value.entry;
  if (typeof entry !== "string" || !(ENTRY_KINDS as readonly string[]).includes(entry)) return null;
  const choice = value.nativeDirectoryChoice;
  if (choice !== undefined && choice !== null && typeof choice !== "string") return null;
  const capabilities = readCapabilities(value.capabilities);
  if (capabilities === null) return null;
  return { entry: entry as EntryKind, nativeDirectoryChoice: typeof choice === "string" ? choice : null, capabilities };
}

/** 供服务入口按可信入口种类写入固定能力；未知入口不产生上下文。 */
export function capabilitiesFor(entry: EntryKind): readonly Capability[] {
  return entry === "main-process" ? MAIN_CAPABILITIES : DIAGNOSTIC_CAPABILITIES;
}
