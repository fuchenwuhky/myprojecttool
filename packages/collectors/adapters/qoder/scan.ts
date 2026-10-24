/**
 * @file scan.ts
 * @description 批量扫描 Qoder 会话日志目录：逐个 `.jsonl` 增量入库，偏移按文件路径哈希持久化，
 *  凭证目录整段跳过，单个文件失败不影响其他文件；只读日志目录，不写回。
 */
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { safeLabel } from "../summary.js";
import { addCounts, emptyCounts, itemRefOf, problemOutcome, type ItemOutcome, type ScanCounts } from "../store.js";
import { walkCollectable } from "../walk.js";
import { ingestQoderLog, type IngestResult } from "./ingest.js";

/** 批量结果：文件数、各类计数与逐项账。 */
export interface QoderScanResult extends ScanCounts {
  readonly files: number;
  readonly stored: number;
  readonly items: readonly ItemOutcome[];
  readonly skipped: readonly string[];
  readonly failedFiles: readonly string[];
}

/** 递归列出可采集的 jsonl 文件；凭证目录不进入。 */
export function listJsonl(root: string): readonly string[] {
  return walkCollectable(root, /** 只收 jsonl。 */ (name) => name.endsWith(".jsonl")).files;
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

/** 取文件短名，用于账本标签。 */
function nameOf(path: string): string {
  return safeLabel(path.split(/[\\/]/).pop() ?? "qoder-log");
}

/** 扫描目录并逐文件入库；返回汇总与逐项结果。 */
export function scanQoderRoot(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly rootDir: string; readonly offsetDir: string;
}): QoderScanResult {
  const walk = walkCollectable(options.rootDir, /** 只收 jsonl。 */ (name) => name.endsWith(".jsonl"));
  const counts = emptyCounts();
  const items: ItemOutcome[] = [];
  const failedFiles: string[] = [];
  for (const path of [...walk.skipped]) {
    const item = problemOutcome(itemRefOf("credential", null, path), nameOf(path), "rejected", "CREDENTIAL_PATH_SKIPPED");
    items.push(item);
    counts.discovered += 1;
    counts.rejected += 1;
  }
  for (const path of walk.unreadable) {
    const item = problemOutcome(itemRefOf("unreadable", null, path), nameOf(path), "failed", "DIRECTORY_UNREADABLE");
    items.push(item);
    counts.discovered += 1;
    counts.failed += 1;
    failedFiles.push(path);
  }
  for (const path of walk.files) {
    try {
      const result: IngestResult = ingestQoderLog(database, {
        sourceId: options.sourceId, sessionRef: sessionOf(path), logPath: path,
        offsetPath: join(options.offsetDir, offsetName(path))
      });
      addCounts(counts, result);
      items.push(...result.items);
      if (!result.offsetPersisted) {
        const item = problemOutcome(itemRefOf(sessionOf(path), null, `offset:${path}`), nameOf(path),
          "failed", "OFFSET_NOT_PERSISTED");
        items.push(item);
        counts.discovered += 1;
        counts.failed += 1;
      }
    } catch {
      const item = problemOutcome(itemRefOf(sessionOf(path), null, `file:${path}`), nameOf(path),
        "failed", "FILE_SCAN_FAILED");
      items.push(item);
      counts.discovered += 1;
      counts.failed += 1;
      failedFiles.push(path);
    }
  }
  return { ...counts, files: walk.files.length, stored: counts.succeeded, items,
    skipped: walk.skipped, failedFiles };
}
