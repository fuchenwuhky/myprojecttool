export interface SystemStatus {
  readonly protocolVersion: "C01/1";
  readonly servicePid: number;
  readonly nodeVersion: string;
  readonly electronVersion: string;
  readonly sqliteVersion: string;
  readonly schemaVersion: number;
  readonly savedProbeCount: number;
  readonly oldestProbeTime: string;
  readonly receivedAt: string;
}

/** 固定状态读取的结果形状；与业务操作共用同一结果约定。 */
export type StatusResult = import("./result.js").OperationResult<SystemStatus>;
