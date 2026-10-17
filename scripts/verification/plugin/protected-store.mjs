import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** 本文件所在目录；固定工具副本放在仓库外时，助手与脚本同目录。 */
const here = dirname(fileURLToPath(import.meta.url));
/** 仓库根：本文件位于 scripts/verification/plugin，向上三级即仓库根。 */
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
/** 仓库内助手路径；复制到仓库外使用时由 resolveHelper 改用同目录副本。 */
export const helperScript = join(repoRoot, "packages", "collectors", "windows", "protect.ps1");

/** 计算字节的 SHA-256；用于记录与恢复前核对完整性。 */
export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** 调用固定助手一次：只允许 protect／unprotect 两种模式，失败抛稳定编号，不回显内容。
 *  helper 为助手路径，root 为允许写入的根目录，request 为请求对象。 */
function callHelper(helper, root, request) {
  const result = spawnSync("powershell.exe",
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", helper, root],
    { input: JSON.stringify(request), encoding: "utf8", windowsHide: true, timeout: 60000 });
  if (result.status !== 0) throw new Error("PROTECTION_HELPER_UNAVAILABLE");
  const line = (result.stdout ?? "").trim().split(/\r?\n/).pop() ?? "";
  let parsed;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new Error("PROTECTION_HELPER_INVALID_OUTPUT");
  }
  if (parsed.ok !== true) throw new Error(typeof parsed.error === "string" ? parsed.error : "PROTECTION_FAILED");
  return parsed;
}

/** 用当前用户 DPAPI 保护一段字节并写入目标路径；root 必须是目标所在目录，返回值未验证，由调用方核对。 */
export function protectBytes(helper, root, targetPath, bytes) {
  callHelper(helper, root, { mode: "protect", path: targetPath, data: bytes.toString("base64") });
  return readFileSync(targetPath);
}

/** 解密受保护文件并返回原始字节；失败抛出稳定编号，不把密文当明文返回。 */
export function unprotectBytes(helper, root, targetPath) {
  const parsed = callHelper(helper, root, { mode: "unprotect", path: targetPath });
  return Buffer.from(String(parsed.data ?? ""), "base64");
}

/** 解析要用的助手：显式路径优先；其次本文件同目录的 `protect.ps1`（固定工具副本场景）；
 *  都没有时用仓库内路径。这样把脚本复制到仓库外仍用同一个受审阅助手，不需要改代码或新建仓库。 */
export function resolveHelper(explicit) {
  if (explicit) return explicit;
  const sibling = join(here, "protect.ps1");
  return existsSync(sibling) ? sibling : helperScript;
}

/** 计算文件所在目录，供助手根目录参数使用。 */
export function directoryOf(path) {
  return dirname(path);
}
