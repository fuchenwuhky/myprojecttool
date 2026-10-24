/**
 * @file migrate.ts
 * @description `.c01` 旧格式到 specVersion 2 的显式迁移：计划阶段固定源文件 hash，执行时重核后才写；
 *  先备份原件到请求专属目录，再写临时文件并逐个替换；失败按备份恢复本操作写入的文件，保留之后用户改动，
 *  同一请求可在原号上继续恢复；未知版本、坏 JSON、缺文件、半初始化与未知归属一律阻断。
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DotC01Node, DotC01Project, DotC01Role, DotC01Snapshot } from "../../contracts/project/dotc01.js";
import { readDotC01, writeDotC01 } from "./spec.js";
import { sha256Text } from "../operations/file-operation.js";
import { ensureDirectory, resolveChecked } from "../operations/safe-path.js";
import type { ServiceDatabase } from "../storage/database.js";

/** 迁移计划；blocked 为真时不执行写入，reason 给出稳定原因；sourceHashes 固定计划时的源文件。 */
export interface MigrationPlan {
  readonly from: number | null;
  readonly needed: boolean;
  readonly blocked: boolean;
  readonly reason: string | null;
  readonly project: DotC01Project | null;
  readonly roles: readonly DotC01Role[];
  readonly nodes: readonly DotC01Node[];
  readonly changes: readonly string[];
  readonly sourceHashes: Readonly<Record<string, string>>;
}

/** 迁移执行结果；备份目录与逐文件 hash 供恢复和证明使用。 */
export type MigrationResult =
  | { readonly ok: true; readonly backupRef: string; readonly hashes: Readonly<Record<string, string>>; readonly issues: readonly string[] }
  | { readonly ok: false; readonly error: string };

/** 迁移备份目录（相对项目根）；不复用固定 `.bak`。 */
const BACKUP_ROOT = ".c02/migration-backup";

/** 三文件名；顺序固定，替换与恢复按同一顺序。 */
const NAMES = ["project.json", "roles.json", "nodes.json"] as const;

/** 阻止迁移的问题到稳定原因；缺文件/坏字段都属半初始化，不与“无需迁移”混同。 */
function blockingReason(snapshot: DotC01Snapshot): string | null {
  const codes = snapshot.issues.map(/** 取问题编号。 */ (issue) => issue.code);
  if (codes.includes("DUPLICATE_ID")) return "DUPLICATE_ID";
  if (codes.includes("UNKNOWN_OWNER")) return "UNKNOWN_OWNER";
  if (codes.includes("INVALID_JSON") || codes.includes("MISSING_FILE") || codes.includes("INVALID_FIELD")) return "INCOMPLETE_SPEC";
  if (codes.includes("SPEC_VERSION_MISMATCH")) return "SPEC_VERSION_MISMATCH";
  return null;
}

/** 读取存在的源文件 hash；缺失文件不伪造空 hash。 */
function sourceHashes(root: string): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const name of NAMES) {
    const path = join(root, ".c01", name);
    if (existsSync(path)) hashes[name] = sha256Text(readFileSync(path, "utf8"));
  }
  return hashes;
}

/** 迁移计划中的文件变化说明；只描述映射规则，不代表已执行。 */
const CHANGES = ["project.json 补 specVersion:2 并统一 projectId", "roles.json 补 specVersion:2，缺 model 写 null",
  "nodes.json 补 specVersion:2，保留原 ownerRoleId 或 null"];

/** 由读取结果与源文件生成迁移计划；任何无法无损映射的情况都保持 blocked，不静默丢弃字段。 */
export function planDotC01Migration(snapshot: DotC01Snapshot, root: string): MigrationPlan {
  const base = { from: snapshot.specVersion, needed: snapshot.legacy, blocked: false, reason: null,
    project: snapshot.project, roles: snapshot.roles, nodes: snapshot.nodes, changes: [] as string[],
    sourceHashes: sourceHashes(root) };
  if (snapshot.unknownVersion) return { ...base, blocked: true, reason: "UNKNOWN_SPEC_VERSION" };
  const reason = blockingReason(snapshot);
  if (reason !== null) return { ...base, blocked: true, reason };
  if (!snapshot.legacy) return { ...base, needed: false, reason: "NO_MIGRATION_NEEDED" };
  if (snapshot.project === null) return { ...base, blocked: true, reason: "MISSING_PROJECT" };
  return { ...base, changes: CHANGES };
}

/** 迁移前置检查：计划可用、源文件未被改动、`.c01` 不是链接。 */
function preflight(root: string, plan: MigrationPlan): string | null {
  if (plan.blocked || !plan.needed || plan.project === null) return plan.reason ?? "MIGRATION_NOT_APPLICABLE";
  const current = sourceHashes(root);
  for (const name of NAMES) {
    if (current[name] !== plan.sourceHashes[name]) return "STALE_PLAN";
  }
  try {
    resolveChecked(root, [".c01", "project.json"]);
  } catch {
    return "SCOPE_DENIED";
  }
  return null;
}

