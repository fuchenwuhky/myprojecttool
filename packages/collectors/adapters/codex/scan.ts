/**
 * @file scan.ts
 * @description 批量扫描 Codex 会话目录：逐个 `rollout-*.jsonl` 增量入库，偏移按路径哈希持久化；
 *  只读日志目录，单文件失败只记录，不影响其他文件。
 */
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { ingestCodexLog } from "./ingest.js";

/** 批量结果。 */
export interface CodexScanResult {
  readonly files: number;
  readonly stored: number;
  readonly errors: number;
  readonly failed: readonly string[];
}

/** 递归列出 rollout 日志；目录不存在返回空数组。 */
export function listRollouts(root: string): readonly string[] {
  try {
    return readdirSync(root, { withFileTypes: true }).flatMap(/** 展开子目录。 */ (entry) => {
      const path = join(root, entry.name);
      if (entry.isDirectory()) return listRollouts(path);
      return entry.name.startsWith("rollout-") && entry.name.endsWith(".jsonl") ? [path] : [];
    });
  } catch {
    return [];
  }
}

/** 偏移文件名由路径哈希决定。 */
function offsetName(path: string): string {
  return `${createHash("sha256").update(path).digest("hex").slice(0, 16)}.json`;
}

/** 会话标识取 rollout 文件名（去掉扩展名）。 */
function sessionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? "codex-session";
  return name.replace(/\.jsonl$/, "");
}

/** 扫描目录并逐文件入库。 */
export function scanCodexRoot(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly rootDir: string; readonly offsetDir: string;
}): CodexScanResult {
  const files = listRollouts(options.rootDir);
  let stored = 0;
  let errors = 0;
  const failed: string[] = [];
  for (const path of files) {
    try {
      const result = ingestCodexLog(database, { sourceId: options.sourceId, sessionRef: sessionOf(path),
        logPath: path, offsetPath: join(options.offsetDir, offsetName(path)) });
      stored += result.stored;
      errors += result.errors;
    } catch {
      failed.push(path);
    }
  }
  return { files: files.length, stored, errors, failed };
}
