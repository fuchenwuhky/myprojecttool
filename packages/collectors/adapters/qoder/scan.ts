/**
 * @file scan.ts
 * @description 批量扫描 Qoder 会话日志目录：逐个 `.jsonl` 增量入库，偏移按文件路径哈希持久化，
 *  单个文件失败不影响其他文件；只读日志目录，不写回。
 */
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { ingestQoderLog, type IngestResult } from "./ingest.js";

/** 批量结果：文件数、新增、坏行与失败文件。 */
export interface ScanResult {
  readonly files: number;
  readonly stored: number;
  readonly errors: number;
  readonly failed: readonly string[];
}

/** 递归列出目录下的 jsonl 文件；目录不存在返回空数组。 */
export function listJsonl(root: string): readonly string[] {
  try {
    return readdirSync(root, { withFileTypes: true }).flatMap(/** 展开子目录与文件。 */ (entry) => {
      const path = join(root, entry.name);
      if (entry.isDirectory()) return listJsonl(path);
      return entry.name.endsWith(".jsonl") ? [path] : [];
    });
  } catch {
    return [];
  }
}

/** 用路径哈希生成偏移文件名，避免同名文件冲突。 */
function offsetName(path: string): string {
  return `${createHash("sha256").update(path).digest("hex").slice(0, 16)}.json`;
}

/** 从日志路径的上级目录名推断会话标识。 */
function sessionOf(path: string): string {
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 2] ?? "qoder-session";
}

/** 扫描目录并逐文件入库；返回汇总。 */
export function scanQoderRoot(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly rootDir: string; readonly offsetDir: string;
}): ScanResult {
  const files = listJsonl(options.rootDir);
  let stored = 0;
  let errors = 0;
  const failed: string[] = [];
  for (const path of files) {
    try {
      const result: IngestResult = ingestQoderLog(database, {
        sourceId: options.sourceId, sessionRef: sessionOf(path), logPath: path,
        offsetPath: join(options.offsetDir, offsetName(path))
      });
      stored += result.stored;
      errors += result.errors;
    } catch {
      failed.push(path);
    }
  }
  return { files: files.length, stored, errors, failed };
}
