/** 签名页出现的条目类别：开工、交付、观察与身份核对分别可引用，不互相顶替。 */
export const SIGNATURE_KINDS = ["start", "delivery", "observation", "identity-check", "signature"] as const;
export type SignatureKind = typeof SIGNATURE_KINDS[number];

/**
 * 签名页条目：各类共用一套引用字段，缺的字段为 null。
 * state 只描述该条目自身状态（交付为待验收/通过/退回，核对为匹配/未知/冲突），不提高完成率。
 */
export interface SignatureEntry {
  readonly kind: SignatureKind;
  readonly id: string;
  readonly projectId: string;
  readonly assignmentId: string | null;
  readonly startReportId: string | null;
  readonly deliveryId: string | null;
  readonly deliveryVersion: string | null;
  readonly agent: string | null;
  readonly tool: string | null;
  readonly model: string | null;
  readonly modelStatus: "declared" | "unknown" | null;
  readonly state: string | null;
  readonly createdAt: string;
}

/** 签名页查询条件；交付版本只筛交付与其身份核对，不把无关观察算进来。 */
export interface SignatureQuery {
  readonly projectId: string;
  readonly assignmentId: string | null;
  readonly deliveryVersion: string | null;
  readonly kind: SignatureKind | null;
}

/** 一页签名条目；按 created_at、kind、id 升序，游标绑定同一次筛选。 */
export interface SignaturePage {
  readonly items: readonly SignatureEntry[];
  readonly nextCursor: string | null;
}
