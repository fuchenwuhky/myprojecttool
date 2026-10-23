/**
 * @file read.ts
 * @description 大文件安全读取：按块读取 JSONL，避免整文件进内存（单文件可达数百 MB）；
 *  返回完成的整行与文件末尾偏移，最后一行不完整时也算一行交给调用方判定。
 */
import { closeSync, openSync, readSync, statSync } from "node:fs";

/** 分块读取结果：整行文本与新偏移。 */
export interface ChunkResult {
  readonly lines: readonly string[];
  readonly nextOffset: number;
}

/** 默认块大小：4 MB，兼顾内存与系统调用次数。 */
const DEFAULT_CHUNK = 4 * 1024 * 1024;

/** 从偏移处按块读取并切行；文件被截断时按当前大小返回。 */
export function readLines(path: string, offset = 0, chunkSize = DEFAULT_CHUNK): ChunkResult {
  const size = statSync(path).size;
  const start = Math.min(offset, size);
  const lines: string[] = [];
  const buffer = Buffer.alloc(chunkSize);
  let position = start;
  let rest = "";
  const fd = openSync(path, "r");
  try {
    while (position < size) {
      const read = readSync(fd, buffer, 0, buffer.length, position);
      if (read <= 0) break;
      position += read;
      rest += buffer.subarray(0, read).toString("utf8");
      const parts = rest.split("\n");
      rest = parts.pop() ?? "";
      for (const line of parts) lines.push(line);
    }
  } finally {
    closeSync(fd);
  }
  if (rest.length > 0) lines.push(rest);
  return { lines, nextOffset: size };
}
