import { contextBridge, ipcRenderer } from 'electron';
import type { DiagnosticBridge, StatusResult } from '../../../packages/contracts/common/status.js';

/** 只读取固定状态，生成独立请求编号；不让页面获得任意 IPC、命令或文件系统。 */
async function getStatus(): Promise<StatusResult> {
  const requestId = globalThis.crypto.randomUUID();
  try {
    return await ipcRenderer.invoke('myprojecttool:request', {
      protocolVersion: 'C01/1', requestId, method: 'system.getStatus', params: {}
    }) as StatusResult;
  } catch {
    return { ok: false, requestId, error: 'SERVICE_UNAVAILABLE', message: '后台没有返回已确认结果，请稍后重读。' };
  }
}

const bridge: DiagnosticBridge = Object.freeze({ getStatus });
contextBridge.exposeInMainWorld('myprojecttool', bridge);
