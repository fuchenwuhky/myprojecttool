import { readProtectedConfig, type ConfigRoots, type ProtectedConfig } from "../../windows/config-store.js";

/** 配置读取结果：可用配置或明确的不可用原因；不可用时插件显示来源不可用，不匿名退化。 */
export type ConfigLoadResult =
  | { readonly ok: true; readonly config: ProtectedConfig }
  | { readonly ok: false; readonly reason: "CONFIG_UNAVAILABLE" | "CONFIG_EXPIRED" | "IDENTITY_MISSING" };

/** 读取并核验受保护配置：解密失败、身份为空或已到期都按来源不可用处理。 */
export function loadCollectorConfig(helperScript: string, roots: ConfigRoots, at: Date): ConfigLoadResult {
  let config: ProtectedConfig;
  try {
    config = readProtectedConfig(helperScript, roots);
  } catch {
    return { ok: false, reason: "CONFIG_UNAVAILABLE" };
  }
  if (config.sourceIdentity === "") return { ok: false, reason: "IDENTITY_MISSING" };
  if (config.expiresAt <= at.toISOString()) return { ok: false, reason: "CONFIG_EXPIRED" };
  return { ok: true, config };
}
