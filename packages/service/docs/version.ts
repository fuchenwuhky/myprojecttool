/**
 * @file version.ts
 * @description 文档版本的读取、修订固定与关联：
 *  当前修订号来自保存记录，批准状态只决定能否原地修改；读取时把真实磁盘 hash 与版本分开呈现。
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DocVersionInfo, DocVersionLink, DocReadData, DocVersionStatus } from "../../contracts/project/docs.js";
import { fail } from "../../contracts/common/result.js";
import type { VersionPlan } from "../operations/file-operation.js";
import type { ServiceDatabase } from "../storage/database.js";
import { inspectMarkdown, readDiskDoc, normalizeReadPath, type DiskDoc } from "./read.js";

/** 版本行；content 只用于读取指定版本，不在列表中返回。 */
export interface DocVersionRow {
  readonly id: string;
  readonly project_id: string;
  readonly path: string;
  readonly revision: number;
  readonly sha256: string;
  readonly bytes: number;
  readonly content: string;
  readonly status: DocVersionStatus;
  readonly origin: string;
  readonly approval_ref: string | null;
  readonly previous_version_id: string | null;
  readonly created_at: string;
}

/** 读取某路径的最新版本；没有保存记录返回 null。 */
export function latestVersionRow(database: ServiceDatabase, projectId: string, path: string): DocVersionRow | null {
  return database.get<DocVersionRow>(
    "SELECT * FROM doc_version WHERE project_id = ? AND path = ? ORDER BY revision DESC LIMIT 1",
    [projectId, path]) ?? null;
}

/** 按版本编号读取；编号与路径、项目必须同时匹配，避免跨项目取内容。 */
export function findVersionRow(database: ServiceDatabase, projectId: string, path: string,
  versionId: string): DocVersionRow | null {
  return database.get<DocVersionRow>(
    "SELECT * FROM doc_version WHERE project_id = ? AND path = ? AND id = ?", [projectId, path, versionId]) ?? null;
}

/** 把版本行转成对外摘要；批准引用与来源原样返回。 */
export function versionInfo(row: DocVersionRow): DocVersionInfo {
  return { versionId: row.id, revision: row.revision, status: row.status, sha256: row.sha256, bytes: row.bytes,
    origin: row.origin, approvalRef: row.approval_ref, createdAt: row.created_at };
}

/** 固定调用方看到的修订；与当前修订不一致时拒绝，不拿当前状态替代旧上下文。 */
export function requirePinnedRevision(database: ServiceDatabase, projectId: string, path: string,
  expectedRevision: number): DocVersionRow | null {
  const latest = latestVersionRow(database, projectId, path);
  if ((latest?.revision ?? 0) !== expectedRevision) fail("CONFLICT_VERSION");
  return latest;
}

/** 更新版：已批准版不允许原地改；新版本永远是草稿。 */
export function planUpdateVersion(database: ServiceDatabase, projectId: string, path: string,
  expectedRevision: number): VersionPlan {
  const latest = requirePinnedRevision(database, projectId, path, expectedRevision);
  if (latest?.status === "approved") fail("APPROVAL_REQUIRED");
  return { id: randomUUID(), revision: (latest?.revision ?? 0) + 1, status: "draft", origin: "save",
    approvalRef: null, previousVersionId: latest?.id ?? null };
}

/** 新稿版：源修订被固定，目标路径沿用其自身修订或从 1 开始；新稿不继承批准。 */
export function planDraftVersion(database: ServiceDatabase, projectId: string,
  paths: { readonly sourcePath: string; readonly targetPath: string }, expectedRevision: number): VersionPlan {
  const source = requirePinnedRevision(database, projectId, paths.sourcePath, expectedRevision);
  const target = latestVersionRow(database, projectId, paths.targetPath);
  return { id: randomUUID(), revision: (target?.revision ?? 0) + 1, status: "draft", origin: "newDraft",
    approvalRef: null, previousVersionId: target?.id ?? source?.id ?? null };
}

/** 恢复版：与更新同样固定修订并拒绝已批准版，恢复内容只生成草稿。 */
export function planRestoreVersion(database: ServiceDatabase, projectId: string, path: string,
  expectedRevision: number): VersionPlan {
  const latest = requirePinnedRevision(database, projectId, path, expectedRevision);
  if (latest?.status === "approved") fail("APPROVAL_REQUIRED");
  return { id: randomUUID(), revision: (latest?.revision ?? 0) + 1, status: "draft", origin: "restore",
    approvalRef: null, previousVersionId: latest?.id ?? null };
}

/** 计划书版本关联：磁盘 hash 与最近保存版本分开报告，不把外部修改算成已保存版本。 */
export function versionLink(database: ServiceDatabase, projectId: string, path: string,
  diskSha: string): DocVersionLink | null {
  const row = latestVersionRow(database, projectId, path);
  if (row === null) return null;
  return { versionId: row.id, revision: row.revision, status: row.status, sha256: row.sha256,
    matchesDisk: row.sha256 === diskSha };
}

