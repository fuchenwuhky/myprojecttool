/**
 * @file artifacts.ts
 * @description 产物读取：路径必须先落在项目已授权目录内、自身不是链接，字节与 SHA-256 由服务端实读；
 *  调用方传入的哈希只作对照，不当作已经核对，也不参与作者或质量判断。
 */
import { createHash } from "node:crypto";
import { lstatSync, realpathSync, statSync } from "node:fs";
import { isAbsolute } from "node:path";
import type { DeliveryArtifact, HashStatus } from "../../contracts/report/report.js";
import { fail } from "../../contracts/common/result.js";
import { optionalText, requireRecordList, requireText } from "../../contracts/common/validate.js";
import { sha256File } from "../evidence/list.js";
import type { ProjectRow } from "../permissions/rows.js";
import { requireProjectGrant } from "../permissions/scope.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 单次交付的产物条数上限；超过按规模超限拒绝，不静默截断。 */
export const ARTIFACT_MAX_COUNT = 100;

/** 单个产物字节上限；超过按过大拒绝，不读取后冒称已核对。 */
export const ARTIFACT_MAX_BYTES = 64 * 1024 * 1024;

/** 统一路径分隔符并转小写，用于授权目录前后缀比较。 */
function comparable(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

/** 校验并解析产物路径：必须是授权目录内的真实普通文件，链接与非文件一律拒绝。 */
export function resolveArtifactPath(database: ServiceDatabase, project: ProjectRow, requested: string): string {
  const grant = requireProjectGrant(database, project);
  if (!isAbsolute(requested) || requested.length > 512) fail("INVALID_INPUT");
  let attributes: ReturnType<typeof lstatSync>;
  try {
    attributes = lstatSync(requested);
  } catch {
    fail("NOT_FOUND");
  }
  if (attributes.isSymbolicLink() || !attributes.isFile()) fail("SCOPE_DENIED");
  const resolved = realpathSync(requested);
  const root = comparable(grant.normalized_path);
  if (!comparable(resolved).startsWith(`${root}/`)) fail("SCOPE_DENIED");
  return resolved;
}

/** 规范化调用方声明的哈希；缺失返回 null，格式不符直接拒绝。 */
function declaredHash(value: string | null): string | null {
  if (value === null) return null;
  if (!/^[0-9a-f]{64}$/i.test(value)) fail("INVALID_INPUT");
  return value.toLowerCase();
}

/** 读取单个产物：服务端实算字节与哈希，声明值只作对照。 */
export function readArtifact(database: ServiceDatabase, project: ProjectRow, requestedPath: string,
  declaredSha256: string | null): DeliveryArtifact {
  const path = resolveArtifactPath(database, project, requestedPath);
  const declared = declaredHash(declaredSha256);
  const size = statSync(path).size;
  if (size > ARTIFACT_MAX_BYTES) fail("TOO_LARGE");
  const sha256 = sha256File(path);
  return { path, bytes: size, sha256, declaredSha256: declared, hashStatus: hashStatusOf(declared, sha256) };
}

/** 声明哈希与实算哈希的比较结果；未声明不算核对通过。 */
function hashStatusOf(declared: string | null, actual: string): HashStatus {
  if (declared === null) return "not-declared";
  return declared === actual ? "match" : "mismatch";
}

/** 读取产物清单：逐项实算，路径重复直接拒绝，不允许同一路径出现两种结论。 */
export function readArtifactList(database: ServiceDatabase, project: ProjectRow, value: unknown): DeliveryArtifact[] {
  const items = requireRecordList(value, ARTIFACT_MAX_COUNT);
  if (items.length === 0) fail("INVALID_INPUT");
  const seen = new Set<string>();
  return items.map(/** 逐项读取并拒绝重复路径。 */ (item) => {
    const artifact = readArtifact(database, project, requireText(item.path, 512), optionalText(item.sha256, 64));
    if (seen.has(artifact.path)) fail("INVALID_INPUT");
    seen.add(artifact.path);
    return artifact;
  });
}

/** 计算整次交付的产物集合哈希：按路径排序，只含路径、字节与实算哈希。 */
export function artifactsHashOf(artifacts: readonly DeliveryArtifact[]): string {
  const normalized = [...artifacts].sort(/** 按路径排序，保证同一集合稳定。 */ (a, b) => a.path.localeCompare(b.path))
    .map(/** 只保留服务端实读字段。 */ (item) => ({ path: item.path, bytes: item.bytes, sha256: item.sha256 }));
  return createHash("sha256").update(JSON.stringify(normalized), "utf8").digest("hex");
}
