import type { Spool, SpoolItem } from "./spool.js";

/** 队列上限：条数、单条字节与总字节；先达到任一上限即停止入队并记缺口。 */
export const QUEUE_MAX_ITEMS = 100;
export const QUEUE_MAX_ITEM_BYTES = 64 * 1024;
export const QUEUE_MAX_TOTAL_BYTES = 4 * 1024 * 1024;
/** 单次请求超时；可重试失败按指数退避在时间窗内继续，超出窗口才记缺口。 */
export const SEND_TIMEOUT_MS = 2000;
export const RETRY_BACKOFF_MS = 2000;
export const RETRY_BACKOFF_MAX_MS = 30_000;
export const RETRY_WINDOW_MS = 5 * 60_000;

/** 一条待发送观察：事件身份用于重试与去重，内容只含白名单字段。 */
export interface QueuedObservation {
  readonly eventIdentity: string;
  readonly payload: string;
}

/** 发送结果：成功、可重试失败或不可重试失败。 */
export type SendOutcome = "sent" | "retry" | "failed";

/** 队列实际状态：条数、字节数、已发送数、重试数、缺口与超窗保留数。 */
export interface QueueState {
  readonly items: number;
  readonly bytes: number;
  readonly sent: number;
  readonly retried: number;
  readonly gaps: number;
  /** 超出重试窗口、已退出内存但保留在落盘队列等待重启补送的条数。 */
  readonly deferred: number;
  /** 落盘队列当前条数与因上限丢弃的累计条数。 */
  readonly spooled: number;
  readonly dropped: number;
}

/** 队列可注入的行为：落盘、退避与时间来源；测试用短预算，生产用默认值。 */
export interface QueueOptions {
  readonly spool?: Spool;
  readonly backoffMs?: number;
  readonly windowMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

/** 默认退避等待；只在本插件进程内计时，不阻塞宿主事件线程。 */
function defaultSleep(ms: number): Promise<void> {
  return new Promise(/** 到点后结束等待。 */ (resolve) => {
    setTimeout(resolve, ms);
  });
}

/** 一条在内存中排队的观察及其累计尝试次数与首次尝试时间。 */
interface PendingItem {
  readonly item: QueuedObservation;
  readonly bytes: number;
  attempts: number;
  readonly startedAt: number;
}

/** 有界内存队列：异步发送、单条超时、接收端离线时按退避持续重试，恢复后补送。 */
export class ObservationQueue {
  private readonly pending: PendingItem[] = [];
  private readonly spool: Spool | undefined;
  private readonly backoffMs: number;
  private readonly windowMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private bytes = 0;
  private sent = 0;
  private retried = 0;
  private gaps = 0;
  private deferred = 0;
  private draining: Promise<void> | undefined;
  private closed = false;
  private readonly closedSignal: Promise<void>;
  private releaseClosed!: () => void;

  /** 绑定实际发送函数与可选落盘；不落盘时退化为纯内存队列。 */
  constructor(private readonly send: (payload: string, timeoutMs: number) => Promise<SendOutcome>, options: QueueOptions = {}) {
    this.spool = options.spool;
    this.backoffMs = options.backoffMs ?? RETRY_BACKOFF_MS;
    this.windowMs = options.windowMs ?? RETRY_WINDOW_MS;
    this.sleep = options.sleep ?? defaultSleep;
    this.closedSignal = new Promise(/** 关闭时立即唤醒退避等待。 */ (resolve) => {
      this.releaseClosed = resolve;
    });
  }

  /** 入队一条观察；单条超限或达到条数／总字节上限时拒绝入队并累加缺口计数。 */
  enqueue(item: QueuedObservation): boolean {
    if (this.closed) {
      this.gaps += 1;
      return false;
    }
    const bytes = Buffer.byteLength(item.payload, "utf8");
    if (bytes > QUEUE_MAX_ITEM_BYTES || this.pending.length + 1 > QUEUE_MAX_ITEMS
      || this.bytes + bytes > QUEUE_MAX_TOTAL_BYTES) {
      this.gaps += 1;
      return false;
    }
    this.pending.push({ item, bytes, attempts: 0, startedAt: Date.now() });
    this.bytes += bytes;
    this.spool?.append(item);
    return true;
  }

  /** 恢复已落盘条目：只进入内存队列，不重复落盘；调用方随后排空。 */
  restore(items: readonly SpoolItem[]): void {
    for (const item of items) {
      const bytes = Buffer.byteLength(item.payload, "utf8");
      if (this.closed || this.pending.length + 1 > QUEUE_MAX_ITEMS || bytes > QUEUE_MAX_ITEM_BYTES) continue;
      this.pending.push({ item, bytes, attempts: 0, startedAt: Date.now() });
      this.bytes += bytes;
    }
  }

  /** 关闭队列：清空内存待发并停止后续入队与发送；落盘内容保留，供下次启动补送。 */
  close(): void {
    this.closed = true;
    this.releaseClosed();
    this.pending.length = 0;
    this.bytes = 0;
  }

  /** 退避等待；关闭时立即结束，不留下无法回收的等待。 */
  private async pause(ms: number): Promise<void> {
    if (this.closed) return;
    await Promise.race([this.sleep(ms), this.closedSignal]);
  }

  /** 排空当前队列；可重试失败在退避窗内持续重试，超出窗口才丢弃并记缺口。 */
  drain(): Promise<void> {
    this.draining ??= this.run();
    return this.draining;
  }

  /** 逐条发送直到队列为空；不可重试失败立即记缺口，可重试失败按退避继续。 */
  private async run(): Promise<void> {
    try {
      while (this.pending.length > 0 && !this.closed) {
        const head = this.pending[0] as PendingItem;
        const outcome = await this.send(head.item.payload, SEND_TIMEOUT_MS);
        // 关闭后到达的结果不再结算、不重试、不启动下一条；已清空的队列不产生负字节。
        if (this.closed) return;
        if (outcome === "sent") {
          this.complete(head, "sent");
          continue;
        }
        if (outcome === "failed") {
          this.complete(head, "gaps");
          continue;
        }
        if (Date.now() - head.startedAt >= this.windowMs) {
          this.defer(head);
          continue;
        }
        head.attempts += 1;
        this.retried += 1;
        await this.pause(this.backoffFor(head.attempts));
      }
    } finally {
      this.draining = undefined;
    }
  }

  /** 指数退避并封顶；attempts 从 1 开始。 */
  private backoffFor(attempts: number): number {
    return Math.min(RETRY_BACKOFF_MAX_MS, this.backoffMs * 2 ** (attempts - 1));
  }

  /** 移除队首并按结果累计计数；送达或缺口都从落盘队列删除，避免重复补送。 */
  private complete(head: PendingItem, outcome: "sent" | "gaps"): void {
    if (this.closed) return;
    this.pending.shift();
    this.bytes -= head.bytes;
    if (outcome === "sent") this.sent += 1;
    else this.gaps += 1;
    this.spool?.remove(head.item.eventIdentity);
  }

  /** 超出窗口：退出内存但保留落盘条目，重开插件后继续补送，并记一次延后。 */
  private defer(head: PendingItem): void {
    if (this.closed) return;
    this.pending.shift();
    this.bytes -= head.bytes;
    this.deferred += 1;
  }

  /** 读取当前队列状态；用于诊断与证明登记实际计数。 */
  get state(): QueueState {
    return { items: this.pending.length, bytes: this.bytes, sent: this.sent, retried: this.retried,
      gaps: this.gaps, deferred: this.deferred, spooled: this.spool?.items ?? 0,
      dropped: this.spool?.dropped ?? 0 };
  }
}
