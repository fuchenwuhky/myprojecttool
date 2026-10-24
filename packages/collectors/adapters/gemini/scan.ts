/**
 * @file scan.ts
 * @description 批量扫描 Gemini/Antigravity brain 目录：每个子目录视为一个会话并入库，
 *  凭证目录整段跳过；只读、按消息身份去重，单目录失败只记账。
 */
import { safeLabel } from "../summary.js";
import { addCounts, emptyCounts, itemRefOf, problemOutcome, type ItemOutcome, type ScanCounts } from "../store.js";
import { childDirectories } from "../walk.js";
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { ingestGeminiMessages } from "./ingest.js";

/** 批量结果：会话数、文件数、各类计数与逐项账。 */
export interface GeminiScanResult extends ScanCounts {
  readonly sessions: number;
  readonly files: number;
  readonly stored: number;
  readonly items: readonly ItemOutcome[];
  readonly skipped: readonly string[];
  readonly failedFiles: readonly string[];
}

/** 列出 brain 下的会话目录；凭证目录跳过。 */
export function listBrainSessions(root: string): readonly string[] {
  return childDirectories(root).dirs;
}

/** 取目录短名，用于账本标签。 */
function nameOf(path: string): string {
  return safeLabel(path.split(/[\\/]/).pop() ?? "gemini-session");
}

/** 逐会话入库；会话标识取目录名。 */
export function scanGeminiRoot(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly rootDir: string;
}): GeminiScanResult {
  const listing = childDirectories(options.rootDir);
  const counts = emptyCounts();
  const items: ItemOutcome[] = [];
  const skipped: string[] = [...listing.skipped];
  const failedFiles: string[] = [];
  let files = 0;
  for (const path of listing.skipped) {
    const item = problemOutcome(itemRefOf("credential", null, path), nameOf(path), "rejected", "CREDENTIAL_PATH_SKIPPED");
    items.push(item);
    counts.discovered += 1;
    counts.rejected += 1;
  }
  for (const dir of listing.dirs) {
    try {
      const result = ingestGeminiMessages(database, { sourceId: options.sourceId,
        sessionRef: nameOf(dir), rootDir: dir });
      addCounts(counts, result);
      items.push(...result.items);
      skipped.push(...result.skipped);
      files += result.files;
    } catch {
      const item = problemOutcome(itemRefOf("session", null, `dir:${dir}`), nameOf(dir),
        "failed", "SESSION_SCAN_FAILED");
      items.push(item);
      counts.discovered += 1;
      counts.failed += 1;
      failedFiles.push(dir);
    }
  }
  return { ...counts, sessions: listing.dirs.length, files, stored: counts.succeeded, items, skipped, failedFiles };
}
