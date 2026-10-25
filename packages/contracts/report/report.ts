/** 开工记录来源：来源自报与页面人工代录分开存储，人工不能伪装成来源上报。 */
export const REPORT_ORIGINS = ["source", "manual"] as const;
export type ReportOrigin = typeof REPORT_ORIGINS[number];

/** 模型核验状态；没有核到就写未知，不从历史任职补写型号。 */
export const MODEL_STATUSES = ["declared", "unknown"] as const;
export type ModelStatus = typeof MODEL_STATUSES[number];

export const IDENTITY_RESULTS = ["match", "unknown", "conflict"] as const;
export type IdentityResult = typeof IDENTITY_RESULTS[number];

/** 调用方声明哈希与服务端实算的比较结果；声明不能当认证。 */
export const HASH_STATUSES = ["match", "mismatch", "not-declared"] as const;
export type HashStatus = typeof HASH_STATUSES[number];

/** 交付状态只由有效验收派生；施工自测、完成字样与签名都不参与。 */
export const DELIVERY_STATES = ["pending-review", "passed", "returned"] as const;
export type DeliveryState = typeof DELIVERY_STATES[number];

/** 未知模型统一写法。 */
export const UNKNOWN_MODEL = "未知";

/** 哈希口径说明：只证明字节一致，不证明作者或质量。 */
export const HASH_MEANING = "SHA-256 由服务器按授权路径实读，只证明字节一致，不证明作者、来源或质量。";

/** 声明身份；与来源登记、开工记录分开保存，不互相顶替。 */
export interface DeclaredIdentity {
  readonly agent: string;
  readonly tool: string;
  readonly model: string;
  readonly modelStatus: ModelStatus;
}

/** 一条开工记录；来源自报与人工代录以 origin 区分。 */
export interface StartReport {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string;
  readonly nodeId: string | null;
  readonly assignmentId: string;
  readonly runId: string | null;
  readonly sourceId: string | null;
  readonly origin: ReportOrigin;
  readonly entry: string;
  readonly declared: DeclaredIdentity;
  readonly sourceRef: string;
  readonly scopeVersion: string;
  readonly createdAt: string;
  readonly revision: number;
}

/** 开工写入的业务输入；来源自报必须附运行，人工代录不得附来源。 */
export interface StartReportInput {
  readonly projectId: string;
  readonly taskId: string;
  readonly assignmentId: string;
  readonly origin: ReportOrigin;
  readonly runId: string | null;
  readonly sourceId: string | null;
  readonly nodeId: string | null;
  readonly declared: DeclaredIdentity;
  readonly sourceRef: string;
  readonly scopeVersion: string;
}

/** 产物条目；bytes 与 sha256 由服务端实读，declaredSha256 只作对照。 */
export interface DeliveryArtifact {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly declaredSha256: string | null;
  readonly hashStatus: HashStatus;
}

/** 身份核对结果；与观察、交付分开存放，冲突进待核对。 */
export interface IdentityCheck {
  readonly id: string;
  readonly deliveryId: string;
  readonly startReportId: string;
  readonly sourceId: string | null;
  readonly assignmentId: string;
  readonly claimed: DeclaredIdentity;
  readonly observed: DeclaredIdentity | null;
  readonly result: IdentityResult;
  readonly citedSourceId: string | null;
  readonly note: string;
  readonly createdAt: string;
}

/** 一次交付；版本号在同一开工记录内递增，旧版本与旧验收保留。 */
export interface Delivery {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string;
  readonly startReportId: string;
  readonly versionNumber: number;
  readonly deliveryVersion: string;
  readonly sourceId: string | null;
  readonly assignmentId: string;
  readonly declared: DeclaredIdentity;
  readonly artifactsHash: string;
  readonly artifactCount: number;
  readonly hashScope: "bytes-only";
  readonly hashMeaning: string;
  readonly pendingReview: boolean;
  readonly createdAt: string;
  readonly revision: number;
  readonly artifacts: readonly DeliveryArtifact[];
  readonly identityCheck: IdentityCheck;
}

/** 交付写入的业务输入；哈希只接受声明值，实际值由服务端计算。 */
export interface DeliveryInput {
  readonly projectId: string;
  readonly startReportId: string;
  readonly deliveryVersion: string;
  readonly declared: DeclaredIdentity;
  readonly artifacts: readonly { readonly path: string; readonly sha256: string | null }[];
}

/** 交付视图带派生状态；状态来自有效验收，不来自交付自述。 */
export interface DeliveryView {
  readonly delivery: Delivery;
  readonly state: DeliveryState;
}
