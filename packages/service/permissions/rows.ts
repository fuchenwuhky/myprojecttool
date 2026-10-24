/** 存储层实际列形状；只在服务内部使用，不直接回传页面。 */

export interface DirectoryGrantRow {
  readonly id: string;
  readonly purpose: string;
  readonly normalized_path: string;
  readonly created_at: string;
  readonly revoked_at: string | null;
}

export interface ProjectRow {
  readonly id: string;
  readonly name: string;
  readonly remote_kind: string;
  readonly remote_url: string | null;
  readonly enterprise_state: string;
  readonly directory_grant_id: string;
  readonly created_at: string;
  readonly revision: number;
}

export interface CycleRow {
  readonly id: string;
  readonly project_id: string;
  readonly label: string;
  readonly ordinal: number;
  readonly created_at: string;
}

export interface TaskRow {
  readonly id: string;
  readonly project_id: string;
  readonly cycle_id: string;
  readonly name: string;
  readonly task_type: string;
  readonly scope: string;
  readonly created_at: string;
  readonly revision: number;
}

export interface PlanRevisionRow {
  readonly id: string;
  readonly task_id: string;
  readonly document_id: string;
  readonly version_label: string;
  readonly revision_number: number;
  readonly parent_revision_id: string | null;
  readonly content: string;
  readonly content_hash: string;
  readonly content_bytes: number;
  readonly origin_note: string;
  readonly created_at: string;
}

export interface PlanStageRow {
  readonly id: string;
  readonly plan_revision_id: string;
  readonly ordinal: number;
  readonly name: string;
  readonly source_location: string;
  readonly completion_condition: string;
}

export interface RoleRow {
  readonly id: string;
  readonly project_id: string;
  readonly name: string;
  readonly description: string;
  readonly enabled: number;
  readonly created_at: string;
  readonly revision: number;
}

export interface ActorRow {
  readonly id: string;
  readonly project_id: string;
  readonly display_name: string;
  readonly tool: string;
  readonly model: string;
  readonly environment: string;
  readonly created_at: string;
  readonly revision: number;
}

export interface AssignmentRow {
  readonly id: string;
  readonly project_id: string;
  readonly task_id: string;
  readonly role_id: string;
  readonly actor_id: string;
  readonly scope: string;
  readonly granted_basis: string;
  readonly starts_at: string;
  readonly ends_at: string | null;
  readonly ended_at: string | null;
  readonly end_reason: string | null;
  readonly predecessor_id: string | null;
  readonly created_at: string;
  readonly revision: number;
}

export interface SourceRow {
  readonly id: string;
  readonly project_id: string;
  readonly tool_name: string;
  readonly tool_version: string;
  readonly tool_format: string | null;
  readonly tool_license: string | null;
  readonly tool_license_status: string;
  readonly entry_kind: string;
  readonly connection_state: string;
  readonly capabilities: string;
  readonly allowed_root: string | null;
  readonly last_verified_at: string | null;
  readonly enabled: number;
  readonly created_at: string;
  readonly revision: number;
  readonly discovery_started_at: string | null;
  readonly discovery_expires_at: string | null;
  /** 受保护配置最近一次成功失效的时间；null 表示尚未记录或又写回了有效配置。 */
  readonly config_invalidated_at: string | null;
  /** 配置失效写入失败待补做的标记；1 表示下一次入口必须重试（V05）。 */
  readonly config_invalidation_failed: number;
}

export interface SessionCandidateRow {
  readonly id: string;
  readonly source_id: string;
  readonly session_ref: string;
  readonly normalized_cwd: string;
  readonly created_at: string;
  readonly window_expires_at: string;
  readonly confirmed_at: string | null;
}

export interface RunRow {
  readonly id: string;
  readonly project_id: string;
  readonly task_id: string;
  readonly source_id: string;
  readonly session_ref: string;
  readonly session_check: string;
  readonly created_at: string;
  readonly revision: number;
}

export interface RunBindingRow {
  readonly id: string;
  readonly run_id: string;
  readonly plan_revision_id: string;
  readonly stage_id: string;
  readonly assignment_id: string;
  readonly origin: string;
  readonly effective_from: string;
  readonly effective_to: string | null;
  readonly bound_at: string;
  readonly revision: number;
}

export interface ObservationRow {
  readonly id: string;
  readonly project_id: string;
  readonly task_id: string | null;
  readonly run_id: string | null;
  readonly binding_id: string | null;
  readonly source_id: string;
  readonly session_ref: string;
  readonly kind: string;
  readonly event_sequence: number | null;
  readonly occurred_at: string | null;
  readonly received_at: string;
  readonly summary: string;
  readonly content_key: string;
  readonly content_revision: number;
  readonly pending_review: number;
  readonly duplicate_count: number;
}

export interface ScanBatchRow {
  readonly id: string;
  readonly project_id: string;
  readonly source_id: string | null;
  readonly agent: string;
  readonly root_dir: string;
  readonly status: string;
  readonly reason: string | null;
  readonly started_at: string;
  readonly finished_at: string | null;
  readonly discovered: number;
  readonly supported: number;
  readonly succeeded: number;
  readonly duplicates: number;
  readonly updated: number;
  readonly rejected: number;
  readonly failed: number;
  readonly missing: number;
  readonly last_success_at: string | null;
}

export interface ScanEntryRow {
  readonly id: string;
  readonly batch_id: string;
  readonly project_id: string;
  readonly source_id: string | null;
  readonly agent: string;
  readonly item_ref: string;
  readonly label: string;
  readonly category: string;
  readonly reason: string | null;
  readonly format: string | null;
  readonly occurred_at: string | null;
  readonly recorded_at: string;
  readonly observation_id: string | null;
}

export interface ObservationAttributionRow {
  readonly id: string;
  readonly observation_id: string;
  readonly project_id: string;
  readonly task_id: string;
  readonly stage_id: string | null;
  readonly stage_name: string;
  readonly node_id: string | null;
  readonly assignment_id: string;
  readonly reason: string;
  readonly entry: string;
  readonly created_at: string;
}

export interface AuditRow {
  readonly id: number;
  readonly project_id: string | null;
  readonly entry: string;
  readonly action: string;
  readonly object_type: string;
  readonly object_id: string;
  readonly from_revision: number | null;
  readonly to_revision: number | null;
  readonly result: string;
  readonly reason: string | null;
  readonly created_at: string;
}

export interface OperationResultRow {
  readonly request_id: string;
  readonly method: string;
  readonly params_hash: string;
  readonly entry: string;
  readonly state: string;
  readonly result_json: string | null;
  readonly error_code: string | null;
  readonly object_id: string | null;
  readonly revision: number | null;
  readonly created_at: string;
  readonly updated_at: string;
}

/** 文件写入的持久阶段记录；stage 与磁盘 hash 一起判定未写、已写待补记或需人工核对。 */
export interface FileOperationRow {
  readonly id: string;
  readonly request_id: string;
  readonly project_id: string;
  readonly kind: string;
  readonly method: string;
  readonly params_hash: string;
  readonly subject: string;
  readonly target_path: string;
  readonly intent: string;
  readonly stage: string;
  readonly expected_sha256: string | null;
  readonly written_sha256: string | null;
  readonly backup_ref: string | null;
  readonly backup_sha256: string | null;
  readonly temp_ref: string | null;
  readonly result_json: string;
  readonly version_json: string | null;
  readonly detail: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}
