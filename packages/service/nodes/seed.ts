/**
 * @file seed.ts
 * @description 从数据库中的计划阶段生成 `.c01/nodes.json`：只在节点为空时生成，
 *  节点 id 直接复用阶段 id、名称复用阶段名，状态为“待开始”，不编造归属。
 */
import { fail } from "../../contracts/common/result.js";
import { join } from "node:path";
import type { ServiceDatabase } from "../storage/database.js";
import { readDotC01, writeNodes, type NodeEntry } from "../dotc01/spec.js";

/** 生成结果：写入数量或被跳过的原因。 */
export interface SeedResult {
  readonly written: number;
  readonly skipped: boolean;
  readonly reason: string;
}

/** 取项目最新计划版本的阶段；没有计划返回空数组。 */
function latestStages(database: ServiceDatabase, projectId: string): readonly { id: string; name: string }[] {
  const revision = database.get<{ id: string }>(
    "SELECT pr.id FROM plan_revision pr JOIN task t ON t.id = pr.task_id"
    + " WHERE t.project_id = ? ORDER BY pr.created_at DESC LIMIT 1", [projectId]);
  if (!revision) return [];
  return database.all<{ id: string; name: string }>(
    "SELECT id, name FROM plan_stage WHERE plan_revision_id = ? ORDER BY ordinal", [revision.id]);
}

/** 读取并严格校验现有 `.c01`；未知版本、旧格式、半初始化与坏字段一律拒绝写入。 */
function readSafeSpec(root: string): ReturnType<typeof readDotC01> {
  const snapshot = readDotC01(root);
  if (snapshot.unknownVersion) fail("UNSUPPORTED_VERSION");
  if (snapshot.legacy || snapshot.project === null) fail("CONFLICT_VERSION");
  if (snapshot.issues.length > 0) fail("CONFLICT_VERSION");
  return snapshot;
}
/** 从计划阶段生成节点；已有节点或没有计划时不写文件。 */
export function seedNodesFromPlan(database: ServiceDatabase, projectId: string, root: string): SeedResult {
  const spec = readSafeSpec(root);
  if (spec.nodes.length > 0) return { written: 0, skipped: true, reason: "已有节点，未覆盖" };
  const stages = latestStages(database, projectId);
  if (stages.length === 0) return { written: 0, skipped: true, reason: '该项目还没有计划阶段' };
  const now = new Date().toISOString();
  const nodes: NodeEntry[] = stages.map(/** 阶段转节点。 */ (stage) => ({
    id: stage.id, name: stage.name, status: '待开始', ownerRoleId: null, updatedAt: now
  }));
  const result = writeNodes(root, nodes);
  if (!result.ok) return { written: 0, skipped: true, reason: '写入失败' };
  const snapshot = readDotC01(root);
  return { written: snapshot.nodes.length, skipped: false, reason: '已生成' };
}
