import type { DiagnosticBridge } from '../../../packages/contracts/common/status.js';

declare global {
  interface Window {
    readonly myprojecttool: DiagnosticBridge;
  }
}

export {};
