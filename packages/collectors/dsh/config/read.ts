import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readProtectedConfig, type ConfigRoots, type ProtectedConfig } from "../../windows/config-store.js";

/** 配置读取结果：可用配置或明确的不可用原因；不可用时插件显示来源不可用，不匿名退化。 */
export type ConfigLoadResult =
  | { readonly ok: true; readonly config: ProtectedConfig }
  | { readonly ok: false; readonly reason: "CONFIG_UNAVAILABLE" | "CONFIG_EXPIRED" | "IDENTITY_MISSING" };

/** 定位最近一次运行的配置根：只取最新的运行子目录，不向更早的运行回退，也不进入链接目录。 */
export function resolveConfigRoots(base: string): ConfigRoots | null {
  if (!existsSync(base)) return null;
  const names = readdirSync(base).filter(/** 只接受本项目按运行建立的子目录。 */ (name) => name.startsWith("run-")).sort().reverse();
  for (const name of names) {
    const run = join(base, name);
    const attributes = lstatSync(run);
    if (attributes.isSymbolicLink() || !attributes.isDirectory()) continue;
    return { base, run };
  }
  return null;
}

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
/** 按新到旧尝试各次运行目录，返回第一个能读到的配置；都不行时给出最后一个原因。 */
export function loadLatestCollectorConfig(helperScript: string, base: string, at: Date): ConfigLoadResult {
  if (!existsSync(base)) return { ok: false, reason: "CONFIG_UNAVAILABLE" };
  const names = readdirSync(base).filter(/** 只接受本项目按运行建立的子目录。 */ (name) => name.startsWith("run-")).sort().reverse();
  let last: ConfigLoadResult = { ok: false, reason: "CONFIG_UNAVAILABLE" };
  for (const name of names) {
    const run = join(base, name);
    const attributes = lstatSync(run);
    if (attributes.isSymbolicLink() || !attributes.isDirectory()) continue;
    const loaded = loadCollectorConfig(helperScript, { base, run }, at);
    if (loaded.ok) return loaded;
    last = loaded;
  }
  return last;
}
