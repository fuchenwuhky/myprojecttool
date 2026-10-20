import { closeSync, constants, fchmodSync, lstatSync, mkdirSync, openSync, readFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

/** 密钥文件长度固定 32 字节；与 AES-256 对应，不接受其他长度。 */
const KEY_BYTES = 32;

/** 密钥读取结果：成功只回传内存密钥，失败给稳定分类，不返回路径细节或内容。 */
export type KeyResult =
  | { readonly ok: true; readonly key: Buffer }
  | { readonly ok: false; readonly error: string };

/** 密钥文件默认位置：$XDG_CONFIG_HOME 或 ~/.config 下的本项目目录；测试可用环境变量覆盖。 */
export function secretKeyPath(): string {
  const override = process.env.C01_SECRET_KEY_FILE;
  if (typeof override === "string" && override.length > 0) return override;
  const base = process.env.XDG_CONFIG_HOME && process.env.XDG_CONFIG_HOME.length > 0
    ? process.env.XDG_CONFIG_HOME
    : join(homedir(), ".config");
  return join(base, "myprojecttool-c01", "secret.key");
}

/** 目录必须存在、是普通目录且不是链接；非 Windows 平台还要求权限不向同组/其他用户开放。 */
function assertPrivateDirectory(path: string): boolean {
  const attributes = lstatSync(path);
  if (!attributes.isDirectory() || attributes.isSymbolicLink()) return false;
  // Windows 无 POSIX 权限位；密钥文件只用于非 Windows 路径，Windows 侧不按位判断。
  return process.platform === "win32" || (attributes.mode & 0o077) === 0;
}

/** 读取或创建 32 字节密钥；新建时目录 0700、文件 0600，且不覆盖已有文件。 */
export function loadOrCreateSecretKey(path = secretKeyPath()): KeyResult {
  try {
    const existing = lstatSync(path);
    if (!existing.isFile() || existing.isSymbolicLink()) return { ok: false, error: "KEY_UNSAFE" };
    if (process.platform !== "win32" && (existing.mode & 0o077) !== 0) {
      return { ok: false, error: "KEY_PERMISSIONS_TOO_OPEN" };
    }
    const key = readFileSync(path);
    return key.length === KEY_BYTES ? { ok: true, key } : { ok: false, error: "KEY_INVALID" };
  } catch {
    // 不存在时进入创建流程；其他错误在下一次 lstat 中按不安全处理。
  }
  try {
    const directory = path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")));
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    if (!assertPrivateDirectory(directory)) return { ok: false, error: "KEY_DIRECTORY_UNSAFE" };
    const key = randomBytes(KEY_BYTES);
    const descriptor = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
    try {
      writeSync(descriptor, key);
      fchmodSync(descriptor, 0o600);
    } finally {
      closeSync(descriptor);
    }
    return { ok: true, key };
  } catch {
    return { ok: false, error: "KEY_CREATE_FAILED" };
  }
}
