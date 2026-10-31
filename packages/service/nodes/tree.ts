/**
 * @file tree.ts
 * @description 节点树与详情：以项目根 `.c01/nodes.json` 为数据源，附证据目录存在性与文件清单；
 *  只读项目根，不越界；节点不存在按未找到拒绝。详情的问题只保留该节点自己的条目，
 *  项目级 `.c01` 问题仍由 `node.tree.issues` 返回，不复制给每个节点。
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { DotC01Issue, DotC01Node } from "../../contracts/project/dotc01.js";
import { readDotC01 } from "../dotc01/spec.js";

/** 节点树条目：登记字段 + 证据是否齐全。 */
export interface TreeNode {
  readonly id: string;
  readonly name: string;
  readonly status: string;
  readonly ownerRoleId: string | null;
  readonly updatedAt: string;
  readonly hasEvidence: boolean;
}

/** 节点详情：节点本身 + 证据文件清单 + 该节点自己的问题。 */
export interface NodeDetail {
  readonly node: TreeNode;
  readonly evidenceFiles: readonly string[];
  readonly issues: readonly string[];
}

/** 证据目录内文件名；目录缺失返回空数组。 */
function evidenceFiles(root: string, nodeId: string): readonly string[] {
  const directory = join(root, "evidence", nodeId);
  if (!existsSync(directory)) return [];
  try {
    return readdirSync(directory, { withFileTypes: true }).filter(/** 只列文件。 */ (entry) => entry.isFile())
      .map(/** 取文件名。 */ (entry) => entry.name);
  } catch {
    return [];
  }
}

/** 把节点登记字段映射成树条目，并查证据目录。 */
function toTreeNode(root: string, node: DotC01Node): TreeNode {
  return { id: node.id, name: node.name, status: node.status, ownerRoleId: node.ownerRoleId,
    updatedAt: node.updatedAt, hasEvidence: evidenceFiles(root, node.id).length > 0 };
}

/** 一条 `.c01` 问题的展示文字；只含文件与稳定说明，不含正文。 */
function issueText(issue: DotC01Issue): string {
  return `${issue.file}: ${issue.detail}`;
}

/** 判断问题是否属于该节点：只认 nodes.json 里能点名的归属或重复编号问题。 */
function isNodeIssue(issue: DotC01Issue, nodeId: string): boolean {
  if (issue.file !== "nodes.json") return false;
  if (issue.code === "UNKNOWN_OWNER") return issue.detail.startsWith(`节点 ${nodeId} `);
  if (issue.code === "DUPLICATE_ID") return issue.detail === `编号重复：${nodeId}`;
  return false;
}

/** 读取节点树；`.c01` 缺失或不合规时返回空树与问题清单。 */
export function readNodeTree(root: string): { nodes: readonly TreeNode[]; issues: readonly string[] } {
  const snapshot = readDotC01(root);
  return { nodes: snapshot.nodes.map(/** 组装树条目。 */ (node) => toTreeNode(root, node)),
    issues: snapshot.issues.map(issueText) };
}

/** 读取单节点详情；找不到返回 null；issues 只含该节点自己的问题。 */
export function readNodeDetail(root: string, nodeId: string): NodeDetail | null {
  const snapshot = readDotC01(root);
  const node = snapshot.nodes.find(/** 定位目标节点。 */ (item) => item.id === nodeId);
  if (node === undefined) return null;
  return { node: toTreeNode(root, node), evidenceFiles: evidenceFiles(root, nodeId),
    issues: snapshot.issues.filter(/** 只保留该节点的问题。 */ (issue) => isNodeIssue(issue, nodeId)).map(issueText) };
}
