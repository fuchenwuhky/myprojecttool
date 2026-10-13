import { spawnSync } from "node:child_process";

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

/** 调用受审阅的固定保护助手；解释器与脚本路径固定，不修改执行策略、不绕过限制。 */
function invokeHelper(scriptPath: string, configRoot: string, request: HelperRequest): ProtectionResult {
  const execution = spawnSync("powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", scriptPath, "-Root", configRoot],
    { input: JSON.stringify(request), encoding: "utf8", windowsHide: true, timeout: 20000, maxBuffer: 4 * 1024 * 1024 });
  if (execution.error || execution.status !== 0) return { ok: false, error: "HELPER_UNAVAILABLE" };
  try {
    const parsed = JSON.parse(execution.stdout) as { ok?: unknown; data?: unknown; error?: unknown };
    if (parsed.ok !== true) return { ok: false, error: typeof parsed.error === "string" ? parsed.error : "HELPER_FAILED" };
    return { ok: true, data: typeof parsed.data === "string" ? parsed.data : "" };
  } catch {
    return { ok: false, error: "HELPER_RESULT_INVALID" };
  }
}

/** 用当前用户范围保护明文并原子写入配置根内的目标；明文只经管道进入助手内存。 */
export function protectToFile(scriptPath: string, configRoot: string, targetPath: string, plaintext: string): ProtectionResult {
  return invokeHelper(scriptPath, configRoot,
    { mode: "protect", path: targetPath, data: Buffer.from(plaintext, "utf8").toString("base64") });
}

/** 读取并解密配置根内的目标；失败只给稳定编号，不返回任何文件内容。 */
export function unprotectFromFile(scriptPath: string, configRoot: string, targetPath: string): ProtectionResult {
  return invokeHelper(scriptPath, configRoot, { mode: "unprotect", path: targetPath });
}

/** 只对本次新建的配置子目录设置当前用户与 SYSTEM 权限；目标不是配置根直接子目录时拒绝。 */
export function hardenDirectory(scriptPath: string, configRoot: string, targetDirectory: string): ProtectionResult {
  return invokeHelper(scriptPath, configRoot, { mode: "harden", path: targetDirectory });
}
