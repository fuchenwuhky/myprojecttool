/**
 * @file list.ts
 * @description 仓库内文档索引：把 docs 下的文件按 plan / delivery / acceptance / decisions / other 分类，
 *  返回路径、大小与更新时间；只读，不改文件。
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** 一条文档记录。 */
export interface DocEntry {
  readonly path: string;
  readonly bytes: number;
  readonly updatedAt: string;
  readonly category: string;
}

/** 分类关键词（按路径段匹配，顺序优先）。 */
const CATEGORIES: readonly { key: string; segments: readonly string[] }[] = [
  { key: "plan", segments: ["plan"] },
  { key: "delivery", segments: ["delivery"] },
  { key: "acceptance", segments: ["acceptance"] },
  { key: "decisions", segments: ["decisions"] },
  { key: "handoff", segments: ["handoff"] },
  { key: "route", segments: ["route"] }
];

/** 单类返回上限。 */
const MAX_PER_CATEGORY = 400;

/** 递归收集 docs 下的文件。 */
function walk(root: string): readonly string[] {
  const files: string[] = [];
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      const path = join(root, entry.name);
      if (entry.isDirectory()) files.push(...walk(path));
      else files.push(path);
    }
  } catch {
    return files;
  }
  return files;
}

/** 判断分类：命中关键词归入对应类，否则 other。 */
function categoryOf(path: string): string {
  const parts = path.split(/[\\/]/);
  for (const item of CATEGORIES) {
    if (item.segments.some(/** 路径段命中。 */ (segment) => parts.includes(segment))) return item.key;
  }
  return "other";
}

/** 文档索引：分类清单 + 每类数量。 */
export function indexDocs(projectRoot: string): { readonly items: readonly DocEntry[]; readonly totals: Record<string, number> } {
  const root = join(projectRoot, "docs");
  const totals: Record<string, number> = {};
  const groups = new Map<string, DocEntry[]>();
  for (const file of walk(root)) {
    if (!/\.(md|json|log|txt)$/i.test(file)) continue;
    const category = categoryOf(file);
    const stat = statSync(file);
    const entry = { path: relative(projectRoot, file).replace(/\\/g, "/"), bytes: stat.size, updatedAt: stat.mtime.toISOString(), category };
    totals[category] = (totals[category] || 0) + 1;
    const list = groups.get(category) || [];
    list.push(entry);
    groups.set(category, list);
  }
  const items: DocEntry[] = [];
  for (const list of groups.values()) {
    items.push(...list.sort(/** 新的在前。 */ (a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_PER_CATEGORY));
  }
  return { items, totals };
}

/** 计划书清单（兼容旧接口）：只取 plan 类。 */
export function listPlanDocs(projectRoot: string): readonly DocEntry[] {
  return indexDocs(projectRoot).items.filter(/** 只留计划书。 */ (item) => item.category === "plan");
}

/** 交付产物清单（兼容旧接口）：只取 delivery 类。 */
export function listDeliveryFiles(projectRoot: string): readonly DocEntry[] {
  return indexDocs(projectRoot).items.filter(/** 只留交付产物。 */ (item) => item.category === "delivery");
}
