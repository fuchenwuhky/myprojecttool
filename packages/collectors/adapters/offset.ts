/**
 * @file offset.ts
 * @description 增量游标持久化：记录偏移、文件大小与开头摘要，用于识别截断和轮转；
 *  游标写入失败返回 false，由调用方记账，下次重读靠内容键去重。
 */
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** 游标状态；旧版本只有 offset 时按大小与摘要未知处理。 */
export interface OffsetState {
  readonly offset: number;
  readonly size: number;
  readonly head: string;
}

/** 读取文件开头摘要与当前大小；读取失败按空摘要处理。 */
function fingerprint(path: string): { size: number; head: string } {
  const size = statSync(path).size;
  const length = Math.min(64, size);
  if (length === 0) return { size, head: createHash("sha256").digest("hex") };
  const buffer = Buffer.alloc(length);
  const fd = openSync(path, "r");
  try {
    readSync(fd, buffer, 0, length, 0);
  } finally {
    closeSync(fd);
  }
  return { size, head: createHash("sha256").update(buffer).digest("hex") };
}

/** 读取游标；缺失或损坏按从头读取处理。 */
export function readOffsetState(path: string): OffsetState {
  if (!existsSync(path)) return { offset: 0, size: 0, head: "" };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { offset?: unknown; size?: unknown; head?: unknown };
    const offset = typeof parsed.offset === "number" && parsed.offset >= 0 ? parsed.offset : 0;
    return { offset, size: typeof parsed.size === "number" ? parsed.size : 0,
      head: typeof parsed.head === "string" ? parsed.head : "" };
  } catch {
    return { offset: 0, size: 0, head: "" };
  }
}

/** 解析实际起读位置：截断或开头变化时从头读，不把旧游标套到新文件上。 */
export function resolveOffset(path: string, state: OffsetState): { offset: number; rotated: boolean } {
  if (state.offset === 0) return { offset: 0, rotated: false };
  const current = fingerprint(path);
  const truncated = current.size < state.size;
  const replaced = state.head.length > 0 && state.head !== current.head;
  return truncated || replaced ? { offset: 0, rotated: true } : { offset: state.offset, rotated: false };
}

/** 在结果落稳后写入游标；失败返回 false，不抛异常。 */
export function writeOffsetState(path: string, offset: number, file: string): boolean {
  try {
    mkdirSync(dirname(path), { recursive: true });
    const current = fingerprint(file);
    writeFileSync(path, `${JSON.stringify({ offset, size: current.size, head: current.head,
      updatedAt: new Date().toISOString() })}\n`, "utf8");
    return true;
  } catch {
    return false;
  }
}
