import { ProbeStore } from '../storage/probe.js';
import { isRecord, validateEnvelope } from '../../contracts/common/protocol.js';
import type { SystemStatus } from '../../contracts/common/status.js';

let store: ProbeStore | undefined;

/** 从 utilityProcess 内读取真实运行时及 SQLite；不返回原始 SQL、目录或凭证。 */
function status(): SystemStatus {
  if (!store) throw new Error('STORAGE_UNAVAILABLE');
  return { protocolVersion: 'C01/1', servicePid: process.pid, nodeVersion: process.versions.node,
    electronVersion: process.versions.electron ?? '未取得', ...store.read(), receivedAt: new Date().toISOString() };
}

/** 只处理本应用主进程的受限状态请求和自身收尾；不执行其他业务动作或任意命令。 */
function handleMessage(event: Electron.MessageEvent): void {
  const data: unknown = event.data;
  if (!isRecord(data)) return;
  if (data.kind === 'shutdown') {
    store?.close();
    process.exit(0);
  }
  const validated = validateEnvelope(data.request);
  if (!validated.valid || validated.request.method !== 'system.getStatus') return;
  try {
    process.parentPort?.postMessage({ kind: 'result', requestId: validated.request.requestId, data: status() });
  } catch {
    process.parentPort?.postMessage({ kind: 'error', requestId: validated.request.requestId, error: 'STORAGE_UNAVAILABLE' });
  }
}

/** 初始化固定隔离库并监听自身父进程；失败只发稳定分类，不回显异常正文。 */
function start(): void {
  try {
    const directory = process.argv[2];
    if (!directory || !process.parentPort) throw new Error('RUNTIME_CONTEXT_INVALID');
    store = new ProbeStore(directory);
    process.parentPort.on('message', handleMessage);
    process.parentPort.postMessage({ kind: 'ready', data: status() });
  } catch {
    process.parentPort?.postMessage({ kind: 'unavailable', error: 'STORAGE_UNAVAILABLE' });
  }
}

start();
