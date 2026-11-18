/**
 * @file scan.ts
 * @description 批量扫描 Cursor 转写目录：逐个会话目录下的 jsonl 增量入库，
 *  偏移按路径哈希持久化；凭证目录整段跳过，只读日志，单文件失败只记账。
 */
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";
import type { ServiceDatabase } from "../../service/storage/database.js";
import { safeLabel } from "../adapters/summary.js";
import { addCounts, emptyCounts, itemRefOf, problemOutcome,
  type ItemOutcome, type ScanCounts } from "../adapters/store.js";
import { walkCollectable } from "../adapters/walk.js";
import { ingestCursorTranscript } from "./ingest.js";

/** 批量结果。 */
export interface CursorScanResult extends ScanCounts {
  readonly files: number;
  readonly stored: number;
  readonly items: readonly ItemOutcome[];
  readonly skipped: readonly string[];
  readonly failedFiles: readonly string[];
}

/** 递归列出转写文件；凭证目录不进入。 */
export function listCursorTranscripts(root: string): readonly string[] {
  return walkCollectable(root, /** 只收 jsonl 转写。 */ (name) => name.endsWith(".jsonl")).files;
}

/** 偏移文件名由路径哈希决定。 */
function offsetName(path: string): string {
  return `${createHash("sha256").update(path).digest("hex").slice(0, 16)}.json`;
}

/** 会话标识取会话目录名；文件直接放在目录下时退回文件名。 */
export function sessionOf(path: string): string {
  const parent = basename(dirname(path));
  if (parent.length === 0 || parent === "agent-transcripts") return basename(path).replace(/\.jsonl$/, "");
  return parent;
}

/** 取文件短名，用于账本标签。 */
function nameOf(path: string): string {
  return safeLabel(basename(path));
}

/** 扫描目录并逐文件入库。 */
export function scanCursorRoot(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly rootDir: string; readonly offsetDir: string;
}): CursorScanResult {
  const walk = walkCollectable(options.rootDir, /** 只收 jsonl 转写。 */ (name) => name.endsWith(".jsonl"));
  const counts = emptyCounts();
  const items: ItemOutcome[] = [];
  const failedFiles: string[] = [];
  for (const path of walk.skipped) {
    const item = problemOutcome(itemRefOf("credential", null, path), nameOf(path), "rejected", "CREDENTIAL_PATH_SKIPPED");
    items.push(item);
    counts.discovered += 1;
    counts.rejected += 1;
  }
  for (const path of walk.unreadable) {
    const item = problemOutcome(itemRefOf("unreadable", null, path), safeLabel(path), "failed", "DIRECTORY_UNREADABLE");
    items.push(item);
    counts.discovered += 1;
    counts.failed += 1;
    failedFiles.push(path);
  }
  for (const path of walk.files) {
    const sessionRef = sessionOf(path);
    try {
      const result = ingestCursorTranscript(database, { sourceId: options.sourceId, sessionRef,
        logPath: path, offsetPath: join(options.offsetDir, offsetName(path)), rootDir: options.rootDir });
      addCounts(counts, result);
      items.push(...result.items);
      if (!result.offsetPersisted) {
        const item = problemOutcome(itemRefOf(sessionRef, null, `offset:${path}`), nameOf(path),
          "failed", "OFFSET_NOT_PERSISTED");
        items.push(item);
        counts.discovered += 1;
        counts.failed += 1;
      }
    } catch {
      const item = problemOutcome(itemRefOf(sessionRef, null, `file:${path}`), nameOf(path), "failed", "FILE_SCAN_FAILED");
      items.push(item);
      counts.discovered += 1;
      counts.failed += 1;
      failedFiles.push(path);
    }
  }
  return { ...counts, files: walk.files.length, stored: counts.succeeded, items, skipped: walk.skipped, failedFiles };
}
