/**
 * @file read.ts
 * @description 读取仓库内文本文件正文：路径必须落在项目根内，扩展名限 md/json/log/txt，
 *  大小限 300KB；只读，不跟随符号链接出项目根；返回内容与当前 sha256 供编辑基线使用。
 */
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative } from "node:path";
import { fail } from "../../contracts/common/result.js";

/** 允许读取的扩展名。 */
const ALLOWED = /\.(md|json|txt|log)$/i;

/** 单文件上限（300KB）；超过只读预览上限时明确拒绝，不截断显示。 */
const MAX_BYTES = 300 * 1024;

/** 读取结果；sha256 是当前磁盘内容哈希，保存时作为基线，不证明作者或质量。 */
export interface DocReadResult {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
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

/** 读正文；路径越界、类型不符或超限时以稳定编号拒绝，由调用方原样返回。 */
export function readDoc(projectRoot: string, relativePath: string): DocReadResult {
  if (!ALLOWED.test(relativePath)) fail("UNSUPPORTED_TYPE");
  const root = realPath(projectRoot);
  const target = realPath(join(projectRoot, relativePath.replace(/\\/g, "/")));
  if (root === null || target === null || !inside(root, target)) fail("SCOPE_DENIED");
  const stat = statSync(target);
  if (!stat.isFile() || stat.size > MAX_BYTES) fail("TOO_LARGE");
  const content = readFileSync(target, "utf8");
  return { path: relativePath.replace(/\\/g, "/"), bytes: stat.size,
    sha256: createHash("sha256").update(content, "utf8").digest("hex"), content };
}
