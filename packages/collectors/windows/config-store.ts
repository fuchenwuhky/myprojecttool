import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { hardenDirectory, protectToFile, unprotectFromFile, unprotectFromFileAsync,
  type HelperCallOptions } from "./config-protection.js";

/** 配置目录归属标记；与本应用数据目录标记分开，避免误认他人目录。 */
const marker = "MYPROJECTTOOL-C01-COLLECTOR-CONFIG";
const markerFile = "OWNER.txt";
const configFile = "plugin-config.dat";
/** 当前运行指针文件名；由业务进程在成功写入配置后原子更新，读取方优先据此定位配置。 */
const pointerFile = "current-run.json";
/** 运行目录名的允许形状；只接受本项目按运行建立的目录，避免指针被用来指向任意路径。 */
const runNamePattern = /^run-[0-9A-Za-z:.\-]{1,80}$/;
/** 指针文件的体积上限；超过即判为损坏，不做全量解析。 */
const maxPointerBytes = 4096;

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

/** 把当前运行写入指针文件；先写临时文件再改名，读方看到的要么是旧值要么是新值。
 *  传入 fingerprint 时一并写入，读侧据此判断指针是否属于本实例；不传保持旧格式。 */
export function writeCurrentRunPointer(base: string, run: string, fingerprint?: string): void {
  const name = basename(run);
  if (!runNamePattern.test(name)) throw new Error("CONFIG_POINTER_INVALID");
  const target = join(base, pointerFile);
  const temporary = `${target}.tmp`;
  const payload = fingerprint === undefined ? { run: name, writtenAt: new Date().toISOString() }
    : { run: name, writtenAt: new Date().toISOString(), dataDirFingerprint: fingerprint };
  writeFileSync(temporary, JSON.stringify(payload), { encoding: "utf8" });
  renameSync(temporary, target);
}

/** 读取当前运行指针；缺失、损坏或指向不安全目录都返回 null，由调用方按有界回退处理。 */export function readCurrentRunPointer(base: string): string | null {
  const target = join(base, pointerFile);
  try {
    if (!existsSync(target)) return null;
    const attributes = lstatSync(target);
    if (!attributes.isFile() || attributes.isSymbolicLink()) return null;
    if (attributes.size > maxPointerBytes) return null;
    const parsed = JSON.parse(readFileSync(target, "utf8")) as { run?: unknown };
    if (typeof parsed.run !== "string" || !runNamePattern.test(parsed.run)) return null;
    const run = join(base, parsed.run);
    const runAttributes = lstatSync(run);
    if (runAttributes.isSymbolicLink() || !runAttributes.isDirectory()) return null;
    return run;
  } catch {
    return null;
  }
}

/** 读取指针文件的修改时间；只做一次轻量 stat，不读内容、不启动助手，供廉价过期判断使用。 */
export function currentRunPointerMtimeMs(base: string): number | null {
  try {
    const attributes = lstatSync(join(base, pointerFile));
    return attributes.isFile() && !attributes.isSymbolicLink() ? attributes.mtimeMs : null;
  } catch {
    return null;
  }
}

/** 当前运行指针的状态：目标运行目录、指针文件修改时间与数据目录指纹；前两者可用才返回，否则 null。 */
export interface CurrentRunPointer {
  readonly run: string;
  readonly mtimeMs: number;
  readonly dataDirFingerprint: string | null;
}

/** 解析指针里的数据目录指纹；旧指针没有该字段时按 null（无法证明是别人的）。 */
function pointerFingerprint(parsed: { dataDirFingerprint?: unknown }): string | null {
  return typeof parsed.dataDirFingerprint === "string" && parsed.dataDirFingerprint.length > 0
    ? parsed.dataDirFingerprint : null;
}

/** 读取当前运行指针状态；缺失、损坏、目标不安全或时间不可读都返回 null，调用方据此暂停采集。 */
export function readCurrentRunPointerState(base: string): CurrentRunPointer | null {
  const run = readCurrentRunPointer(base);
  if (run === null) return null;
  const mtimeMs = currentRunPointerMtimeMs(base);
  if (mtimeMs === null) return null;
  let fingerprint: string | null = null;
  try {
    fingerprint = pointerFingerprint(JSON.parse(readFileSync(join(base, pointerFile), "utf8")) as { dataDirFingerprint?: unknown });
  } catch {
    return null;
  }
  return { run, mtimeMs, dataDirFingerprint: fingerprint };
}

/** 异步读取当前运行指针状态；供宿主内插件路径使用，等待期间不占用宿主线程。
 *  校验规则与同步版本一致：缺失、损坏、目标不安全或时间不可读都返回 null。 */
export async function readCurrentRunPointerStateAsync(base: string): Promise<CurrentRunPointer | null> {
  const target = join(base, pointerFile);
  try {
    const attributes = await lstat(target);
    if (!attributes.isFile() || attributes.isSymbolicLink()) return null;
    if (attributes.size > maxPointerBytes) return null;
    const parsed = JSON.parse(await readFile(target, "utf8")) as { run?: unknown };
    if (typeof parsed.run !== "string" || !runNamePattern.test(parsed.run)) return null;
    const run = join(base, parsed.run);
    const runAttributes = await lstat(run);
    if (runAttributes.isSymbolicLink() || !runAttributes.isDirectory()) return null;
    return { run, mtimeMs: attributes.mtimeMs, dataDirFingerprint: null };
  } catch {
    return null;
  }
}

/** 保护并原子写入配置对象；写入成功后同步更新当前运行指针。 */
export function writeProtectedConfig(scriptPath: string, roots: ConfigRoots, config: ProtectedConfig): void {
  const result = protectToFile(scriptPath, roots.base, join(roots.run, configFile), JSON.stringify(config));
  if (!result.ok) throw new Error(result.error);
  writeCurrentRunPointer(roots.base, roots.run);
}

/** 读取并解密配置对象；失败抛出稳定编号，调用方显示来源不可用而不匿名退化。 */
export function readProtectedConfig(scriptPath: string, roots: ConfigRoots): ProtectedConfig {
  const result = unprotectFromFile(scriptPath, roots.base, join(roots.run, configFile));
  if (!result.ok) throw new Error(result.error);
  return parseProtectedConfig(result.data);
}

/** 异步读取并解密配置对象；供宿主内只读路径使用，可被取消，等待期间不阻塞事件处理。 */
export async function readProtectedConfigAsync(scriptPath: string, roots: ConfigRoots,
  options: HelperCallOptions): Promise<ProtectedConfig> {
  const result = await unprotectFromFileAsync(scriptPath, roots.base, join(roots.run, configFile), options);
  if (!result.ok) throw new Error(result.error);
  return parseProtectedConfig(result.data);
}

/** 解析助手返回的 base64 配置内容并核对协议版本；形状不符即抛出稳定编号。 */
function parseProtectedConfig(data: string): ProtectedConfig {
  const parsed = JSON.parse(Buffer.from(data, "base64").toString("utf8")) as ProtectedConfig;
  if (parsed.protocolVersion !== "C01/1") throw new Error("CONFIG_VERSION_UNSUPPORTED");
  return parsed;
}
