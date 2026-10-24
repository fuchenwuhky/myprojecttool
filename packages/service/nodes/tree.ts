/**
 * @file tree.ts
 * @description 节点树与详情：以项目根 `.c01/nodes.json` 为数据源，附证据目录存在性与文件清单；
 *  只读项目根，不越界；节点不存在按未找到拒绝。
 */
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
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

/** 节点详情：节点本身 + 证据文件清单 + `.c01` 问题。 */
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

/** 读取节点树；`.c01` 缺失或不合规时返回空树与问题清单。 */
export function readNodeTree(root: string): { nodes: readonly TreeNode[]; issues: readonly string[] } {
  const snapshot = readDotC01(root);
  const nodes = snapshot.nodes.map(/** 组装树条目。 */ (node) => ({
    id: node.id, name: node.name, status: node.status, ownerRoleId: node.ownerRoleId,
    updatedAt: node.updatedAt, hasEvidence: evidenceFiles(root, node.id).length > 0
  }));
  return { nodes, issues: snapshot.issues.map(/** 转成可读问题文本。 */ (issue) => `${issue.file}: ${issue.detail}`) };
}

/** 读取单节点详情；找不到返回 null。 */
export function readNodeDetail(root: string, nodeId: string): NodeDetail | null {
  const { nodes, issues } = readNodeTree(root);
  const node = nodes.find(/** 定位目标节点。 */ (item) => item.id === nodeId);
  if (node === undefined) return null;
  return { node, evidenceFiles: evidenceFiles(root, nodeId), issues };
}
