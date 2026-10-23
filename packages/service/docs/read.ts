/**
 * @file read.ts
 * @description 读取仓库内文本文件正文：路径必须落在项目根内，扩展名限 md/json/log/txt，
 *  大小限 300KB；只读，不跟随符号链接出项目根。
 */
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";

/** 允许读取的扩展名。 */
const ALLOWED = /\.(md|json|log|txt)$/i;

/** 单文件上限（300KB）。 */
const MAX_BYTES = 300 * 1024;

/** 读取结果。 */
export interface DocReadResult {
  readonly path: string;
  readonly bytes: number;
  readonly content: string;
}

/** 规范化真实路径；失败返回 null。 */
function realPath(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/** 判断 target 是否在 root 内。 */
function inside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel);
}

/** 读正文；路径越界、类型不符或超限时抛错，由调用方转成失败码。 */
export function readDoc(projectRoot: string, relativePath: string): DocReadResult {
  if (!ALLOWED.test(relativePath)) throw new Error("UNSUPPORTED_TYPE");
  const root = realPath(projectRoot);
  const target = realPath(join(projectRoot, relativePath.replace(/\\/g, "/")));
  if (root === null || target === null || !inside(root, target)) throw new Error("SCOPE_DENIED");
  const stat = statSync(target);
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error("TOO_LARGE");
  return { path: relativePath.replace(/\\/g, "/"), bytes: stat.size, content: readFileSync(target, "utf8") };
}
