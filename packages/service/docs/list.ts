/**
 * @file list.ts
 * @description 仓库内文档索引与检索：按目录关键词分类，支持整份分页列表和文件名/正文全文检索；
 *  只读项目根 `docs/`，跳过链接、不跟随出根；分类计数覆盖全部文件，不设每类截断。
 */
import { closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { decodeBoundCursor, pageByKey, type CursorPage } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import type { DocVersionLink } from "../../contracts/project/docs.js";

/** 一条文档记录；version 由调用方按项目保存记录补齐，索引本身不读库。 */
export interface DocEntry {
  readonly path: string;
  readonly bytes: number;
  readonly updatedAt: string;
  readonly category: string;
  readonly title: string;
  readonly version: DocVersionLink | null;
}

/** 置顶分类：路径段命中即归入，顺序优先。 */
const CATEGORIES: readonly { key: string; segments: readonly string[] }[] = [
  { key: "plan", segments: ["plan"] },
  { key: "delivery", segments: ["delivery"] },
  { key: "acceptance", segments: ["acceptance"] },
  { key: "decisions", segments: ["decisions"] },
  { key: "handoff", segments: ["handoff"] },
  { key: "route", segments: ["route"] },
  { key: "collaboration", segments: ["collaboration"] },
  { key: "templates", segments: ["templates"] }
];

/** 可索引的文本类型；其他类型不进入文档馆，读取时单独按不支持处理。 */
const LISTABLE = /\.(md|json|log|txt)$/i;

/** 标题读取上限 4KiB；避免为列表读取整份大文件。 */
const TITLE_BYTES = 4096;

/** 单条检索片段最多 160 字，命中位置前后各取一段。 */
const SNIPPET_MAX = 160;

/** 列表查询条件；category 为空表示全部，query 只匹配路径与标题。 */
export interface DocListQuery {
  readonly category: string | null;
  readonly query: string | null;
  readonly limit: number;
  readonly cursor: string | null;
}

/** 检索查询条件；query 同时匹配路径、标题与正文。 */
export interface DocSearchQuery {
  readonly category: string | null;
  readonly query: string;
  readonly limit: number;
  readonly cursor: string | null;
}

/** 一条全文检索命中；match 说明命中位置，snippet 只含文件内片段。 */
export interface DocSearchHit {
  readonly path: string;
  readonly category: string;
  readonly title: string;
  readonly bytes: number;
  readonly updatedAt: string;
  readonly match: "path" | "content";
  readonly snippet: string;
}

/** 递归收集 docs 下的普通文件；目录链接与文件链接一律跳过，避免越出项目根。 */
function walk(root: string): readonly string[] {
  const files: string[] = [];
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const path = join(root, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

/** 判断分类：路径段命中关键词归入对应类，否则 other。 */
export function categoryOf(path: string): string {
  const parts = path.split("/");
  for (const item of CATEGORIES) {
    if (item.segments.some(/** 路径段命中。 */ (segment) => parts.includes(segment))) return item.key;
  }
  return "other";
}

/** 读取文件开头一小段并提取标题：首个 Markdown 标题，否则首个非空行。 */
function titleOf(file: string): string {
  let descriptor: number | null = null;
  try {
    descriptor = openSync(file, "r");
    const buffer = Buffer.alloc(TITLE_BYTES);
    const read = readSync(descriptor, buffer, 0, TITLE_BYTES, 0);
    const text = buffer.subarray(0, read).toString("utf8");
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      return trimmed.replace(/^#+\s*/, "").slice(0, 120);
    }
  } catch {
    return "";
  } finally {
    if (descriptor !== null) closeSync(descriptor);
  }
  return "";
}

/** 文档索引：全部条目按路径升序 + 每类数量；不按类截断，分页由调用方负责。 */
export function indexDocs(projectRoot: string): { readonly items: readonly DocEntry[]; readonly totals: Record<string, number> } {
  const totals: Record<string, number> = {};
  const items: DocEntry[] = [];
  for (const file of walk(join(projectRoot, "docs"))) {
    if (!LISTABLE.test(file)) continue;
    let stat;
    try {
      stat = statSync(file);
    } catch {
      continue;
    }
    const path = relative(projectRoot, file).replace(/\\/g, "/");
    const category = categoryOf(path);
    totals[category] = (totals[category] ?? 0) + 1;
    items.push({ path, bytes: stat.size, updatedAt: stat.mtime.toISOString(), category, title: titleOf(file), version: null });
  }
  items.sort(/** 路径升序是游标依赖的稳定排序。 */ (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { items, totals };
}

/** 计划书清单（兼容旧接口）：全部分类为 plan 的条目。 */
export function listPlanDocs(projectRoot: string): readonly DocEntry[] {
  return indexDocs(projectRoot).items.filter(/** 只留计划书。 */ (item) => item.category === "plan");
}

/** 交付产物清单（兼容旧接口）：全部分类为 delivery 的条目。 */
export function listDeliveryFiles(projectRoot: string): readonly DocEntry[] {
  return indexDocs(projectRoot).items.filter(/** 只留交付产物。 */ (item) => item.category === "delivery");
}

/** 文档馆分类树：每个分类的数量，按分类名排序。 */
export function docsTree(projectRoot: string): readonly { category: string; count: number }[] {
  const totals = indexDocs(projectRoot).totals;
  return Object.keys(totals).sort().map(/** 转成树节点。 */ (category) => ({ category, count: totals[category] ?? 0 }));
}

/** 解出游标；格式错误或作用域不符按非法输入拒绝，不从头重来。 */
function afterKey(cursor: string | null, scope: string): string | null {
  const key = decodeBoundCursor(cursor, scope);
  if (key === undefined) fail("INVALID_INPUT");
  return key;
}

/** 列表过滤：分类精确匹配，关键词只匹配路径与标题（正文检索走 docs.search）。 */
function matchesList(item: DocEntry, category: string | null, keyword: string): boolean {
  if (category !== null && item.category !== category) return false;
  if (keyword.length === 0) return true;
  return item.path.toLowerCase().includes(keyword) || item.title.toLowerCase().includes(keyword);
}

/** 文档馆列表：分类与关键词过滤后按路径分页，游标绑定同一筛选条件。 */
export function docsList(projectRoot: string, query: DocListQuery): CursorPage<DocEntry> {
  const scope = `docs.list|${query.category ?? "*"}|${query.query ?? ""}`;
  const keyword = (query.query ?? "").toLowerCase();
  const items = indexDocs(projectRoot).items.filter(/** 应用分类与关键词。 */ (item) => matchesList(item, query.category, keyword));
  return pageByKey(items, /** 游标键为相对路径。 */ (item) => item.path,
    { limit: query.limit, after: afterKey(query.cursor, scope), scope });
}

/** 在正文中取命中附近片段；空白折叠成单空格，避免把整段原文带出。 */
function snippetOf(text: string, index: number): string {
  const start = Math.max(0, index - 60);
  return text.slice(start, index + SNIPPET_MAX - 60).replace(/\s+/g, " ").trim();
}

/** 检索单个文件；路径/标题命中不必读正文，正文命中取第一处片段。 */
function searchFile(projectRoot: string, item: DocEntry, keyword: string): DocSearchHit | null {
  if (item.path.toLowerCase().includes(keyword) || item.title.toLowerCase().includes(keyword)) {
    const fallback = item.title.length > 0 ? item.title : item.path;
    return { ...item, match: "path", snippet: fallback.slice(0, SNIPPET_MAX) };
  }
  let text: string;
  try {
    text = readFileSync(join(projectRoot, item.path), "utf8");
  } catch {
    return null;
  }
  const index = text.toLowerCase().indexOf(keyword);
  if (index < 0) return null;
  return { ...item, match: "content", snippet: snippetOf(text, index) };
}

/** 文档全文检索：文件名、标题与正文都参与，命中按路径分页，游标绑定查询条件。 */
export function docsSearch(projectRoot: string, query: DocSearchQuery): CursorPage<DocSearchHit> {
  const scope = `docs.search|${query.category ?? "*"}|${query.query}`;
  const keyword = query.query.toLowerCase();
  const catalog = indexDocs(projectRoot).items.filter(/** 先按分类缩小范围。 */ (item) => query.category === null || item.category === query.category);
  const hits: DocSearchHit[] = [];
  for (const item of catalog) {
    const hit = searchFile(projectRoot, item, keyword);
    if (hit !== null) hits.push(hit);
  }
  return pageByKey(hits, /** 游标键为相对路径。 */ (hit) => hit.path,
    { limit: query.limit, after: afterKey(query.cursor, scope), scope });
}
