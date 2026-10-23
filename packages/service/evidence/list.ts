/**
 * @file list.ts
 * @description 证据清单：递归列出项目根 `evidence/` 下文件，给出相对路径、大小、SHA-256 与修改时间；
 *  只读、限量，避免超大目录拖垮界面。
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** 单条证据。 */
export interface EvidenceItem {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly updatedAt: string;
}

/** 清单结果；超过上限时 truncated=true。 */
export interface EvidenceList {
  readonly items: readonly EvidenceItem[];
  readonly truncated: boolean;
}

/** 单文件上限：超过 32MB 只记大小不计算哈希，避免阻塞。 */
const MAX_HASH_BYTES = 32 * 1024 * 1024;

/** 清单上限：最多 200 条。 */
const MAX_ITEMS = 200;

/** 递归列出目录下文件；不存在返回空数组。 */
function filesUnder(root: string): readonly string[] {
  const files: string[] = [];
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, entry.name);
      if (entry.isDirectory()) files.push(...filesUnder(path));
      else files.push(path);
    }
  } catch {
    return files;
  }
  return files;
}

/** 计算文件 SHA-256；超过上限返回空串表示未计算。 */
function sha256Of(path: string, bytes: number): string {
  if (bytes > MAX_HASH_BYTES) return "";
  try {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
  } catch {
    return "";
  }
}

/** 读取证据清单；按路径排序，超过 200 条截断。 */
export function listEvidence(projectRoot: string): EvidenceList {
  const root = join(projectRoot, "evidence");
  const files = [...filesUnder(root)].sort(/** 按相对路径排序。 */ (a, b) => a.localeCompare(b));
  const items = files.slice(0, MAX_ITEMS).map(/** 组装一条证据。 */ (path) => {
    const stat = statSync(path);
    return { path: relative(projectRoot, path).replace(/\\/g, "/"), bytes: stat.size,
      sha256: sha256Of(path, stat.size), updatedAt: stat.mtime.toISOString() };
  });
  return { items, truncated: files.length > MAX_ITEMS };
}
