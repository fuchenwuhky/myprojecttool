/**
 * @file walk.ts
 * @description 采集目录遍历：递归列出匹配文件，凭证目录与凭证文件整段跳过并单列；
 *  只按名称判断，不读取被跳过项的内容，也不修改任何源文件。
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { isCredentialName } from "./paths.js";

/** 一次遍历结果：可采集文件、被跳过的凭证项与读取失败的目录。 */
export interface WalkResult {
  readonly files: readonly string[];
  readonly skipped: readonly string[];
  readonly unreadable: readonly string[];
}

/** 单个目录的遍历累积器。 */
interface WalkAccumulator {
  readonly files: string[];
  readonly skipped: string[];
  readonly unreadable: string[];
}

/** 递归遍历；`match` 只判断文件名，不看内容。 */
function walkInto(root: string, match: (name: string) => boolean, depth: number, acc: WalkAccumulator): void {
  if (depth > 12) return;
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    acc.unreadable.push(root);
    return;
  }
  for (const entry of entries) {
    const path = join(root, entry.name);
    if (isCredentialName(entry.name)) {
      acc.skipped.push(path);
      continue;
    }
    if (entry.isDirectory()) walkInto(path, match, depth + 1, acc);
    else if (match(entry.name)) acc.files.push(path);
  }
}

/** 遍历采集根目录；目录不存在按读取失败记录。 */
export function walkCollectable(root: string, match: (name: string) => boolean): WalkResult {
  const acc: WalkAccumulator = { files: [], skipped: [], unreadable: [] };
  walkInto(root, match, 0, acc);
  return acc;
}

/** 列出一级子目录，凭证目录跳过；根目录读取失败返回空数组。 */
export function childDirectories(root: string): { readonly dirs: readonly string[]; readonly skipped: readonly string[] } {
  const dirs: string[] = [];
  const skipped: string[] = [];
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (isCredentialName(entry.name)) skipped.push(join(root, entry.name));
      else dirs.push(join(root, entry.name));
    }
  } catch {
    return { dirs: [], skipped };
  }
  return { dirs, skipped };
}
