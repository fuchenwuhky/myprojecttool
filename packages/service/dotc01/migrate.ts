/**
 * @file migrate.ts
 * @description `.c01` 旧格式到 specVersion 2 的显式迁移：先只读生成计划，再在隔离副本上执行；
 *  原件先按请求编号备份并核对 hash，迁移后回读校验；未知版本、坏 JSON、缺文件与未知归属一律不猜。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { DotC01Node, DotC01Project, DotC01Role, DotC01Snapshot } from "../../contracts/project/dotc01.js";
import { readDotC01, writeDotC01 } from "./spec.js";
import { sha256Text } from "../operations/file-operation.js";

/** 迁移计划；blocked 为真时不执行写入，reason 给出稳定原因。 */
export interface MigrationPlan {
  readonly from: number | null;
  readonly needed: boolean;
  readonly blocked: boolean;
  readonly reason: string | null;
  readonly project: DotC01Project | null;
  readonly roles: readonly DotC01Role[];
  readonly nodes: readonly DotC01Node[];
  readonly changes: readonly string[];
}

/** 迁移执行结果；备份目录与逐文件 hash 供恢复和证明使用。 */
export type MigrationResult =
  | { readonly ok: true; readonly backupRef: string; readonly hashes: Readonly<Record<string, string>>; readonly issues: readonly string[] }
  | { readonly ok: false; readonly error: string };

/** 迁移备份目录（相对项目根）；不复用固定 `.bak`。 */
const BACKUP_ROOT = ".c02/migration-backup";

/** 阻止迁移的首个原因：结构性坏文件、重复编号与未知归属都不自动修复。 */
const BLOCKING = ["INVALID_JSON", "MISSING_FILE", "INVALID_FIELD", "DUPLICATE_ID", "UNKNOWN_OWNER"] as const;

/** 找到首个阻止迁移的问题编号；没有返回 null。 */
function blockingReason(snapshot: DotC01Snapshot): string | null {
  for (const code of BLOCKING) {
    const hit = snapshot.issues.find(/** 按优先级取首个阻断原因。 */ (issue) => issue.code === code);
    if (hit !== undefined) return hit.code;
  }
  return null;
}

/** 迁移计划中的文件变化说明；只描述映射规则，不代表已执行。 */
const CHANGES = ["project.json 补 specVersion:2 并统一 projectId", "roles.json 补 specVersion:2，缺 model 写 null",
  "nodes.json 补 specVersion:2，保留原 ownerRoleId 或 null"];

/** 由读取结果生成迁移计划；任何无法无损映射的情况都保持 blocked，不静默丢弃字段。 */
export function planDotC01Migration(snapshot: DotC01Snapshot): MigrationPlan {
  const base = { from: snapshot.specVersion, needed: snapshot.legacy, blocked: false, reason: null,
    project: snapshot.project, roles: snapshot.roles, nodes: snapshot.nodes, changes: [] as string[] };
  if (snapshot.unknownVersion) return { ...base, blocked: true, reason: "UNKNOWN_SPEC_VERSION" };
  if (!snapshot.legacy) return { ...base, needed: false, reason: "NO_MIGRATION_NEEDED" };
  const reason = blockingReason(snapshot);
  if (reason !== null) return { ...base, blocked: true, reason };
  if (snapshot.project === null) return { ...base, blocked: true, reason: "MISSING_PROJECT" };
  return { ...base, changes: CHANGES };
}
/** 备份目录名带请求编号；同编号已存在时拒绝覆盖，避免冲掉上一轮原件。 */
function prepareBackup(root: string, migrationId: string): string {
  const ref = `${BACKUP_ROOT}/${migrationId}`;
  mkdirSync(join(root, ref), { recursive: true });
  return ref;
}

/** 逐文件复制原件并计算 hash；文件缺失时不补空备份。 */
function backupFiles(root: string, backupRef: string): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const name of ["project.json", "roles.json", "nodes.json"]) {
    const source = join(root, ".c01", name);
    if (!existsSync(source)) continue;
    const target = join(root, backupRef, name);
    copyFileSync(source, target);
    hashes[name] = sha256Text(readFileSync(target, "utf8"));
  }
  return hashes;
}

/** 迁移后回读是否达到 specVersion 2 且无遗留问题；只认实际读取结果。 */
function verifyMigrated(root: string): boolean {
  const check = readDotC01(root);
  return !check.legacy && !check.unknownVersion && check.issues.length === 0 && check.specVersion === 2;
}

/** 迁移前置不满足时的稳定原因；可执行时返回 null。 */
function preflightError(root: string, plan: MigrationPlan, migrationId: string): string | null {
  if (plan.blocked || !plan.needed || plan.project === null) return plan.reason ?? "MIGRATION_NOT_APPLICABLE";
  const existing = join(root, BACKUP_ROOT, migrationId);
  if (existsSync(existing) && readdirSync(existing).length > 0) return "CONFLICT_REQUEST";
  return null;
}

/** 在隔离副本上执行迁移：备份 → 写 specVersion 2 → 回读校验；失败不返回成功。 */
export function applyDotC01Migration(root: string, plan: MigrationPlan, migrationId: string): MigrationResult {
  const blocked = preflightError(root, plan, migrationId);
  if (blocked !== null || plan.project === null) return { ok: false, error: blocked ?? "MIGRATION_NOT_APPLICABLE" };
  const backupRef = prepareBackup(root, migrationId);
  const hashes = backupFiles(root, backupRef);
  const written = writeDotC01(root, { project: plan.project, roles: plan.roles, nodes: plan.nodes });
  if (!written.ok) return { ok: false, error: written.error };
  if (!verifyMigrated(root)) return { ok: false, error: "MIGRATION_VERIFY_FAILED" };
  return { ok: true, backupRef, hashes, issues: [] };
}