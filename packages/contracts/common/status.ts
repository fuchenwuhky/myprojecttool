export interface SystemStatus {
  readonly protocolVersion: 'C01/1';
  readonly servicePid: number;
  readonly nodeVersion: string;
  readonly electronVersion: string;
  readonly sqliteVersion: string;
  readonly schemaVersion: number;
  readonly savedProbeCount: number;
  readonly oldestProbeTime: string;
  readonly receivedAt: string;
}

export type StatusResult =
  | { readonly ok: true; readonly requestId: string; readonly data: SystemStatus }
  | { readonly ok: false; readonly requestId: string; readonly error: string; readonly message: string };

export interface DiagnosticBridge {
  readonly getStatus: () => Promise<StatusResult>;
}
