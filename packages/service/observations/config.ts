import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { hardenDirectory, protectToFile, unprotectFromFile } from "../../collectors/windows/config-protection.js";
import type { RunBindingRow, RunRow, SourceRow } from "../permissions/rows.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 配置目录归属标记；与本应用数据目录标记分开，避免误认他人目录。 */
const marker = "MYPROJECTTOOL-C01-COLLECTOR-CONFIG";
const markerFile = "OWNER.txt";
const configFile = "plugin-config.dat";

/** 受保护配置的有效期；到期后插件按来源不可用处理，不延长也不匿名退化。 */
const validityMs = 12 * 60 * 60 * 1000;

/** 受保护配置内容：端口、来源、有效期、目录许可、已确认会话与绑定版本。 */
export interface ProtectedConfig {
  readonly protocolVersion: "C01/1";
  readonly sourceId: string;
  readonly sourceIdentity: string;
  readonly port: number;
  readonly allowedRoot: string | null;
  readonly confirmedSessions: readonly string[];
  readonly bindingVersion: { readonly runId: string; readonly bindingId: string } | null;
  readonly issuedAt: string;
  readonly expiresAt: string;
}

/** 配置根与本次运行子目录；两者都只用于本项目，不影响 dsh 既有目录。 */
export interface ConfigRoots {
  readonly base: string;
  readonly run: string;
}

/** 核验目录是真实存在的普通目录且不是链接。 */
function assertDirectory(path: string): void {
  const attributes = lstatSync(path);
  if (attributes.isSymbolicLink() || !attributes.isDirectory()) throw new Error("CONFIG_DIRECTORY_UNSAFE");
}

/** 在读取已存在标记前核对链接与精确大小；未知标记不读取全量内容，不覆盖原件。 */
function assertMarker(identity: string): void {
  if (!existsSync(identity)) throw new Error("CONFIG_OWNERSHIP_UNKNOWN");
  const attributes = lstatSync(identity);
  if (!attributes.isFile() || attributes.isSymbolicLink()) throw new Error("CONFIG_MARKER_UNSAFE");
  if (attributes.size !== Buffer.byteLength(marker)) throw new Error("CONFIG_OWNERSHIP_UNKNOWN");
  if (readFileSync(identity, "utf8") !== marker) throw new Error("CONFIG_OWNERSHIP_UNKNOWN");
}

/** 为本次运行建立独立配置子目录并只对新目录设置权限；归属不明即停止，不覆盖未知文件。 */
export function prepareConfigRoot(scriptPath: string, baseDirectory: string): ConfigRoots {
  const base = resolve(baseDirectory);
  if (!existsSync(base)) mkdirSync(base, { recursive: true });
  assertDirectory(base);
  const run = join(base, `run-${new Date().toISOString().replaceAll(/[:.]/g, "-")}`);
  if (existsSync(run)) {
    assertDirectory(run);
    assertMarker(join(run, markerFile));
    return { base, run };
  }
  mkdirSync(run);
  writeFileSync(join(run, markerFile), marker, { encoding: "utf8", flag: "wx" });
  const hardened = hardenDirectory(scriptPath, base, run);
  if (!hardened.ok) throw new Error("CONFIG_HARDEN_FAILED");
  return { base, run };
}

/** 保护并原子写入配置对象；端口、身份或绑定变化时整体替换，不做就地修改。 */
export function writeProtectedConfig(scriptPath: string, roots: ConfigRoots, config: ProtectedConfig): void {
  const result = protectToFile(scriptPath, roots.base, join(roots.run, configFile), JSON.stringify(config));
  if (!result.ok) throw new Error(result.error);
}

/** 读取并解密配置对象；失败抛出稳定编号，调用方显示来源不可用而不匿名退化。 */
export function readProtectedConfig(scriptPath: string, roots: ConfigRoots): ProtectedConfig {
  const result = unprotectFromFile(scriptPath, roots.base, join(roots.run, configFile));
  if (!result.ok) throw new Error(result.error);
  const parsed = JSON.parse(Buffer.from(result.data, "base64").toString("utf8")) as ProtectedConfig;
  if (parsed.protocolVersion !== "C01/1") throw new Error("CONFIG_VERSION_UNSUPPORTED");
  return parsed;
}

/** 采集侧运行上下文：接收入口端口、固定助手与本次运行配置根；缺任一项时来源启停不可用。 */
export interface CollectorContext {
  readonly ingressPort: number;
  readonly helperScript: string;
  readonly roots: ConfigRoots;
}

/** 读取某来源已确认的会话编号，按登记顺序返回；用于写入受保护配置。 */
function confirmedSessions(database: ServiceDatabase, sourceId: string): string[] {
  return database.all<RunRow>("SELECT * FROM run WHERE source_id = ? ORDER BY created_at", [sourceId])
    .map(/** 只取会话引用，不返回其他列。 */ (run) => run.session_ref);
}

/** 读取某来源当前仍生效的绑定版本；没有生效绑定时为 null。 */
function currentBindingVersion(database: ServiceDatabase, sourceId: string): { runId: string; bindingId: string } | null {
  const runs = database.all<RunRow>("SELECT * FROM run WHERE source_id = ? ORDER BY created_at", [sourceId]);
  for (const run of runs) {
    const binding = database.get<RunBindingRow>("SELECT * FROM run_binding WHERE run_id = ? AND effective_to IS NULL", [run.id]);
    if (binding) return { runId: run.id, bindingId: binding.id };
  }
  return null;
}

/** 写入受保护配置：端口、来源、有效期、目录许可、已确认会话、绑定版本与加密身份。 */
export function writeSourceConfig(context: CollectorContext, database: ServiceDatabase, source: SourceRow, secret: string): void {
  const issuedAt = new Date();
  const config: ProtectedConfig = { protocolVersion: "C01/1", sourceId: source.id, sourceIdentity: secret,
    port: context.ingressPort, allowedRoot: source.allowed_root,
    confirmedSessions: confirmedSessions(database, source.id), bindingVersion: currentBindingVersion(database, source.id),
    issuedAt: issuedAt.toISOString(), expiresAt: new Date(issuedAt.getTime() + validityMs).toISOString() };
  writeProtectedConfig(context.helperScript, context.roots, config);
}

/** 停用来源时写入不可用配置：身份置空且立即到期，插件按来源不可用处理而不匿名退化。 */
export function disableSourceConfig(context: CollectorContext, database: ServiceDatabase, source: SourceRow): void {
  const now = new Date().toISOString();
  const config: ProtectedConfig = { protocolVersion: "C01/1", sourceId: source.id, sourceIdentity: "",
    port: context.ingressPort, allowedRoot: source.allowed_root, confirmedSessions: [],
    bindingVersion: currentBindingVersion(database, source.id), issuedAt: now, expiresAt: now };
  writeProtectedConfig(context.helperScript, context.roots, config);
}
