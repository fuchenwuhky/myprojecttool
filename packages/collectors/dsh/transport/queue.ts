/** 队列上限：条数、单条字节与总字节；先达到任一上限即停止入队并记缺口。 */
export const QUEUE_MAX_ITEMS = 100;
export const QUEUE_MAX_ITEM_BYTES = 64 * 1024;
export const QUEUE_MAX_TOTAL_BYTES = 4 * 1024 * 1024;
/** 单次请求超时与同一事件身份的最大重试次数。 */
export const SEND_TIMEOUT_MS = 2000;
export const MAX_RETRIES_PER_EVENT = 1;

/** 一条待发送观察：事件身份用于重试与去重，内容只含白名单字段。 */
export interface QueuedObservation {
  readonly eventIdentity: string;
  readonly payload: string;
}

/** 发送结果：成功、可重试失败或不可重试失败。 */
export type SendOutcome = "sent" | "retry" | "failed";

/** 队列实际状态：条数、字节数、已发送数、重试数与缺口计数。 */
export interface QueueState {
  readonly items: number;
  readonly bytes: number;
  readonly sent: number;
  readonly retried: number;
  readonly gaps: number;
}

/** 一条在内存中排队的观察及其累计尝试次数。 */
interface PendingItem {
  readonly item: QueuedObservation;
  readonly bytes: number;
  attempts: number;
}

/** 有界内存队列：异步发送、单条超时、同一事件身份最多重试一次，达到上限即记缺口。 */
export class ObservationQueue {
  private readonly pending: PendingItem[] = [];
  private bytes = 0;
  private sent = 0;
  private retried = 0;
  private gaps = 0;
  private draining: Promise<void> | undefined;
  private closed = false;

  /** 绑定实际发送函数；发送失败不抛回观察回调，只记入队列状态。 */
  constructor(private readonly send: (payload: string, timeoutMs: number) => Promise<SendOutcome>) {}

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
    this.pending.push({ item, bytes, attempts: 0 });
    this.bytes += bytes;
    return true;
  }

  /** 关闭队列：清空待发并停止后续入队与发送；卸载时调用，不等待发送完成。 */
  close(): void {
    this.closed = true;
    this.pending.length = 0;
    this.bytes = 0;
  }

  /** 排空当前队列；同一事件身份最多重试一次，失败不无限排队。 */
  drain(): Promise<void> {
    this.draining ??= this.run();
    return this.draining;
  }

  /** 逐条发送直到队列为空；可重试失败最多重试一次，其余失败记缺口后丢弃。 */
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
        if (outcome === "retry" && head.attempts < MAX_RETRIES_PER_EVENT) {
          head.attempts += 1;
          this.retried += 1;
          continue;
        }
        this.complete(head, "gaps");
      }
    } finally {
      this.draining = undefined;
    }
  }

  /** 移除队首并按结果累计计数；缺口表示这条观察没有送达。 */
  private complete(head: PendingItem, outcome: "sent" | "gaps"): void {
    if (this.closed) return;
    this.pending.shift();
    this.bytes -= head.bytes;
    if (outcome === "sent") this.sent += 1;
    else this.gaps += 1;
  }

  /** 读取当前队列状态；用于诊断与证明登记实际计数。 */
  get state(): QueueState {
    return { items: this.pending.length, bytes: this.bytes, sent: this.sent, retried: this.retried, gaps: this.gaps };
  }
}
