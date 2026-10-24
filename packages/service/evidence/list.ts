/**
 * @file list.ts
 * @description 证据清单：递归列出项目根 `evidence/` 下普通文件，实算 SHA-256、大小与修改时间，
 *  并按内容 hash 关联已保存的文档版本；分页游标绑定项目，哈希不由调用方提供。
 */
import { createHash } from "node:crypto";
import { closeSync, openSync, readSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { decodeBoundCursor, pageByKey, type CursorPage } from "../../contracts/common/paging/cursor.js";
import { fail } from "../../contracts/common/result.js";
import type { DocVersionStatus } from "../../contracts/project/docs.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 证据关联的文档版本；matchesDisk 为假说明磁盘文件已被外部改动。 */
export interface EvidenceVersion {
  readonly versionId: string;
  readonly revision: number;
  readonly status: DocVersionStatus;
  readonly documentPath: string;
  readonly matchesDisk: boolean;
}

/** 单条证据；nodeId 取自 `evidence/<nodeId>/`，没有该层时为空。 */
export interface EvidenceItem {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly updatedAt: string;
  readonly nodeId: string | null;
  readonly version: EvidenceVersion | null;
}

/** 证据清单查询；项目参与游标作用域，换项目旧游标不能继续用。 */
export interface EvidenceQuery {
  readonly projectId: string;
  readonly limit: number;
  readonly cursor: string | null;
}

/** 单次读取块大小 1MiB；流式实算哈希，避免把大文件整份读进内存。 */
const CHUNK = 1024 * 1024;

/** 递归列出目录下普通文件；不存在返回空数组，链接一律跳过。 */
function filesUnder(root: string): readonly string[] {
  const files: string[] = [];
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const path = join(root, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) files.push(...filesUnder(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

/** 分块读取并计算 SHA-256；读取失败抛错，由调用方按存储不可用处理。 */
export function sha256File(path: string): string {
  const hash = createHash("sha256");
  const descriptor = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(CHUNK);
    for (;;) {
      const read = readSync(descriptor, buffer, 0, CHUNK, null);
      if (read === 0) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    closeSync(descriptor);
  }
  return hash.digest("hex");
}

/** 按内容 hash 找同项目已保存版本；没有关联返回 null，不猜测路径。 */
function versionOf(database: ServiceDatabase, query: EvidenceQuery, projectRoot: string,
  sha256: string): EvidenceVersion | null {
  const row = database.get<{ id: string; path: string; revision: number; status: DocVersionStatus; sha256: string }>(
    "SELECT id, path, revision, status, sha256 FROM doc_version WHERE project_id = ? AND sha256 = ? ORDER BY revision DESC LIMIT 1",
    [query.projectId, sha256]);
  if (row === undefined) return null;
  let disk = "";
  try {
    disk = sha256File(join(projectRoot, row.path));
  } catch {
    disk = "";
  }
  return { versionId: row.id, revision: row.revision, status: row.status, documentPath: row.path,
    matchesDisk: disk === row.sha256 };
}

/** 从相对路径取节点编号：`evidence/<nodeId>/...`，不足两层返回 null。 */
function nodeOf(relativePath: string): string | null {
  const parts = relativePath.split("/");
  return parts.length >= 3 && parts[1] !== undefined ? parts[1] : null;
}

/** 读取证据清单：实算哈希并按路径分页；游标绑定项目与排序。 */
export function listEvidence(database: ServiceDatabase, projectRoot: string,
  query: EvidenceQuery): CursorPage<EvidenceItem> {
  const scope = `evidence.list|${query.projectId}`;
  const after = decodeBoundCursor(query.cursor, scope);
  if (after === undefined) fail("INVALID_INPUT");
  const root = join(projectRoot, "evidence");
  const files = [...filesUnder(root)].sort(/** 相对路径升序是游标依赖的稳定排序。 */ (a, b) => a.localeCompare(b));
  const items = files.map(/** 组装一条证据；哈希读取失败按存储不可用拒绝。 */ (path) => {
    const relativePath = relative(projectRoot, path).replace(/\\/g, "/");
    const stat = statSync(path);
    const sha256 = sha256File(path);
    return { path: relativePath, bytes: stat.size, sha256, updatedAt: stat.mtime.toISOString(),
      nodeId: nodeOf(relativePath), version: versionOf(database, query, projectRoot, sha256) };
  });
  return pageByKey(items, /** 游标键为相对路径。 */ (item) => item.path,
    { limit: query.limit, after, scope });
}
