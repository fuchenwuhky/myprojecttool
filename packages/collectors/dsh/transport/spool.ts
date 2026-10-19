import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** 一条落盘待发观察：只含已投影的白名单载荷与事件身份，不含身份密钥或原始会话内容。 */
export interface SpoolItem {
  readonly eventIdentity: string;
  readonly payload: string;
}

/** 落盘上限：条数与总字节；先到者生效，超出时丢弃最旧的条目并记缺口。 */
export interface SpoolLimits {
  readonly maxItems: number;
  readonly maxBytes: number;
}

/** 有界落盘队列：启动时同步读一次，运行期只做异步写入，不阻塞会话事件回调。 */
export interface Spool {
  /** 读取现有条目；文件不存在、损坏行跳过，不抛回调用方。 */
  load(): SpoolItem[];
  /** 追加一条并异步落盘；已存在同一事件身份时忽略。 */
  append(item: SpoolItem): void;
  /** 删除一条并异步重写；删除不存在的身份时忽略。 */
  remove(identity: string): void;
  /** 等待当前写入完成；供测试与关停边界使用。 */
  flush(): Promise<void>;
  /** 当前内存中的条数。 */
  readonly items: number;
  /** 因上限被丢弃的累计条数。 */
  readonly dropped: number;
}

export const SPOOL_MAX_ITEMS = 500;
export const SPOOL_MAX_BYTES = 4 * 1024 * 1024;

/** 条目序列化：稳定字段顺序，便于逐行诊断与哈希核对。 */
function serialize(item: SpoolItem): string {
  return `${JSON.stringify({ id: item.eventIdentity, payload: item.payload })}\n`;
}

/** 解析一行；字段缺失或类型不符时返回 null，坏行直接跳过。 */
function parseLine(line: string): SpoolItem | null {
  try {
    const parsed = JSON.parse(line) as { id?: unknown; payload?: unknown };
    if (typeof parsed.id !== "string" || typeof parsed.payload !== "string" || parsed.id.length === 0) return null;
    return { eventIdentity: parsed.id, payload: parsed.payload };
  } catch {
    return null;
  }
}

/** 有界落盘实现：内存中保序，文件以临时文件整体替换，写入串行合并。 */
class SpoolStore implements Spool {
  private readonly file: string;
  private readonly order: SpoolItem[] = [];
  private readonly sizes = new Map<string, number>();
  private totalBytes = 0;
  private droppedCount = 0;
  private dirty = false;
  private chain: Promise<void> = Promise.resolve();

  /** 绑定目录与上限；不在此读写文件，首次 load/append 才触达磁盘。 */
  constructor(private readonly dir: string, private readonly limits: SpoolLimits) {
    this.file = join(dir, "pending.jsonl");
  }

  /** 读取现有条目并按上限裁剪；损坏行跳过。 */
  load(): SpoolItem[] {
    if (!existsSync(this.file)) return [];
    for (const line of readFileSync(this.file, "utf8").split(/\r?\n/)) {
      const item = parseLine(line);
      if (item !== null && !this.sizes.has(item.eventIdentity)) this.push(item);
    }
    this.trim();
    return [...this.order];
  }

  /** 追加一条并调度一次异步写入；超过上限时先裁掉最旧条目。 */
  append(item: SpoolItem): void {
    if (this.sizes.has(item.eventIdentity)) return;
    const size = Buffer.byteLength(serialize(item), "utf8");
    if (size > this.limits.maxBytes) {
      this.droppedCount += 1;
      return;
    }
    this.push(item);
    this.trim();
    this.schedule();
  }

  /** 删除一条并调度一次异步写入。 */
  remove(identity: string): void {
    const size = this.sizes.get(identity);
    if (size === undefined) return;
    this.sizes.delete(identity);
    this.totalBytes -= size;
    const index = this.order.findIndex(/** 按事件身份定位条目。 */ (candidate) => candidate.eventIdentity === identity);
    if (index >= 0) this.order.splice(index, 1);
    this.schedule();
  }

  /** 等待当前写入链完成。 */
  flush(): Promise<void> {
    return this.chain;
  }

  /** 当前内存中的条目数。 */
  get items(): number {
    return this.order.length;
  }

  /** 因上限被丢弃的累计条数。 */
  get dropped(): number {
    return this.droppedCount;
  }

  /** 把条目加入内存并记录字节数。 */
  private push(item: SpoolItem): void {
    const size = Buffer.byteLength(serialize(item), "utf8");
    this.order.push(item);
    this.sizes.set(item.eventIdentity, size);
    this.totalBytes += size;
  }

  /** 从最旧开始丢弃，直到同时满足条数与字节上限。 */
  private trim(): void {
    while (this.order.length > this.limits.maxItems || this.totalBytes > this.limits.maxBytes) {
      const oldest = this.order.shift();
      if (oldest === undefined) return;
      const size = this.sizes.get(oldest.eventIdentity) ?? 0;
      this.sizes.delete(oldest.eventIdentity);
      this.totalBytes -= size;
      this.droppedCount += 1;
    }
  }

  /** 合并同一轮的多次改动：只有脏标记时才写一次。 */
  private schedule(): void {
    this.dirty = true;
    this.chain = this.chain.then(/** 写入本轮最新快照。 */ async () => {
      if (!this.dirty) return;
      this.dirty = false;
      await this.write();
    }).catch(/** 落盘失败不抛出到会话事件路径，保留内存内容等待下一次写入。 */ () => {
      this.dirty = true;
    });
  }

  /** 以临时文件替换正式文件，避免半份内容被下一轮读取。 */
  private async write(): Promise<void> {
    const content = this.order.map(/** 序列化为一行。 */ (item) => serialize(item)).join("");
    await mkdir(this.dir, { recursive: true });
    const temp = `${this.file}.tmp`;
    await writeFile(temp, content, "utf8");
    await rename(temp, this.file);
  }
}

/** 创建有界落盘队列；目录在首次写入时创建，事件回调只做一次异步调度。 */
export function createSpool(dir: string, limits: SpoolLimits = { maxItems: SPOOL_MAX_ITEMS, maxBytes: SPOOL_MAX_BYTES }): Spool {
  return new SpoolStore(dir, limits);
}
