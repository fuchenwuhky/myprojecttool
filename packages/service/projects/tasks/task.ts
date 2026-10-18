import { randomUUID } from "node:crypto";
import type { RequestEnvelope } from "../../../contracts/common/protocol.js";
import { fail } from "../../../contracts/common/result.js";
import { optionalText, requireEnum, requireText, requireTextList } from "../../../contracts/common/validate.js";
import { TASK_TYPES, type Task, type TaskPage, type TaskType } from "../../../contracts/project/project.js";
import { recordChange } from "../../audit/audit.js";
import type { CycleRow, TaskRow } from "../../permissions/rows.js";
import { requireProject, requireTask } from "../../permissions/scope.js";
import type { ServiceDatabase } from "../../storage/database.js";
import { readKeyedPage } from "../../storage/paging.js";
import type { OperationOutcome } from "../../operations/result.js";

/** 单个任务的依赖条目上限；超过按规模超限拒绝，不静默截断。 */
const DEPENDENCY_MAX = 50;

/** 读取任务的全部依赖编号，按编号排序返回。 */
export function readDependencies(database: ServiceDatabase, taskId: string): string[] {
  return database.all<{ depends_on_task_id: string }>(
    "SELECT depends_on_task_id FROM task_dependency WHERE task_id = ? ORDER BY depends_on_task_id", [taskId])
    .map(/** 只取依赖编号，不返回其他列。 */ (row) => row.depends_on_task_id);
}

/** 把存储行映射成共用任务类型，并附上实际登记的依赖。 */
export function toTask(database: ServiceDatabase, row: TaskRow): Task {
  return { id: row.id, projectId: row.project_id, cycleId: row.cycle_id, name: row.name,
    taskType: row.task_type as TaskType, scope: row.scope, dependsOnTaskIds: readDependencies(database, row.id),
    createdAt: row.created_at, revision: row.revision };
}

/** 列出项目下的任务，按登记顺序返回一页；条数与游标由调用方限定，多读一条只用于判断下一页。 */
export function listTasks(database: ServiceDatabase, projectId: string, limit: number, cursor: string | null): TaskPage {
  const page = readKeyedPage<TaskRow>(database, { table: "task", where: "project_id = ?", params: [projectId], limit,
    cursor, order: "asc", timeColumn: "created_at" });
  return { items: page.items.map(/** 逐项映射并读取各自依赖。 */ (row) => toTask(database, row)),
    nextCursor: page.nextCursor };
}

/** 收集项目的依赖图并叠加本次待保存任务的新边，供循环检查使用。 */
function dependencyGraph(database: ServiceDatabase, projectId: string, taskId: string, dependsOn: readonly string[]): Map<string, string[]> {
  const graph = new Map<string, string[]>();
  for (const row of database.all<TaskRow>("SELECT * FROM task WHERE project_id = ?", [projectId])) {
    graph.set(row.id, readDependencies(database, row.id));
  }
  graph.set(taskId, [...dependsOn]);
  return graph;
}

/** 沿依赖方向深度优先检查；发现回到起点即判定循环依赖并拒绝。 */
function assertAcyclic(graph: ReadonlyMap<string, readonly string[]>, start: string): void {
  const pending = [...(graph.get(start) ?? [])];
  const seen = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop() as string;
    if (current === start) fail("INVALID_INPUT");
    if (seen.has(current)) continue;
    seen.add(current);
    pending.push(...(graph.get(current) ?? []));
  }
}

/** 校验依赖输入：全部属于同一项目、不含自身、且不构成循环。 */
function readDependencyInput(database: ServiceDatabase, projectId: string, taskId: string, value: unknown): string[] {
  const dependsOn = requireTextList(value, DEPENDENCY_MAX, 64);
  if (dependsOn.includes(taskId)) fail("INVALID_INPUT");
  for (const dependencyId of dependsOn) requireTask(database, projectId, dependencyId);
  assertAcyclic(dependencyGraph(database, projectId, taskId, dependsOn), taskId);
  return dependsOn;
}

/** 读取属于项目的周期；不存在按未找到拒绝，跨项目按范围拒绝。 */
function requireCycle(database: ServiceDatabase, projectId: string, cycleId: string): CycleRow {
  const cycle = database.get<CycleRow>("SELECT * FROM cycle WHERE id = ?", [cycleId]);
  if (!cycle) fail("NOT_FOUND");
  if (cycle.project_id !== projectId) fail("SCOPE_DENIED");
  return cycle;
}

/** 解析待保存任务：新建时修订预期必须为 0，修改时核验归属与当前修订。 */
function resolveTaskTarget(database: ServiceDatabase, projectId: string, requestedId: string | null, expected: number): TaskRow | undefined {
  if (requestedId === null) {
    if (expected !== 0) fail("CONFLICT_VERSION");
    return undefined;
  }
  const row = requireTask(database, projectId, requestedId);
  if (row.revision !== expected) fail("CONFLICT_VERSION");
  return row;
}

/** 保存任务；新建时修订预期必须为 0，修改时按修订核对，依赖变化整体替换。 */
export function saveTask(database: ServiceDatabase, request: RequestEnvelope, entry: string): OperationOutcome<Task> {
  const projectId = requireText(request.params.projectId, 64);
  requireProject(database, projectId);
  const cycleId = requireText(request.params.cycleId, 64);
  requireCycle(database, projectId, cycleId);
  const name = requireText(request.params.name, 200);
  const taskType = requireEnum(request.params.taskType, TASK_TYPES);
  const scope = requireText(request.params.scope, 300);
  const expected = request.expectedRevision ?? 0;
  const current = resolveTaskTarget(database, projectId, optionalText(request.params.taskId, 64), expected);
  const taskId = current === undefined ? randomUUID() : current.id;
  const dependsOn = readDependencyInput(database, projectId, taskId, request.params.dependsOnTaskIds);
  const revision = expected + 1;
  if (current === undefined) {
    database.run(`INSERT INTO task (id, project_id, cycle_id, name, task_type, scope, created_at, revision)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [taskId, projectId, cycleId, name, taskType, scope, new Date().toISOString(), revision]);
  } else {
    database.run("UPDATE task SET cycle_id = ?, name = ?, task_type = ?, scope = ?, revision = ? WHERE id = ?",
      [cycleId, name, taskType, scope, revision, taskId]);
    database.run("DELETE FROM task_dependency WHERE task_id = ?", [taskId]);
  }
  for (const dependencyId of dependsOn) {
    database.run("INSERT INTO task_dependency (task_id, depends_on_task_id) VALUES (?, ?)", [taskId, dependencyId]);
  }
  recordChange(database, { projectId, entry, action: "task.save", objectType: "task", objectId: taskId,
    fromRevision: current?.revision ?? null, toRevision: revision, result: "succeeded", reason: null });
  const saved = database.get<TaskRow>("SELECT * FROM task WHERE id = ?", [taskId]);
  if (!saved) fail("STORAGE_UNAVAILABLE");
  return { objectId: taskId, revision, data: toTask(database, saved) };
}
