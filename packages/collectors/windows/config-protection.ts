import { spawn, spawnSync } from "node:child_process";
import { chmodSync, lstatSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { lstat as lstatAsync, readFile as readFileAsync } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { decryptBytes, encryptBytes } from "../crypto/aes-gcm.js";
import { loadOrCreateSecretKey } from "../crypto/keyfile.js";

/** 固定助手的一次调用结果；失败只给稳定编号，不回传秘密或异常正文。 */
export type ProtectionResult =
  | { readonly ok: true; readonly data: string }
  | { readonly ok: false; readonly error: string };

/** 一次助手请求的内容；秘密以 base64 明文经标准输入传入，不进入参数或环境变量。 */
interface HelperRequest {
  readonly mode: "protect" | "unprotect" | "harden";
  readonly path: string;
  readonly data?: string;
}

/** 助手输出的字节上限；超过即判为非法结果，避免异常输出占满内存。 */
const maxHelperOutputBytes = 4 * 1024 * 1024;

/** 助手命令行参数；解释器与脚本路径固定，不修改执行策略、不绕过限制。 */
function helperArguments(scriptPath: string, configRoot: string): string[] {
  return ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", scriptPath, "-Root", configRoot];
}

/** 解析助手标准输出；只接受固定形状，失败给稳定编号。 */
function parseHelperOutput(stdout: string): ProtectionResult {
  try {
    const parsed = JSON.parse(stdout) as { ok?: unknown; data?: unknown; error?: unknown };
    if (parsed.ok !== true) return { ok: false, error: typeof parsed.error === "string" ? parsed.error : "HELPER_FAILED" };
    return { ok: true, data: typeof parsed.data === "string" ? parsed.data : "" };
  } catch {
    return { ok: false, error: "HELPER_RESULT_INVALID" };
  }
}

/** 同步调用受审阅的固定保护助手；只供业务进程自身的写入与加固使用，不进入宿主事件路径。 */
function invokeHelper(scriptPath: string, configRoot: string, request: HelperRequest): ProtectionResult {
  const execution = spawnSync("powershell.exe", helperArguments(scriptPath, configRoot),
    { input: JSON.stringify(request), encoding: "utf8", windowsHide: true, timeout: 20000,
      maxBuffer: maxHelperOutputBytes });
  if (execution.error || execution.status !== 0) return { ok: false, error: "HELPER_UNAVAILABLE" };
  return parseHelperOutput(execution.stdout);
}

/** 一次异步助手调用的预算与取消信号；两者都由调用方给出，助手自身不设默认值。 */
export interface HelperCallOptions {
  readonly timeoutMs: number;
  readonly signal?: AbortSignal | undefined;
}

/** 异步调用固定助手：不阻塞调用方线程；超时、输出超限或外部取消都立即回收子进程。 */
export function invokeHelperAsync(scriptPath: string, configRoot: string, request: HelperRequest,
  options: HelperCallOptions): Promise<ProtectionResult> {
  const { timeoutMs, signal } = options;
  return new Promise(/** 以固定超时或取消结束等待并回收子进程；失败只给稳定编号。 */ (resolve) => {
    // 已取消的信号在启动前即拒绝：卸载后的等待点不得再新增助手进程。
    const cancelledBeforeSpawn = signal?.aborted ?? false;
    if (cancelledBeforeSpawn) {
      resolve({ ok: false, error: "HELPER_CANCELLED" });
      return;
    }
    let settled = false;
    let stdout = "";
    let timer: ReturnType<typeof setTimeout> | null = null;
    const child = spawn("powershell.exe", helperArguments(scriptPath, configRoot),
      { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
    const finish = /** 只结算一次，并清理超时定时器与取消监听。 */ (result: ProtectionResult): void => {
      if (settled) return;
      settled = true;
      if (timer !== null) clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = /** 取消即终止本插件自己启动的子进程。 */ (): void => {
      child.kill();
      finish({ ok: false, error: "HELPER_CANCELLED" });
    };
    timer = setTimeout(/** 超时即终止子进程，不让调用方无限等待。 */ () => {
      child.kill();
      finish({ ok: false, error: "HELPER_TIMEOUT" });
    }, timeoutMs);
    if (signal?.aborted === true) onAbort();
    else signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", /** 累积输出并设上限，超限立即判为非法结果。 */ (chunk: string) => {
      stdout += chunk;
      if (stdout.length > maxHelperOutputBytes) {
        child.kill();
        finish({ ok: false, error: "HELPER_OUTPUT_TOO_LARGE" });
      }
    });
    child.on("error", /** 启动失败按助手不可用处理。 */ () => finish({ ok: false, error: "HELPER_UNAVAILABLE" }));
    child.on("close", /** 正常结束按退出码与输出判定结果。 */ (code: number | null) => {
      finish(code === 0 ? parseHelperOutput(stdout) : { ok: false, error: "HELPER_UNAVAILABLE" });
    });
    child.stdin?.on("error", /** 子进程提前退出时忽略管道错误，最终结果由 close 决定。 */ () => undefined);
    child.stdin?.end(JSON.stringify(request));
  });
}

/** 目标是否位于配置根内（精确前缀 + 分隔符）；只做路径判断，不解析链接。 */
function isInside(configRoot: string, targetPath: string): boolean {
  const root = resolve(configRoot);
  const target = resolve(targetPath);
  return target === root || target.startsWith(root.endsWith(sep) ? root : `${root}${sep}`);
}

/** Linux 侧加密：AES-256-GCM，密钥文件 0600；写入先落临时文件再改名，保持 0600。 */
function protectToFileLinux(configRoot: string, targetPath: string, plaintext: string): ProtectionResult {
  if (!isInside(configRoot, targetPath)) return { ok: false, error: "CONFIG_PATH_UNSAFE" };
  const key = loadOrCreateSecretKey();
  if (!key.ok) return { ok: false, error: key.error };
  const encrypted = encryptBytes(key.key, Buffer.from(plaintext, "utf8"));
  if (!encrypted.ok) return { ok: false, error: encrypted.error };
  const temporary = `${targetPath}.tmp`;
  try {
    writeFileSync(temporary, Buffer.from(encrypted.data, "base64"), { mode: 0o600, flag: "w" });
    chmodSync(temporary, 0o600);
    renameSync(temporary, targetPath);
    return { ok: true, data: "" };
  } catch {
    return { ok: false, error: "CONFIG_WRITE_FAILED" };
  }
}

/** Linux 侧解密：拒绝链接与配置根外路径，失败只给稳定分类。 */
function unprotectFromFileLinux(configRoot: string, targetPath: string): ProtectionResult {
  if (!isInside(configRoot, targetPath)) return { ok: false, error: "CONFIG_PATH_UNSAFE" };
  try {
    const attributes = lstatSync(targetPath);
    if (!attributes.isFile() || attributes.isSymbolicLink()) return { ok: false, error: "CONFIG_FILE_UNSAFE" };
    const key = loadOrCreateSecretKey();
    if (!key.ok) return { ok: false, error: key.error };
    return decryptBytes(key.key, readFileSync(targetPath));
  } catch {
    return { ok: false, error: "CONFIG_UNAVAILABLE" };
  }
}

/** Linux 侧异步解密：读取与校验在事件线程外完成，规则与同步版本一致。 */
async function unprotectFromFileLinuxAsync(configRoot: string, targetPath: string): Promise<ProtectionResult> {
  if (!isInside(configRoot, targetPath)) return { ok: false, error: "CONFIG_PATH_UNSAFE" };
  try {
    const attributes = await lstatAsync(targetPath);
    if (!attributes.isFile() || attributes.isSymbolicLink()) return { ok: false, error: "CONFIG_FILE_UNSAFE" };
    const key = loadOrCreateSecretKey();
    if (!key.ok) return { ok: false, error: key.error };
    return decryptBytes(key.key, await readFileAsync(targetPath));
  } catch {
    return { ok: false, error: "CONFIG_UNAVAILABLE" };
  }
}

/** Linux 侧权限收紧：只允许配置根的直接子目录，设为 0700。 */
function hardenDirectoryLinux(configRoot: string, targetDirectory: string): ProtectionResult {
  const root = resolve(configRoot);
  const target = resolve(targetDirectory);
  if (dirname(target) !== root) return { ok: false, error: "CONFIG_DIRECTORY_UNSAFE" };
  try {
    const attributes = lstatSync(target);
    if (!attributes.isDirectory() || attributes.isSymbolicLink()) return { ok: false, error: "CONFIG_DIRECTORY_UNSAFE" };
    chmodSync(target, 0o700);
    return { ok: true, data: "" };
  } catch {
    return { ok: false, error: "CONFIG_HARDEN_FAILED" };
  }
}

/** 用当前用户范围保护明文并原子写入配置根内的目标；Windows 走 DPAPI 助手，其他平台走 AES-256-GCM。 */
export function protectToFile(scriptPath: string, configRoot: string, targetPath: string, plaintext: string): ProtectionResult {
  if (process.platform !== "win32") return protectToFileLinux(configRoot, targetPath, plaintext);
  return invokeHelper(scriptPath, configRoot,
    { mode: "protect", path: targetPath, data: Buffer.from(plaintext, "utf8").toString("base64") });
}

/** 读取并解密配置根内的目标；失败只给稳定编号，不返回任何文件内容。 */
export function unprotectFromFile(scriptPath: string, configRoot: string, targetPath: string): ProtectionResult {
  if (process.platform !== "win32") return unprotectFromFileLinux(configRoot, targetPath);
  return invokeHelper(scriptPath, configRoot, { mode: "unprotect", path: targetPath });
}

/** 异步读取并解密配置根内的目标；供宿主内只读路径使用，可被取消，不阻塞事件处理。 */
export function unprotectFromFileAsync(scriptPath: string, configRoot: string, targetPath: string,
  options: HelperCallOptions): Promise<ProtectionResult> {
  if (process.platform !== "win32") return unprotectFromFileLinuxAsync(configRoot, targetPath);
  return invokeHelperAsync(scriptPath, configRoot, { mode: "unprotect", path: targetPath }, options);
}

/** 只对本次新建的配置子目录设置当前用户权限；目标不是配置根直接子目录时拒绝。 */
export function hardenDirectory(scriptPath: string, configRoot: string, targetDirectory: string): ProtectionResult {
  if (process.platform !== "win32") return hardenDirectoryLinux(configRoot, targetDirectory);
  return invokeHelper(scriptPath, configRoot, { mode: "harden", path: targetDirectory });
}
