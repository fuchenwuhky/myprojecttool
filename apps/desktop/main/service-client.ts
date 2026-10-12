import { utilityProcess, type UtilityProcess } from 'electron';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { isRecord } from '../../../packages/contracts/common/protocol.js';
import type { StatusResult, SystemStatus } from '../../../packages/contracts/common/status.js';

interface PendingRequest {
  readonly resolve: (result: StatusResult) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

/** 主进程管理自己的真实业务子进程，只公开固定状态读取与自身收尾，不是通用消息桥。 */
export class ServiceClient {
  private readonly child: UtilityProcess;
  private readonly pending = new Map<string, PendingRequest>();
  private available = false;

  /** 启动包内唯一业务进程并监听安全结果；目录只来自可信主进程，不接受页面路径。 */
  constructor(directory: string) {
    this.child = utilityProcess.fork(join(__dirname, 'entry.cjs'), [directory], {
      serviceName: 'MyProjectTool C01 SQLite', stdio: 'pipe'
    });
    this.child.on('message', this.receive.bind(this));
    this.child.on('exit', /** 自有子进程退出后明确不可用，不影响 dsh 或自动无限重启。 */ () => {
      this.available = false;
      this.failPending();
    });
  }

  /** 返回真实子进程 PID 供安装诊断；尚未启动时为 0，不伪造进程身份。 */
  get pid(): number {
    return this.child.pid ?? 0;
  }

  /** 通过固定操作读取真实数据状态；未就绪或五秒内无结果返回可行动失败，不回显底层异常。 */
  getStatus(requestId: string = randomUUID()): Promise<StatusResult> {
    if (!this.available) return Promise.resolve(this.failure(requestId));
    return new Promise(/** 保存本笔等待结果并投递只读请求，超时删除等待项。 */ (resolve) => {
      const timer = setTimeout(/** 有界等待，超时不宣称后台已成功返回。 */ () => {
        this.pending.delete(requestId);
        resolve(this.failure(requestId));
      }, 5000);
      this.pending.set(requestId, { resolve, timer });
      this.child.postMessage({ kind: 'call', request: {
        protocolVersion: 'C01/1', requestId, method: 'system.getStatus', params: {}
      } });
    });
  }

  /** 解析自有子进程的白名单结果；不让未知消息被当作保存或运行成功。 */
  private receive(message: unknown): void {
    if (!isRecord(message)) return;
    if (message.kind === 'ready') {
      this.available = true;
      return;
    }
    if (message.kind === 'unavailable') {
      this.available = false;
      this.failPending();
      return;
    }
    if (typeof message.requestId !== 'string') return;
    const pending = this.pending.get(message.requestId);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(message.requestId);
    if (message.kind === 'result' && isRecord(message.data)) {
      pending.resolve({ ok: true, requestId: message.requestId, data: message.data as unknown as SystemStatus });
    } else {
      pending.resolve(this.failure(message.requestId));
    }
  }

  /** 返回稳定的后台不可用提示，不附原始 SQL、目录或堆栈。 */
  private failure(requestId: string): StatusResult {
    return { ok: false, requestId, error: 'SERVICE_UNAVAILABLE', message: '后台或数据库暂不可用；请保留数据，查看内部验证记录后重开。' };
  }

  /** 子进程不可用时结束本应用等待，不把未取得的结果写成成功。 */
  private failPending(): void {
    for (const [requestId, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.resolve(this.failure(requestId));
    }
    this.pending.clear();
  }

  /** 请求本应用自己的业务进程关闭数据库；两秒后只清理该子进程，不结束其他软件。 */
  stop(): Promise<void> {
    this.available = false;
    this.failPending();
    return new Promise(/** 等待自己的业务子进程退出，超时仅终止本实例。 */ (resolve) => {
      const timer = setTimeout(/** 本实例已无回执时执行有界自身清理。 */ () => {
        this.child.kill();
        resolve();
      }, 2000);
      this.child.once('exit', /** 自身关闭完成后取消等待并返回。 */ () => {
        clearTimeout(timer);
        resolve();
      });
      this.child.postMessage({ kind: 'shutdown' });
    });
  }
}
