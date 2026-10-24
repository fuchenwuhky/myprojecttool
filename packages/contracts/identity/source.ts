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
  /** 日志或入口格式标识；未登记写 unknown。 */
  readonly format: string;
  /** 许可文字；未取得文本时写未知说明。 */
  readonly license: string;
  readonly licenseStatus: "declared" | "unknown";
  readonly entryKind: string;
  readonly connectionState: ConnectionState;
  readonly capabilities: SourceCapabilities;
  readonly allowedRoot: string | null;
  readonly lastVerifiedAt: string | null;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly revision: number;
  readonly discoveryExpiresAt: string | null;
  /** 最近一次扫描或接收成功的时间；未知时为 null，不按连接状态推断。 */
  readonly lastSuccessAt: string | null;
}

export interface SourceRegisterInput {
  readonly projectId: string;
  readonly toolName: string;
  readonly toolVersion: string;
  readonly entryKind: string;
  readonly allowedRoot: string | null;
  readonly discoverySeconds: number | null;
}

/** 一个待人工确认的候选会话；只保留最少元信息，不含会话正文或日志。 */
export interface SessionCandidate {
  readonly id: string;
  readonly sourceId: string;
  readonly sessionRef: string;
  readonly normalizedCwd: string;
  readonly createdAt: string;
  readonly confirmedAt: string | null;
}

/** 发现状态：窗口到期时间与当前候选；未确认候选不会被自动选中。 */
export interface DiscoveryState {
  readonly windowExpiresAt: string | null;
  readonly candidates: readonly SessionCandidate[];
}

/** 来源读取结果：来源列表与本次发现状态；确认前不产生任何业务事件。 */
export interface SourceReadResult {
  readonly sources: readonly Source[];
  readonly discovery: DiscoveryState;
}

/** 发现窗口的最长秒数；超过即拒绝，不自动延长。 */
export const DISCOVERY_MAX_SECONDS = 120;

/** 新登记的来源一律为未配置、能力待验证，不显示为已接通。 */
export function initialSourceState(): { connectionState: ConnectionState; capabilities: SourceCapabilities } {
  return { connectionState: "unconfigured",
    capabilities: { eventIdentity: "unverified", stageRecognition: "unverified", backfill: "unknown", fieldSummary: "unverified" } };
}
