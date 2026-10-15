import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { hardenDirectory, protectToFile, unprotectFromFile } from "./config-protection.js";

/** 配置目录归属标记；与本应用数据目录标记分开，避免误认他人目录。 */
const marker = "MYPROJECTTOOL-C01-COLLECTOR-CONFIG";
const markerFile = "OWNER.txt";
const configFile = "plugin-config.dat";

/** 受保护配置内容：端口、来源、有效期、目录许可、已确认会话与绑定版本。 */
export interface ProtectedConfig {
  readonly protocolVersion: "C01/1";
  readonly sourceId: string;
  readonly sourceIdentity: string;
  readonly port: number;
  readonly allowedRoot: string | null;
  readonly confirmedSessions: readonly string[];
  readonly bindingVersions: Readonly<Record<string, { readonly runId: string; readonly bindingId: string }>>;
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
