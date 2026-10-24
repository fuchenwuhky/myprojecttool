/**
 * @file scan.ts
 * @description 项目根内规范扫描：只检查 `.c01` 三文件与
 *  `plans/handoff/delivery/acceptance/evidence/<节点编号>/` 的对应关系，不越出项目根、不做全盘扫描。
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readDotC01 } from "./spec.js";

/** 扫描结果：可读问题清单；待核对入列由调用方按 issues 落库。 */
export interface ScanResult {
  readonly root: string;
  readonly issues: readonly string[];
  readonly nodeCount: number;
}

/** 目录下子目录名（缺失返回空数组）。 */
function subdirectories(path: string): readonly string[] {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter(/** 只取目录。 */ (entry) => entry.isDirectory())
    .map(/** 取名字。 */ (entry) => entry.name);
}

/** 检查 nodes.json 中每个节点是否有对应证据目录；缺少即记问题。 */
function checkEvidence(root: string, nodeIds: readonly string[]): readonly string[] {
  const evidenceRoot = join(root, "evidence");
  const present = new Set(subdirectories(evidenceRoot));
  return nodeIds
    .filter(/** 只找缺失证据目录的节点。 */ (id) => !present.has(id))
    .map(/** 生成缺失说明。 */ (id) => `节点 ${id} 缺少 evidence 目录`);
}

/** 扫描项目根：先校验 `.c01`，再核对节点与证据目录的一致性。 */
export function scanProject(root: string): ScanResult {
  const snapshot = readDotC01(root);
  const issues = snapshot.issues.map(/** 转成可读问题文本，保留文件与稳定原因。 */ (issue) => `${issue.file}: ${issue.detail}`);
  const nodeIds = snapshot.nodes.map(/** 取节点编号。 */ (node) => node.id);
  issues.push(...checkEvidence(root, nodeIds));
  return { root, issues, nodeCount: nodeIds.length };
}
