export const CONNECTION_STATES = ["unconfigured", "unverified", "observable", "unavailable", "disabled", "unknown"] as const;
export type ConnectionState = typeof CONNECTION_STATES[number];

export const CAPABILITY_STATES = ["unknown", "unverified", "verified", "unsupported"] as const;
export type CapabilityState = typeof CAPABILITY_STATES[number];

/** 来源各项能力分别登记；某项曾验证可用不代表此刻连接正常。 */
export interface SourceCapabilities {
  readonly eventIdentity: CapabilityState;
  readonly stageRecognition: CapabilityState;
  readonly backfill: CapabilityState;
  readonly fieldSummary: CapabilityState;
}

/** 具体工具来源；注册不等于接通，停用撤销采集身份但保留历史。 */
export interface Source {
  readonly id: string;
  readonly projectId: string;
  readonly toolName: string;
  readonly toolVersion: string;
  readonly entryKind: string;
  readonly connectionState: ConnectionState;
  readonly capabilities: SourceCapabilities;
  readonly allowedRoot: string | null;
  readonly lastVerifiedAt: string | null;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly revision: number;
}

export interface SourceRegisterInput {
  readonly projectId: string;
  readonly toolName: string;
  readonly toolVersion: string;
  readonly entryKind: string;
  readonly allowedRoot: string | null;
}

/** 新登记的来源一律为未配置、能力待验证，不显示为已接通。 */
export function initialSourceState(): { connectionState: ConnectionState; capabilities: SourceCapabilities } {
  return { connectionState: "unconfigured",
    capabilities: { eventIdentity: "unverified", stageRecognition: "unverified", backfill: "unknown", fieldSummary: "unverified" } };
}
