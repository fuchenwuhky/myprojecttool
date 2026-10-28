import type { CursorPage } from "../common/paging/cursor.js";
/** 角色；稳定编号与显示名分开，改名不改写历史，停用只禁止建立新任职。 */
export interface Role {
  readonly id: string;
  readonly projectId: string;
  readonly name: string;
  readonly description: string;
  readonly enabled: boolean;
  readonly createdAt: string;
  readonly revision: number;
}

/** 执行者；工具、模型与环境分别登记，都是登记信息，不代表工具已接通。 */
export interface Actor {
  readonly id: string;
  readonly projectId: string;
  readonly displayName: string;
  readonly tool: string;
  readonly model: string;
  readonly environment: string;
  readonly createdAt: string;
  readonly revision: number;
}

/** 任职；范围与起止时间明确，结束后不再写当前业务归属。 */
export interface Assignment {
  readonly id: string;
  readonly projectId: string;
  readonly taskId: string;
  readonly roleId: string;
  readonly actorId: string;
  readonly scope: string;
  readonly grantedBasis: string;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly endedAt: string | null;
  readonly endReason: string | null;
  readonly predecessorId: string | null;
  readonly createdAt: string;
  readonly revision: number;
}

/** 执行者资料；带 id 表示引用已有执行者，不带 id 表示本次新登记。 */
export interface ActorInput {
  readonly id: string | null;
  readonly displayName: string;
  readonly tool: string;
  readonly model: string;
  readonly environment: string;
}

export interface AssignmentSaveInput {
  readonly projectId: string;
  readonly taskId: string;
  readonly roleId: string;
  readonly actor: ActorInput;
  readonly scope: string;
  readonly grantedBasis: string;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly predecessorId: string | null;
}

export interface AssignmentEndInput {
  readonly assignmentId: string;
  readonly endedAt: string;
  readonly reason: string;
}

export interface AssignmentView {
  readonly assignment: Assignment;
  readonly role: Role;
  readonly actor: Actor;
}

/** 任职是否在给定时刻有效；结束或未开始的任职不产生当前业务归属。 */
export function isAssignmentEffective(assignment: Assignment, at: string): boolean {
  const effectiveEnd = assignment.endedAt ?? assignment.endsAt;
  return assignment.startsAt <= at && (effectiveEnd === null || effectiveEnd > at);
}

/** 一个任职名下四类记录的实际条数与最近时间；只数已落库记录，不推断未上报的工作。 */
export interface AssignmentActivity {
  readonly assignmentId: string;
  readonly startReports: number;
  readonly deliveries: number;
  readonly identityChecks: number;
  readonly observations: number;
  readonly lastActivityAt: string | null;
}

/** 项目下全部任职的活动统计；没有记录的任职也返回，条数为 0。 */
export interface AssignmentActivityList {
  readonly items: readonly AssignmentActivity[];
}

/** 角色列表的一页；用不透明游标翻页。 */
export type RolePage = CursorPage<Role>;

/** 任职列表的一页；用不透明游标翻页。 */
export type AssignmentPage = CursorPage<AssignmentView>;
