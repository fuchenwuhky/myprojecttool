/**
 * @file scan.ts
 * @description 批量扫描反重力 brain 目录：每个会话下 .system_generated/logs/transcript.jsonl
 *  增量入库，偏移按路径哈希持久化；凭证目录整段跳过，只读日志，单文件失败只记账。
 */
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";
import type { ServiceDatabase } from "../../service/storage/database.js";
import { safeLabel } from "../adapters/summary.js";
import { addCounts, emptyCounts, itemRefOf, problemOutcome,
  type ItemOutcome, type ScanCounts } from "../adapters/store.js";
import { walkCollectable } from "../adapters/walk.js";
import { ingestAntigravityTranscript } from "./ingest.js";

/** 转写文件名：只有这一种文件会被采集。 */
const TRANSCRIPT = "transcript.jsonl";

/** 批量结果。 */
export interface AntigravityScanResult extends ScanCounts {
  readonly files: number;
  readonly stored: number;
  readonly items: readonly ItemOutcome[];
  readonly skipped: readonly string[];
  readonly failedFiles: readonly string[];
}

/** 递归列出会话转写；凭证目录不进入。 */
export function listAntigravityTranscripts(root: string): readonly string[] {
  return walkCollectable(root, /** 只收 transcript.jsonl。 */ (name) => name === TRANSCRIPT).files;
}

/** 偏移文件名由路径哈希决定。 */
function offsetName(path: string): string {
  return `${createHash("sha256").update(path).digest("hex").slice(0, 16)}.json`;
}

/** 会话标识取所在会话目录名（brain 下是稳定 uuid）。 */
export function sessionOf(path: string): string {
  const logs = dirname(path);
  const generated = dirname(logs);
  return basename(dirname(generated));
}

/** 取文件短名，用于账本标签。 */
function nameOf(path: string): string {
  return safeLabel(basename(path));
}

/** 把遍历里被跳过与读不到的目录记成结果项。 */
function walkProblems(walk: ReturnType<typeof walkCollectable>, counts: ScanCounts,
  items: ItemOutcome[], failedFiles: string[]): void {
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
}

/** 扫描根目录并逐会话入库。 */
export function scanAntigravityRoot(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly rootDir: string; readonly offsetDir: string;
}): AntigravityScanResult {
  const walk = walkCollectable(options.rootDir, /** 只收 transcript.jsonl。 */ (name) => name === TRANSCRIPT);
  const counts = emptyCounts();
  const items: ItemOutcome[] = [];
  const failedFiles: string[] = [];
  walkProblems(walk, counts, items, failedFiles);
  for (const path of walk.files) {
    const sessionRef = sessionOf(path);
    try {
      const result = ingestAntigravityTranscript(database, { sourceId: options.sourceId, sessionRef,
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
