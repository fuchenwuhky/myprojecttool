/**
 * @file scan.ts
 * @description 项目根内规范扫描：只检查 `.c01` 三文件与
 *  `plans/handoff/delivery/acceptance/evidence/<节点编号>/` 的对应关系，不越出项目根、不做全盘扫描。
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { readDotC01 } from "./spec.js";

/** 一条逐项检查结果；供扫描账本记录类别，不携带文档正文。 */
export interface ProjectCheck {
  readonly itemRef: string;
  readonly label: string;
  readonly category: "succeeded" | "rejected" | "missing";
  readonly reason: string | null;
}

/** 扫描结果：可读问题清单与逐项检查；待核对入列由调用方按 issues 落库。 */
export interface ScanResult {
  readonly root: string;
  readonly issues: readonly string[];
  readonly nodeCount: number;
  readonly checks: readonly ProjectCheck[];
}

/** 目录下子目录名（缺失返回空数组）。 */
function subdirectories(path: string): readonly string[] {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter(/** 只取目录。 */ (entry) => entry.isDirectory())
    .map(/** 取名字。 */ (entry) => entry.name);
}

/** 检查 nodes.json 中每个节点是否有对应证据目录；缺少即记问题和缺失项。 */
function checkEvidence(root: string, nodeIds: readonly string[]): { issues: string[]; checks: ProjectCheck[] } {
  const evidenceRoot = join(root, "evidence");
  const present = new Set(subdirectories(evidenceRoot));
  const issues: string[] = [];
  const checks: ProjectCheck[] = [];
  for (const id of nodeIds) {
    const found = present.has(id);
    if (!found) issues.push(`节点 ${id} 缺少 evidence 目录`);
    checks.push({ itemRef: `evidence:${id}`, label: `证据目录 ${id}`,
      category: found ? "succeeded" : "missing", reason: found ? null : "EVIDENCE_DIRECTORY_MISSING" });
  }
  return { issues, checks };
}

/** 把 `.c01` 规范问题转成拒绝项；标签只含文件名与稳定原因。 */
function specChecks(snapshot: ReturnType<typeof readDotC01>): ProjectCheck[] {
  return snapshot.issues.map(/** 逐条转成拒绝项。 */ (issue) => ({ itemRef: `spec:${issue.file}:${issue.detail}`,
    label: `${issue.file}: ${issue.detail}`, category: "rejected" as const, reason: "SPEC_ISSUE" }));
}

/** 扫描项目根：先校验 `.c01`，再核对节点与证据目录的一致性。 */
export function scanProject(root: string): ScanResult {
  const snapshot = readDotC01(root);
  const issues = snapshot.issues.map(/** 转成可读问题文本，保留文件与稳定原因。 */ (issue) => `${issue.file}: ${issue.detail}`);
  const nodeIds = snapshot.nodes.map(/** 取节点编号。 */ (node) => node.id);
  const evidence = checkEvidence(root, nodeIds);
  issues.push(...evidence.issues);
  return { root, issues, nodeCount: nodeIds.length, checks: [...specChecks(snapshot), ...evidence.checks] };
}