/** 备份原件；已有同请求备份时核对 hash，一致则复用，不一致拒绝覆盖。 */
function backupOriginals(root: string, plan: MigrationPlan, migrationId: string): Record<string, string> {
  const ref = `${BACKUP_ROOT}/${migrationId}`;
  ensureDirectory(root, ref);
  const hashes: Record<string, string> = {};
  for (const name of NAMES) {
    const original = join(root, ".c01", name);
    if (!existsSync(original)) continue;
    const backup = join(root, ref, name);
    if (existsSync(backup)) {
      const existing = sha256Text(readFileSync(backup, "utf8"));
      if (existing !== plan.sourceHashes[name]) throw new Error("CONFLICT_REQUEST");
      hashes[name] = existing;
      continue;
    }
    copyFileSync(original, backup);
    hashes[name] = sha256Text(readFileSync(backup, "utf8"));
  }
  return hashes;
}

/** 写三份临时文件并返回其 hash；同一请求重试时覆盖本操作自己的临时文件。 */
function writeTemporaries(root: string, plan: MigrationPlan, migrationId: string): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const name of NAMES) {
    const target = join(root, ".c01", name);
    const temporary = `${target}.${migrationId}.tmp`;
    if (existsSync(temporary)) unlinkSync(temporary);
    const content = JSON.stringify({ specVersion: 2, ...(name === "project.json"
      ? { projectId: plan.project?.projectId, name: plan.project?.name, createdAt: plan.project?.createdAt }
      : name === "roles.json" ? { roles: plan.roles } : { nodes: plan.nodes }) }, null, 2) + "\n";
    writeFileSync(temporary, content, { encoding: "utf8", flag: "wx" });
    hashes[name] = sha256Text(content);
  }
  return hashes;
}

/** 用备份恢复本操作已替换的文件；只恢复当前仍是本操作新内容的文件，保留用户之后改动。 */
function rollback(root: string, migrationId: string, applied: readonly string[], targets: Record<string, string>): boolean {
  let restored = true;
  for (const name of applied) {
    try {
      const target = join(root, ".c01", name);
      const current = sha256Text(readFileSync(target, "utf8"));
      if (current !== targets[name]) { restored = false; continue; }
      copyFileSync(join(root, BACKUP_ROOT, migrationId, name), target);
    } catch {
      restored = false;
    }
  }
  return restored;
}

/** 执行实际写入：备份、临时文件与逐个替换；返回 hash 与已替换清单。 */
function runWrites(root: string, plan: MigrationPlan, migrationId: string): { hashes: Record<string, string>; targets: Record<string, string>; applied: string[] } {
  const hashes = backupOriginals(root, plan, migrationId);
  const targets = writeTemporaries(root, plan, migrationId);
  const applied: string[] = [];
  for (const name of NAMES) {
    renameSync(join(root, ".c01", `${name}.${migrationId}.tmp`), join(root, ".c01", name));
    applied.push(name);
  }
  return { hashes, targets, applied };
}

/** 回读校验与失败补偿；成功返回结果，失败按备份恢复本操作写入的文件。 */
function verifyMigration(root: string, migrationId: string,
  run: { hashes: Record<string, string>; targets: Record<string, string>; applied: string[] }): MigrationResult {
  const check = readDotC01(root);
  const ok = !check.legacy && !check.unknownVersion && check.issues.length === 0 && check.specVersion === 2;
  if (ok) return { ok: true, backupRef: `${BACKUP_ROOT}/${migrationId}`, hashes: run.hashes, issues: [] };
  const restored = rollback(root, migrationId, run.applied, run.targets);
  return { ok: false, error: restored ? "MIGRATION_VERIFY_FAILED" : "MIGRATION_ROLLBACK_INCOMPLETE" };
}

/** 在隔离副本上执行迁移：重核源 hash → 备份 → 临时写 → 逐个替换 → 回读校验；失败按备份恢复。 */
export function applyDotC01Migration(root: string, plan: MigrationPlan, migrationId: string): MigrationResult {
  const blocked = preflight(root, plan);
  if (blocked !== null || plan.project === null) return { ok: false, error: blocked ?? "MIGRATION_NOT_APPLICABLE" };
  try {
    return verifyMigration(root, migrationId, runWrites(root, plan, migrationId));
  } catch (error) {
    return { ok: false, error: error instanceof Error && error.message === "CONFLICT_REQUEST" ? "CONFLICT_REQUEST" : "MIGRATION_FAILED" };
  }
}
/** 迁移前为数据库做可核对备份；返回文件路径与 SHA-256，供重开核对与证据登记。 */
export async function backupMigrationDatabase(database: ServiceDatabase, root: string, migrationId: string):
  Promise<{ readonly path: string; readonly sha256: string }> {
  const directory = ensureDirectory(root, `${BACKUP_ROOT}/${migrationId}`);
  const path = join(directory, "db.sqlite");
  await database.backup(path);
  const sha256 = createHash("sha256").update(readFileSync(path)).digest("hex");
  return { path, sha256 };
}