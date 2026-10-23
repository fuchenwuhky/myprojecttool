/**
 * @file scan.ts
 * @description 批量扫描 Gemini/Antigravity brain 目录：每个子目录视为一个会话并增量入库，
 *  只读、按消息时间去重；单目录失败只记录。
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { ServiceDatabase } from "../../../service/storage/database.js";
import { ingestGeminiMessages } from "./ingest.js";

/** 批量结果。 */
export interface GeminiScanResult {
  readonly sessions: number;
  readonly stored: number;
  readonly duplicates: number;
  readonly failed: readonly string[];
}

/** 列出 brain 下的会话目录；目录不存在返回空数组。 */
export function listBrainSessions(root: string): readonly string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter(/** 只看目录。 */ (entry) => entry.isDirectory())
      .map(/** 取绝对路径。 */ (entry) => join(root, entry.name));
  } catch {
    return [];
  }
}

/** 逐会话入库；会话标识取目录名。 */
export function scanGeminiRoot(database: ServiceDatabase, options: {
  readonly sourceId: string; readonly rootDir: string;
}): GeminiScanResult {
  const sessions = listBrainSessions(options.rootDir);
  let stored = 0;
  let duplicates = 0;
  const failed: string[] = [];
  for (const dir of sessions) {
    try {
      const name = dir.split(/[\\/]/).pop() ?? "gemini-session";
      const result = ingestGeminiMessages(database, { sourceId: options.sourceId, sessionRef: name, rootDir: dir });
      stored += result.stored;
      duplicates += result.duplicates;
    } catch {
      failed.push(dir);
    }
  }
  return { sessions: sessions.length, stored, duplicates, failed };
}