/** 按内容 hash 找出关联版本；证据哈希由服务端实算，不接受调用方传入。 */
export function linkedVersionIds(database: ServiceDatabase, projectId: string,
  shas: readonly string[]): ReadonlyMap<string, readonly string[]> {
  const links = new Map<string, string[]>();
  for (const sha of new Set(shas)) {
    if (!/^[0-9a-f]{64}$/i.test(sha)) continue;
    const rows = database.all<{ id: string }>("SELECT id FROM doc_version WHERE project_id = ? AND sha256 = ? ORDER BY revision DESC",
      [projectId, sha.toLowerCase()]);
    if (rows.length > 0) links.set(sha.toLowerCase(), rows.map(/** 取版本编号。 */ (row) => row.id));
  }
  return links;
}

/** 给列表条目补上版本关联：磁盘 hash 由服务端实算，没有保存版本时返回 null。 */
export function attachVersionLinks<T extends { readonly path: string }>(database: ServiceDatabase,
  projectId: string, projectRoot: string, items: readonly T[]): readonly (T & { readonly version: DocVersionLink | null })[] {
  return items.map(/** 逐条补版本；读取失败按无关联处理，不影响列表本身。 */ (item) => {
    const row = latestVersionRow(database, projectId, item.path);
    const version = row === null ? null : versionLink(database, projectId, item.path, diskSha(projectRoot, item.path));
    return { ...item, version };
  });
}

/** 实算磁盘文件 hash；文件缺失或不可读返回空串，绝不使用调用方传入的 hash。 */
function diskSha(projectRoot: string, path: string): string {
  try {
    return createHash("sha256").update(readFileSync(join(projectRoot, path))).digest("hex");
  } catch {
    return "";
  }
}

/** 按版本内容判断预览方式；版本只保存文本，仍按同一规则降级不可信 Markdown。 */
function versionRender(path: string, content: string): { mode: "markdown" | "text"; reasons: readonly string[] } {
  const isMarkdown = path.toLowerCase().endsWith(".md");
  const reasons = isMarkdown ? inspectMarkdown(content) : [];
  return { mode: isMarkdown && reasons.length === 0 ? "markdown" : "text", reasons };
}

/** 把磁盘读取结果与版本事实合成对外结果；指定版本时内容只来自该版本。 */
export function composeRead(disk: DiskDoc, latest: DocVersionRow | null, pinned: DocVersionRow | null): DocReadData {
  if (pinned !== null) {
    const render = versionRender(pinned.path, pinned.content);
    return { path: pinned.path, versionId: pinned.id, revision: pinned.revision, status: pinned.status,
      bytes: pinned.bytes, sha256: pinned.sha256, content: pinned.content, dataUrl: null, mime: null,
      renderMode: render.mode, renderReasons: render.reasons,
      versionMatchesDisk: disk.sha256 === pinned.sha256, editable: false, editableReason: "VERSION_SNAPSHOT" };
  }
  const approved = latest?.status === "approved";
  return { path: disk.path, versionId: latest?.id ?? null, revision: latest?.revision ?? 0,
    status: latest?.status ?? null, bytes: disk.bytes, sha256: disk.sha256, content: disk.content,
    dataUrl: disk.dataUrl, mime: disk.mime, renderMode: disk.renderMode, renderReasons: disk.renderReasons,
    versionMatchesDisk: latest !== null && latest.sha256 === disk.sha256, editable: !approved,
    editableReason: approved ? "APPROVED_VERSION" : null };
}

/** 读取文档（可指定版本）；磁盘路径先经统一类型与边界校验，版本读取不依赖当前文件仍存在。 */
export function readDocument(database: ServiceDatabase, projectRoot: string, projectId: string,
  target: { readonly path: string; readonly versionId: string | null }): DocReadData {
  const { path, versionId } = target;
  if (versionId !== null) {
    const normalized = normalizeReadPath(path);
    const pinned = findVersionRow(database, projectId, normalized, versionId);
    if (pinned === null) fail("NOT_FOUND");
    const latest = latestVersionRow(database, projectId, normalized);
    const disk = tryReadDisk(projectRoot, normalized);
    return composeRead(disk, latest, pinned);
  }
  const disk = readDiskDoc(projectRoot, path);
  return composeRead(disk, latestVersionRow(database, projectId, disk.path), null);
}

/** 读磁盘仅用于与版本比较；文件被移动或类型变化时不影响读取历史版本。 */
function tryReadDisk(projectRoot: string, normalized: string): DiskDoc {
  try {
    return readDiskDoc(projectRoot, normalized);
  } catch {
    return { path: normalized, bytes: 0, sha256: "", content: null, dataUrl: null, mime: null,
      renderMode: "text", renderReasons: [] };
  }
}
