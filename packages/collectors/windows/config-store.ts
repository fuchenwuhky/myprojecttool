import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import { basename, dirname, join, resolve, sep } from "node:path";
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
/** 按来源分槽的目录名；每个来源一个槽位，互不覆盖。 */
const slotsDirectory = "slots";
/** 槽位名只接受来源编号的安全形状，避免把指针写到别的路径。 */
const sourceIdPattern = /^[A-Za-z0-9_-]{1,64}$/;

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
  /** 写这份配置的实例数据目录指纹；插件读侧据此确认指针与配置同源。旧配置没有该字段。 */
  readonly dataDirFingerprint?: string;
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

/** 按来源的槽位指针路径；来源编号形状不合法时拒绝，防路径穿越。 */
export function slotPointerPath(base: string, sourceId: string): string {
  if (!sourceIdPattern.test(sourceId)) throw new Error("CONFIG_SLOT_INVALID");
  return join(base, slotsDirectory, sourceId, pointerFile);
}

/** 把当前运行写入指针文件；先写临时文件再改名，读方看到的要么是旧值要么是新值。
 *  传入 fingerprint 时一并写入，读侧据此判断指针是否属于本实例；不传保持旧格式。
 *  传入 sourceId 时写入该来源自己的槽位（父目录不存在则创建），不再动旧单槽位。 */
export function writeCurrentRunPointer(base: string, run: string, fingerprint?: string, sourceId?: string): void {
  const name = basename(run);
  if (!runNamePattern.test(name)) throw new Error("CONFIG_POINTER_INVALID");
  const target = sourceId === undefined ? join(base, pointerFile) : slotPointerPath(base, sourceId);
  mkdirSync(dirname(target), { recursive: true });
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

/** 列出已有槽位的来源编号；只收形状合法的目录名，供读侧按指纹找回本实例自己的槽位。 */
export function listSourceSlots(base: string): readonly string[] {
  try {
    return readdirSync(join(base, slotsDirectory), { withFileTypes: true })
      .filter(/** 只收目录且名字合法。 */ (entry) => entry.isDirectory() && sourceIdPattern.test(entry.name))
      .map(/** 取槽位名。 */ (entry) => entry.name);
  } catch {
    return [];
  }
}

/** 解析指针里的数据目录指纹；旧指针没有该字段时按 null（无法证明是别人的）。 */
function pointerFingerprint(parsed: { dataDirFingerprint?: unknown }): string | null {
  return typeof parsed.dataDirFingerprint === "string" && parsed.dataDirFingerprint.length > 0
    ? parsed.dataDirFingerprint : null;
}

/** 解析指针正文；形状不合法返回 null。 */
function parsePointer(text: string): { readonly run: string; readonly fingerprint: string | null } | null {
  try {
    const parsed = JSON.parse(text) as { run?: unknown; dataDirFingerprint?: unknown };
    if (typeof parsed.run !== "string" || !runNamePattern.test(parsed.run)) return null;
    return { run: parsed.run, fingerprint: pointerFingerprint(parsed) };
  } catch {
    return null;
  }
}

/** 把指针里的运行目录名落到 runParent 内并确认是真实目录；穿越、链接或缺失返回 null。 */
function safeRunPath(runParent: string, name: string): string | null {
  const parent = resolve(runParent);
  const run = resolve(parent, name);
  if (run !== parent && !run.startsWith(`${parent}${sep}`)) return null;
  try {
    const attributes = lstatSync(run);
    return attributes.isSymbolicLink() || !attributes.isDirectory() ? null : run;
  } catch {
    return null;
  }
}

/** 异步版的运行目录校验；规则与同步版一致。 */
async function safeRunPathAsync(runParent: string, name: string): Promise<string | null> {
  const parent = resolve(runParent);
  const run = resolve(parent, name);
  if (run !== parent && !run.startsWith(`${parent}${sep}`)) return null;
  try {
    const attributes = await lstat(run);
    return attributes.isSymbolicLink() || !attributes.isDirectory() ? null : run;
  } catch {
    return null;
  }
}

/** 在给定指针文件上做一次同步解析；运行目录必须落在 runParent 之内，不接受链接或穿越。 */
function pointerStateAt(target: string, runParent: string): CurrentRunPointer | null {
  try {
    if (!existsSync(target)) return null;
    const attributes = lstatSync(target);
    if (!attributes.isFile() || attributes.isSymbolicLink() || attributes.size > maxPointerBytes) return null;
    const parsed = parsePointer(readFileSync(target, "utf8"));
    const run = parsed === null ? null : safeRunPath(runParent, parsed.run);
    return parsed === null || run === null ? null
      : { run, mtimeMs: attributes.mtimeMs, dataDirFingerprint: parsed.fingerprint };
  } catch {
    return null;
  }
}

/** 异步版指针解析；与同步版同一套校验与指纹解析，等待期间不占宿主线程。 */
async function pointerStateAtAsync(target: string, runParent: string): Promise<CurrentRunPointer | null> {
  try {
    const attributes = await lstat(target);
    if (!attributes.isFile() || attributes.isSymbolicLink() || attributes.size > maxPointerBytes) return null;
    const parsed = parsePointer(await readFile(target, "utf8"));
    const run = parsed === null ? null : await safeRunPathAsync(runParent, parsed.run);
    return parsed === null || run === null ? null
      : { run, mtimeMs: attributes.mtimeMs, dataDirFingerprint: parsed.fingerprint };
  } catch {
    return null;
  }
}

/** 读取旧单槽位指针状态；缺失、损坏、目标不安全或时间不可读都返回 null。 */
export function readCurrentRunPointerState(base: string): CurrentRunPointer | null {
  return pointerStateAt(join(base, pointerFile), base);
}

/** 读取某来源自己的槽位指针状态；槽位不存在、损坏或指向不安全目录都返回 null。 */
export function readSourceRunPointerState(base: string, sourceId: string): CurrentRunPointer | null {
  try {
    return pointerStateAt(slotPointerPath(base, sourceId), join(base, slotsDirectory, sourceId));
  } catch {
    return null;
  }
}

/** 异步读取旧单槽位指针状态；校验与指纹解析同同步版。 */
export async function readCurrentRunPointerStateAsync(base: string): Promise<CurrentRunPointer | null> {
  return pointerStateAtAsync(join(base, pointerFile), base);
}

/** 异步读取某来源槽位指针；插件刷新路径用它定位自己的那份配置。 */
export async function readSourceRunPointerStateAsync(base: string, sourceId: string): Promise<CurrentRunPointer | null> {
  try {
    return pointerStateAtAsync(slotPointerPath(base, sourceId), join(base, slotsDirectory, sourceId));
  } catch {
    return null;
  }
}

/** 保护并原子写入配置对象。默认仍更新旧单槽位（旧装与既有用例依赖）；
 *  来源槽位写入时传 `{ writePointer: false }`，由调用方显式写该来源自己的槽位指针。 */
export function writeProtectedConfig(scriptPath: string, roots: ConfigRoots, config: ProtectedConfig,
  options?: { readonly writePointer?: boolean }): void {
  const result = protectToFile(scriptPath, roots.base, join(roots.run, configFile), JSON.stringify(config));
  if (!result.ok) throw new Error(result.error);
  if (options?.writePointer !== false) writeCurrentRunPointer(roots.base, roots.run);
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
