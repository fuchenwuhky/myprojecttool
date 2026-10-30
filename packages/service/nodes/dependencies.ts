/**
 * @file dependencies.ts
 * @description 任务级依赖事实：一次批量读出本项目库里现成的 `task_dependency` 行，
 *  供工序图在任务首末阶段之间画分合线；只读，不写库，不新建依赖表或字段。
 */
import type { ServiceDatabase } from "../storage/database.js";

/** 任务依赖事实：当前任务依赖哪个任务，方向为「taskId 依赖 dependsOnTaskId」。 */
export interface TaskDependencyFact {
  readonly taskId: string;
  readonly dependsOnTaskId: string;
}

/** 依赖事实的数据库行形状。 */
interface DependencyRow {
  readonly task_id: string;
  readonly depends_on_task_id: string;
}

/** 依赖事实的查询语句：按项目过滤，一次取全，不做逐任务查询。 */
const DEPENDENCY_SQL = "SELECT d.task_id AS task_id, d.depends_on_task_id AS depends_on_task_id"
  + " FROM task_dependency d JOIN task t ON t.id = d.task_id"
  + " WHERE t.project_id = ? ORDER BY d.task_id, d.depends_on_task_id";

/** 一次读取本项目全部任务依赖事实；数量按依赖行计，与任务数、节点数无关。 */
export function readProjectDependencies(database: ServiceDatabase, projectId: string):
readonly TaskDependencyFact[] {
  return database.all<DependencyRow>(DEPENDENCY_SQL, [projectId])
    .map(/** 逐行映射为共用依赖事实。 */ (row) => ({ taskId: row.task_id,
      dependsOnTaskId: row.depends_on_task_id }));
}
