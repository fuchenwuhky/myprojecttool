import { isRecord } from "../../contracts/common/protocol.js";

/** 可信入口种类；诊断窗口来自页面，主进程入口只由本应用主进程自身发起。 */
export const ENTRY_KINDS = ["diagnostic-window", "main-process"] as const;
export type EntryKind = typeof ENTRY_KINDS[number];

/** 主进程随调用附带的可信上下文；页面自报的角色、执行者或路径一律不参与判定。 */
export interface TrustedContext {
  readonly entry: EntryKind;
  readonly nativeDirectoryChoice: string | null;
}

/** 读取并校验主进程附带的上下文；缺失或形状不符时不建立任何信任。 */
export function readTrustedContext(value: unknown): TrustedContext | null {
  if (!isRecord(value)) return null;
  const entry = value.entry;
  if (typeof entry !== "string" || !(ENTRY_KINDS as readonly string[]).includes(entry)) return null;
  const choice = value.nativeDirectoryChoice;
  if (choice !== undefined && choice !== null && typeof choice !== "string") return null;
  return { entry: entry as EntryKind, nativeDirectoryChoice: typeof choice === "string" ? choice : null };
}
