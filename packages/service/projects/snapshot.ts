import { LIST_MAX_LIMIT } from "../../contracts/observation/audit.js";
import type { ProjectSnapshot } from "../../contracts/project/project.js";
import type { ServiceDatabase } from "../storage/database.js";
import { listCycles, readSingleProject, toProject } from "./project.js";
import { listTasks } from "./tasks/task.js";

/** 组装重开后可核对的项目关系：项目、周期与任务一次读回，任务条数按列表上限限定。 */
export function readProjectSnapshot(database: ServiceDatabase): ProjectSnapshot {
  const project = readSingleProject(database);
  return { project: toProject(project), cycles: listCycles(database, project.id),
    tasks: listTasks(database, project.id, LIST_MAX_LIMIT, null).items };
}
