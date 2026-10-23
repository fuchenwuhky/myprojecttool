/**
 * @file list.ts
 * @description 仓库内文档清单：从 docs 下的 plan 目录找计划书、从 delivery 目录找交付产物；
 *  只读项目根，返回相对路径与大小，限量返回。
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** 一条文档记录。 */
export interface DocEntry {
  readonly path: string;
  readonly bytes: number;
  readonly updatedAt: string;
}

/** 清单上限。 */
const MAX_ITEMS = 200;

/** 递归收集文件；不存在返回空数组。 */
function walk(root: string, accept: (path: string) => boolean): readonly string[] {
  const files: string[] = [];
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, entry.name);
      if (entry.isDirectory()) files.push(...walk(path, accept));
      else if (accept(path)) files.push(path);
    }
  } catch {
    return files;
  }
  return files;
}

/** 组装条目并按更新时间倒序。 */
function entries(projectRoot: string, files: readonly string[]): readonly DocEntry[] {
  return [...files]
    .map(/** 转成条目。 */ (path) => {
      const stat = statSync(path);
      return { path: relative(projectRoot, path).replace(/\\/g, '/'), bytes: stat.size, updatedAt: stat.mtime.toISOString() };
    })
    .sort(/** 新的在前。 */ (a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_ITEMS);
}

/** 计划书清单：docs 下 plan 目录里的 Markdown 文件。 */
export function listPlanDocs(projectRoot: string): readonly DocEntry[] {
  const docs = join(projectRoot, "docs");
  return entries(projectRoot, walk(docs, /** 只收 plan 目录下的 md。 */ (path) => {
    const parts = path.split(/[\\/]/);
    return parts.includes("plan") && path.endsWith(".md");
  }));
}

/** 交付产物清单：docs 下 delivery 目录里的文件。 */
export function listDeliveryFiles(projectRoot: string): readonly DocEntry[] {
  const docs = join(projectRoot, "docs");
  return entries(projectRoot, walk(docs, /** 只收 delivery 下的文件。 */ (path) => {
    const parts = path.split(/[\\/]/);
    return parts.includes("delivery");
  }));
}
