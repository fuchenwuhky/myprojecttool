/** 调用能力词汇；主进程与业务进程共用同一份，避免两端各写一套字符串。 */
export const CAPABILITIES = ["read", "edit", "init", "source", "attribute", "manage"] as const;

export type Capability = typeof CAPABILITIES[number];

/** 页面窗口的固定能力：可读写、初始化、管理来源与归属，不含批准/验收管理位。 */
export const DIAGNOSTIC_CAPABILITIES: readonly Capability[] = ["read", "edit", "init", "source", "attribute"];

/** 主进程自身入口具备全部已登记能力，含为后续批准/验收保留的 manage 位。 */
export const MAIN_CAPABILITIES: readonly Capability[] = ["read", "edit", "init", "source", "attribute", "manage"];

/** 判断能力数组是否包含某项；缺失即不具备，不按入口名推断。 */
export function includesCapability(list: readonly Capability[], capability: Capability): boolean {
  return list.includes(capability);
}
