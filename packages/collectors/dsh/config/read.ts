import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readCurrentRunPointerStateAsync, readProtectedConfig, readProtectedConfigAsync, type ConfigRoots,
  type ProtectedConfig } from "../../windows/config-store.js";
import type { HelperCallOptions } from "../../windows/config-protection.js";

/** 配置读取结果：可用配置或明确的不可用原因；不可用时插件显示来源不可用，不匿名退化。 */
export type ConfigLoadResult =
  | { readonly ok: true; readonly config: ProtectedConfig }
  | { readonly ok: false; readonly reason: "CONFIG_UNAVAILABLE" | "CONFIG_EXPIRED" | "IDENTITY_MISSING" };

/** 单轮配置刷新的工作量上限：单次助手等待与整轮时限；两者都按间隔时钟衡量。 */
export interface ConfigScanLimits {
  readonly helperTimeoutMs: number;
  readonly roundDeadlineMs: number;
}

/** 定位最近一次运行的配置根：只取最新的运行子目录，不向更早的运行回退，也不进入链接目录。
 *  仅用于诊断与既有用例；插件运行路径使用 resolveCurrentRoots，不按目录名猜测当前运行。 */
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

/** 解析当前运行配置根：只认当前运行指针。指针缺失、损坏或目标不安全一律返回 null，
 *  由调用方暂停该来源采集并记录原因，绝不用更早的运行目录兜底。 */
export async function resolveCurrentRoots(base: string): Promise<ConfigRoots | null> {
  const pointer = await readCurrentRunPointerStateAsync(base);
  return pointer === null ? null : { base, run: pointer.run };
}

/** 异步读取并核验单个配置根；失败、超时或取消都按来源不可用处理，不匿名退化。 */
export async function loadCollectorConfigAsync(helperScript: string, roots: ConfigRoots, at: Date,
  options: HelperCallOptions): Promise<ConfigLoadResult> {
  let config: ProtectedConfig;
  try {
    config = await readProtectedConfigAsync(helperScript, roots, options);
  } catch {
    return { ok: false, reason: "CONFIG_UNAVAILABLE" };
  }
  return verifyConfig(config, at);
}

/** 一次当前运行读取的输入：预算与可选取消信号；只读指针指向的那一个目录。 */
export interface CurrentConfigRead {
  readonly limits: ConfigScanLimits;
  readonly signal?: AbortSignal;
  /** 整轮截止点（单调时钟毫秒）；读取与助手都必须落在剩余预算内。 */
  readonly deadlineMs?: number;
}

/** 在整轮时限内读取**当前运行**配置：只读指针指向的那一个目录，可被取消，超时即不可用。 */
export async function loadCurrentConfig(helperScript: string, base: string, at: Date,
  read: CurrentConfigRead): Promise<ConfigLoadResult> {
  let roots: ConfigRoots | null;
  try {
    roots = await resolveCurrentRoots(base);
  } catch {
    return { ok: false, reason: "CONFIG_UNAVAILABLE" };
  }
  if (roots === null) return { ok: false, reason: "CONFIG_UNAVAILABLE" };
  if (read.signal?.aborted === true) return { ok: false, reason: "CONFIG_UNAVAILABLE" };
  const remaining = read.deadlineMs === undefined ? read.limits.roundDeadlineMs
    : read.deadlineMs - performance.now();
  if (remaining <= 0) return { ok: false, reason: "CONFIG_UNAVAILABLE" };
  const timeoutMs = Math.min(read.limits.helperTimeoutMs, remaining);
  return loadCollectorConfigAsync(helperScript, roots, at, { timeoutMs, signal: read.signal });
}

/** 核验身份与绝对到期时间；身份为空或已到期都不算可用配置。 */
function verifyConfig(config: ProtectedConfig, at: Date): ConfigLoadResult {
  if (config.sourceIdentity === "") return { ok: false, reason: "IDENTITY_MISSING" };
  if (config.expiresAt <= at.toISOString()) return { ok: false, reason: "CONFIG_EXPIRED" };
  return { ok: true, config };
}
