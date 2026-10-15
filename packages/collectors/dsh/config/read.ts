import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readCurrentRunPointer, readProtectedConfig, readProtectedConfigAsync, type ConfigRoots,
  type ProtectedConfig } from "../../windows/config-store.js";

/** 配置读取结果：可用配置或明确的不可用原因；不可用时插件显示来源不可用，不匿名退化。 */
export type ConfigLoadResult =
  | { readonly ok: true; readonly config: ProtectedConfig }
  | { readonly ok: false; readonly reason: "CONFIG_UNAVAILABLE" | "CONFIG_EXPIRED" | "IDENTITY_MISSING" };

/** 单轮配置刷新的工作量上限：候选目录数、单次助手等待与整轮时限。 */
export interface ConfigScanLimits {
  readonly candidateLimit: number;
  readonly helperTimeoutMs: number;
  readonly roundDeadlineMs: number;
}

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
  return verifyConfig(config, at);
}

/** 按有界候选定位配置根：优先当前运行指针，指针缺失或损坏时才按目录名新到旧取有限个候选。 */
export function listConfigCandidates(base: string, limit: number): ConfigRoots[] {
  if (!existsSync(base)) return [];
  const pointed = readCurrentRunPointer(base);
  if (pointed !== null) return [{ base, run: pointed }];
  const names = readdirSync(base).filter(/** 只接受本项目按运行建立的子目录。 */ (name) => name.startsWith("run-"))
    .sort().reverse().slice(0, Math.max(0, limit));
  const roots: ConfigRoots[] = [];
  for (const name of names) {
    const run = join(base, name);
    try {
      const attributes = lstatSync(run);
      if (attributes.isSymbolicLink() || !attributes.isDirectory()) continue;
      roots.push({ base, run });
    } catch {
      continue;
    }
  }
  return roots;
}

/** 异步读取并核验单个配置根；失败或超时按来源不可用处理，不匿名退化。 */
export async function loadCollectorConfigAsync(helperScript: string, roots: ConfigRoots, at: Date,
  timeoutMs: number): Promise<ConfigLoadResult> {
  let config: ProtectedConfig;
  try {
    config = await readProtectedConfigAsync(helperScript, roots, timeoutMs);
  } catch {
    return { ok: false, reason: "CONFIG_UNAVAILABLE" };
  }
  return verifyConfig(config, at);
}

/** 在整轮时限内按有界候选异步读取配置；候选数与单次等待都受限，超时即返回不可用。 */
export async function loadCollectorConfigWithinDeadline(helperScript: string, base: string, at: Date,
  limits: ConfigScanLimits): Promise<ConfigLoadResult> {
  const deadline = Date.now() + limits.roundDeadlineMs;
  let last: ConfigLoadResult = { ok: false, reason: "CONFIG_UNAVAILABLE" };
  for (const roots of listConfigCandidates(base, limits.candidateLimit)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return last;
    const loaded = await loadCollectorConfigAsync(helperScript, roots, at, Math.min(limits.helperTimeoutMs, remaining));
    if (loaded.ok) return loaded;
    last = loaded;
  }
  return last;
}

/** 核验身份与绝对到期时间；身份为空或已到期都不算可用配置。 */
function verifyConfig(config: ProtectedConfig, at: Date): ConfigLoadResult {
  if (config.sourceIdentity === "") return { ok: false, reason: "IDENTITY_MISSING" };
  if (config.expiresAt <= at.toISOString()) return { ok: false, reason: "CONFIG_EXPIRED" };
  return { ok: true, config };
}
