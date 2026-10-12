/** 一条更改历史；只登记入口、动作、对象与修订，不保存敏感前后值。 */
export interface AuditRecord {
  readonly id: number;
  readonly entry: string;
  readonly action: string;
  readonly objectType: string;
  readonly objectId: string;
  readonly fromRevision: number | null;
  readonly toRevision: number | null;
  readonly result: string;
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface AuditListInput {
  readonly projectId: string;
  readonly objectId: string | null;
  readonly limit: number;
}

/** 一页更改历史；本期按固定条数读取，游标留待后续步骤。 */
export interface AuditPage {
  readonly items: readonly AuditRecord[];
  readonly nextCursor: string | null;
}

/** 列表读取的默认与最大条数；超限按规模超限拒绝，不静默截断。 */
export const LIST_DEFAULT_LIMIT = 50;
export const LIST_MAX_LIMIT = 100;
