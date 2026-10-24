/**
 * @file read.ts
 * @description 大文件安全读取：按块读取 JSONL，跨块保留未完成的字节，完整还原中文与半行；
 *  超过单行上限的原始行记为超限标记而不整文件失败；游标只推进到已消费整行的末尾。
 */
import { closeSync, openSync, readSync, statSync } from "node:fs";

/** 分块读取结果：整行文本、新偏移、逐行结束偏移、超限行数与未换行尾部起点。 */
export interface ChunkResult {
  readonly lines: readonly string[];
  readonly nextOffset: number;
  readonly lineEnds: readonly number[];
  readonly oversize: number;
  /** 文件末尾没有换行符时，该行在文件中的起点；整行结束时为 null。 */
  readonly tailStart: number | null;
}

/** 默认块大小：4 MB；单行上限 128 MB（高于受测的 32 MB 边界），超过才记为超限。 */
const DEFAULT_CHUNK = 4 * 1024 * 1024;
export const MAX_LINE_BYTES = 128 * 1024 * 1024;
export const OVERSIZE_MARKER = "__C02_OVERSIZE_LINE__";

/** 分块读取的可变状态：行、结束偏移、未完成字节、跳过标记与超限计数。 */
interface ReadState {
  readonly lines: string[];
  readonly lineEnds: number[];
  carry: Buffer;
  carryStart: number;
  skipping: boolean;
  oversize: number;
}

/** 把上一块留下的半行与当前块拼成待切分数据。 */
function mergeCarry(state: ReadState, chunk: Buffer, base: number): { data: Buffer; dataStart: number } {
  if (state.carry.length === 0) return { data: chunk, dataStart: base };
  return { data: Buffer.concat([state.carry, chunk]), dataStart: state.carryStart };
}

/** 切出一个完整行：超限只记标记，正常行转成文本。 */
function pushLine(state: ReadState, line: Buffer, end: number, maxLineBytes: number): void {
  const oversize = line.length > maxLineBytes;
  state.lines.push(oversize ? OVERSIZE_MARKER : line.toString("utf8"));
  if (oversize) state.oversize += 1;
  state.lineEnds.push(end);
}

/** 从整块里切出所有完整行；剩余未完成字节留在状态里，超限时转入跳过。 */
function takeLines(state: ReadState, data: Buffer, dataStart: number, maxLineBytes: number): void {
  let from = 0;
  let newline = data.indexOf(0x0a);
  while (newline >= 0) {
    pushLine(state, data.subarray(from, newline), dataStart + newline + 1, maxLineBytes);
    from = newline + 1;
    newline = data.indexOf(0x0a, from);
  }
  state.carry = Buffer.from(data.subarray(from));
  state.carryStart = dataStart + from;
  if (state.carry.length > maxLineBytes) {
    state.skipping = true;
    state.carry = Buffer.alloc(0);
  }
}

/** 跳过一个跨块的超限行：找到换行后记一条标记，游标落到换行之后。 */
function skipOversize(state: ReadState, chunk: Buffer, base: number): void {
  const newline = chunk.indexOf(0x0a);
  if (newline < 0) return;
  state.oversize += 1;
  state.lines.push(OVERSIZE_MARKER);
  state.lineEnds.push(base + newline + 1);
  state.carry = chunk.subarray(newline + 1);
  state.carryStart = base + newline + 1;
  state.skipping = false;
}

/** 读取范围：起点、文件大小与单行上限。 */
interface ReadBounds {
  readonly start: number;
  readonly size: number;
  readonly maxLineBytes: number;
}

/** 从起点按块读到文件末尾，返回切行结果。 */
function readChunks(fd: number, buffer: Buffer, bounds: ReadBounds): ReadState {
  const { start, size, maxLineBytes } = bounds;
  const state: ReadState = { lines: [], lineEnds: [], carry: Buffer.alloc(0), carryStart: start,
    skipping: false, oversize: 0 };
  let position = start;
  while (position < size) {
    const read = readSync(fd, buffer, 0, buffer.length, position);
    if (read <= 0) break;
    const chunk = buffer.subarray(0, read);
    const base = position;
    position += read;
    if (state.skipping) {
      skipOversize(state, chunk, base);
      if (!state.skipping && state.carry.length > 0) takeLines(state, state.carry, state.carryStart, maxLineBytes);
      continue;
    }
    const merged = mergeCarry(state, chunk, base);
    takeLines(state, merged.data, merged.dataStart, maxLineBytes);
  }
  return state;
}

/** 收尾：跳过的超限行补一条标记，没有换行的半行记录起点供调用方退回游标。 */
function finishTail(state: ReadState, size: number, maxLineBytes: number): number | null {
  if (state.skipping) {
    state.oversize += 1;
    state.lines.push(OVERSIZE_MARKER);
    state.lineEnds.push(size);
    return null;
  }
  if (state.carry.length === 0) return null;
  pushLine(state, state.carry, size, maxLineBytes);
  return state.carryStart;
}

/** 最后一个整行结束偏移；没有整行时为空。 */
function lastEnd(lineEnds: readonly number[]): number | undefined {
  return lineEnds.length > 0 ? lineEnds[lineEnds.length - 1] : undefined;
}

/** 从偏移处按块读取并切行；文件被截断时从头读，未完成的行留在块间。 */
export function readLines(path: string, offset = 0, chunkSize = DEFAULT_CHUNK,
  maxLineBytes = MAX_LINE_BYTES): ChunkResult {
  const size = statSync(path).size;
  const start = offset > size ? 0 : offset;
  const buffer = Buffer.alloc(Math.max(1, chunkSize));
  const fd = openSync(path, "r");
  try {
    const state = readChunks(fd, buffer, { start, size, maxLineBytes });
    const tailStart = finishTail(state, size, maxLineBytes);
    return { lines: state.lines, nextOffset: lastEnd(state.lineEnds) ?? start, lineEnds: state.lineEnds,
      oversize: state.oversize, tailStart };
  } finally {
    closeSync(fd);
  }
}
