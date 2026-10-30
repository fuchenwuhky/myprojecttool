/**
 * @file status.ts
 * @description 工序树与详情的同源状态：节点条目附上本项目同口径的施工、验收与身份核对计数；
 *  只读查询，不写库，不改变节点自身的登记字段。
 */
import type { NodeStatus } from "../../contracts/report/status.js";
import { nodeStatusOf } from "../review/status.js";
import type { ServiceDatabase } from "../storage/database.js";
import { readProjectDependencies, type TaskDependencyFact } from "./dependencies.js";
import { readStageFacts, type NodeStageFact } from "./stages.js";
import { readNodeDetail, readNodeTree, type NodeDetail, type TreeNode } from "./tree.js";

/** 带状态的树条目；登记字段原样保留。 */
export interface TreeNodeStatus extends TreeNode {
  readonly work: NodeStatus;
}

/** 带状态的节点详情；节点字段不变，另附同一套状态。 */
export interface NodeDetailStatus extends Omit<NodeDetail, "node"> {
  readonly node: TreeNodeStatus;
}

/** 给树条目逐项补上状态；状态只来自库内开工、交付与生效验收。 */
export function withTreeStatus(database: ServiceDatabase, projectId: string,
  nodes: readonly TreeNode[]): readonly TreeNodeStatus[] {
  return nodes.map(/** 逐个节点补齐状态。 */ (node) => ({ ...node, work: nodeStatusOf(database, projectId, node.id) }));
}

/** 读取整棵树并附状态、库内阶段事实与任务依赖；`.c01` 的问题清单原样返回，两者都一次批量取。 */
export function treeWithStatus(database: ServiceDatabase, projectId: string, root: string):
{ nodes: readonly TreeNodeStatus[]; issues: readonly string[]; stages: readonly NodeStageFact[];
  dependencies: readonly TaskDependencyFact[] } {
  const tree = readNodeTree(root);
  return { nodes: withTreeStatus(database, projectId, tree.nodes), issues: tree.issues,
    stages: readStageFacts(database, projectId),
    dependencies: readProjectDependencies(database, projectId) };
}

/** 读取单节点详情并附状态；节点不存在返回 null。 */
export function detailWithStatus(database: ServiceDatabase, projectId: string, root: string,
  nodeId: string): NodeDetailStatus | null {
  const detail = readNodeDetail(root, nodeId);
  if (detail === null) return null;
  return { ...detail, node: { ...detail.node, work: nodeStatusOf(database, projectId, detail.node.id) } };
}
