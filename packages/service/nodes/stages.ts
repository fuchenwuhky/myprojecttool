/**
 * @file stages.ts
 * @description 节点对应的库内计划阶段事实：一次批量读出本项目全部阶段行及其计划版本与任务归属，
 *  供工序图按真实阶段分列、只在同一计划版本内按 ordinal 相邻连线；只读，不写库，不改节点登记字段。
 */
import type { ServiceDatabase } from "../storage/database.js";

/** 节点阶段事实：节点编号即阶段行编号，另带所属任务、任务名、计划版本与同版本内顺序。 */
export interface NodeStageFact {
  readonly nodeId: string;
  readonly taskId: string;
  readonly taskName: string;
  readonly revisionId: string;
  readonly revisionNumber: number;
  readonly ordinal: number;
  readonly name: string;
}

/** 阶段事实的数据库行形状。 */
interface StageFactRow {
  readonly node_id: string;
  readonly task_id: string;
  readonly task_name: string;
  readonly revision_id: string;
  readonly revision_number: number;
  readonly ordinal: number;
  readonly name: string;
}

/** 阶段事实的查询语句：按项目过滤，一次取全，不做逐节点查询；任务名取自同一批 JOIN。 */
const STAGE_FACT_SQL = "SELECT s.id AS node_id, r.task_id AS task_id, t.name AS task_name,"
  + " s.plan_revision_id AS revision_id, r.revision_number AS revision_number,"
  + " s.ordinal AS ordinal, s.name AS name FROM plan_stage s"
  + " JOIN plan_revision r ON r.id = s.plan_revision_id JOIN task t ON t.id = r.task_id"
  + " WHERE t.project_id = ? ORDER BY r.task_id, s.plan_revision_id, s.ordinal";

/** 一次读取本项目全部计划阶段事实；数量按阶段行计，与节点数无关，也不扩大权限。 */
export function readStageFacts(database: ServiceDatabase, projectId: string): readonly NodeStageFact[] {
  return database.all<StageFactRow>(STAGE_FACT_SQL, [projectId])
    .map(/** 逐行映射为共用阶段事实。 */ (row) => ({ nodeId: row.node_id, taskId: row.task_id,
      taskName: row.task_name, revisionId: row.revision_id, revisionNumber: row.revision_number,
      ordinal: row.ordinal, name: row.name }));
}
