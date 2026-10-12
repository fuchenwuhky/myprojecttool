import type { DiagnosticBridge } from "../../../packages/contracts/bridge.js";

declare global {
  interface Window {
    readonly myprojecttool: DiagnosticBridge;
  }
}

export {};
