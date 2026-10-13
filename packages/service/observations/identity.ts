import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { ServiceDatabase } from "../storage/database.js";
import type { SourceRow } from "../permissions/rows.js";

/** 至少 256 位随机量的观察身份；秘密只返回一次，服务端只保存核验用的安全表示。 */
export interface SourceIdentity {
  readonly secret: string;
  readonly salt: string;
  readonly digest: string;
}

/** 身份核验结果：通过时给出所属来源，不通过时只给稳定原因。 */
export type IdentityVerdict =
  | { readonly ok: true; readonly sourceId: string }
  | { readonly ok: false; readonly reason: "SOURCE_UNAVAILABLE" | "PERMISSION_DENIED" };

/** 生成至少 256 位随机量的观察身份；每个来源单独生成，秘密用 base64url 表示便于经管道传递。 */
export function createSourceIdentity(): SourceIdentity {
  const secret = randomBytes(32).toString("base64url");
  const salt = randomBytes(16).toString("base64url");
  return { secret, salt, digest: digestOf(secret, salt) };
}

/** 计算核验表示：加盐后取 SHA-256，服务端不保存秘密原文。 */
export function digestOf(secret: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${secret}`).digest("hex");
}

/** 以恒定时间比较核验表示；长度不同或内容不同都返回假，不做字符串比较。 */
export function matchesIdentity(secret: string, salt: string, digest: string): boolean {
  const candidate = Buffer.from(digestOf(secret, salt), "hex");
  const expected = Buffer.from(digest, "hex");
  if (candidate.length !== expected.length || candidate.length === 0) return false;
  return timingSafeEqual(candidate, expected);
}

/** 存储行形状：身份核验表示与撤销时间。 */
interface IdentityRow {
  readonly id: string;
  readonly source_id: string;
  readonly salt: string;
  readonly digest: string;
  readonly created_at: string;
  readonly revoked_at: string | null;
}

/** 撤销某来源当前全部有效身份；停用或重新启用时调用，旧身份立即失效。 */
export function revokeIdentities(database: ServiceDatabase, sourceId: string, at: string): void {
  database.run("UPDATE source_identity SET revoked_at = ? WHERE source_id = ? AND revoked_at IS NULL", [at, sourceId]);
}

/** 为来源登记新的观察身份并返回秘密一次；只保存核验表示，不保存秘密原文。 */
export function issueIdentity(database: ServiceDatabase, sourceId: string, at: string): string {
  const identity = createSourceIdentity();
  database.run("INSERT INTO source_identity (id, source_id, salt, digest, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, NULL)",
    [randomBytes(16).toString("hex"), sourceId, identity.salt, identity.digest, at]);
  return identity.secret;
}

/** 核验提交身份：来源必须启用，秘密必须匹配该来源当前未撤销的核验表示。 */
export function verifyIdentity(database: ServiceDatabase, sourceId: string, secret: string): IdentityVerdict {
  const source = database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (!source || source.enabled !== 1) return { ok: false, reason: "SOURCE_UNAVAILABLE" };
  const rows = database.all<IdentityRow>("SELECT * FROM source_identity WHERE source_id = ? AND revoked_at IS NULL", [sourceId]);
  for (const row of rows) {
    if (matchesIdentity(secret, row.salt, row.digest)) return { ok: true, sourceId: row.source_id };
  }
  return { ok: false, reason: "PERMISSION_DENIED" };
}
