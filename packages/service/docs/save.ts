/**
 * @file save.ts
 * @description 保存仓库内文本文档：仅限 docs/ 与 templates/ 下 md/json/txt/log，
 *  保存前把原文件备份为同目录 `.bak`，返回前后哈希供审计；不自动提交 Git。
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative } from "node:path";

/** 允许编辑的扩展名。 */
const ALLOWED = /\.(md|json|txt|log)$/i;

/** 允许写入的目录前缀（相对项目根）。 */
const ALLOWED_DIRS = ["docs/", "templates/"];

/** 内容上限（300KB）。 */
const MAX_BYTES = 300 * 1024;

/** 保存结果。 */
export interface DocSaveResult {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly previousSha256: string | null;
  readonly backupPath: string | null;
}

/** 计算文本哈希。 */
function hash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 判断目标是否在项目根内。 */
function inside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel.length > 0 && !rel.startsWith("..") && !isAbsolute(rel);
}

/** 保存正文；路径越界、类型不符或超限时抛错。 */
export function saveDoc(projectRoot: string, relativePath: string, content: string): DocSaveResult {
  const normalized = relativePath.replace(/\\/g, "/");
  if (!ALLOWED.test(normalized)) throw new Error("UNSUPPORTED_TYPE");
  if (!ALLOWED_DIRS.some(/** 只允许 docs/templates。 */ (dir) => normalized.startsWith(dir))) throw new Error("SCOPE_DENIED");
  if (Buffer.byteLength(content, "utf8") > MAX_BYTES) throw new Error("TOO_LARGE");
  const root = realpathSync(projectRoot);
  const target = join(projectRoot, normalized);
  const parent = dirname(target);
  mkdirSync(parent, { recursive: true });
  const realParent = realpathSync(parent);
  if (!inside(root, realParent) && realParent !== root) throw new Error("SCOPE_DENIED");
  const exists = existsSync(target);
  let previousSha: string | null = null;
  let backupPath: string | null = null;
  if (exists) {
    const previous = readFileSync(target, "utf8");
    previousSha = hash(previous);
    backupPath = `${normalized}.bak`;
    writeFileSync(join(projectRoot, backupPath), previous, "utf8");
  }
  writeFileSync(target, content, "utf8");
  return { path: normalized, bytes: Buffer.byteLength(content, "utf8"), sha256: hash(content), previousSha256: previousSha, backupPath };
}
