import { NOTICE_MIGRATIONS } from "./schema-notice.js";
import { REPORT_MIGRATIONS } from "./schema-report.js";

/** 一次结构版本变化；语句按顺序执行，版本号由迁移入口在同一事务内写入。 */
export interface Migration {
  readonly version: number;
  readonly statements: readonly string[];
}

/**
 * 全部结构版本，只追加不修改已发布版本。
 * 版本 1 与 S02 已发布的启动探针结构一致，旧库不会重复建表。
 */
export const MIGRATIONS: readonly Migration[] = [
  { version: 1, statements: [
    "CREATE TABLE IF NOT EXISTS startup_probe (id INTEGER PRIMARY KEY, started_at TEXT NOT NULL)"
  ] },
  { version: 2, statements: [
    `CREATE TABLE directory_grant (
      id TEXT PRIMARY KEY,
      purpose TEXT NOT NULL,
      normalized_path TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT,
      UNIQUE (purpose, normalized_path)
    )`,
    `CREATE TABLE project (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      remote_kind TEXT NOT NULL CHECK (remote_kind IN ('personal', 'none')),
      remote_url TEXT,
      enterprise_state TEXT NOT NULL CHECK (enterprise_state = 'not_applicable'),
      directory_grant_id TEXT NOT NULL REFERENCES directory_grant(id),
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL
    )`,
    `CREATE TABLE cycle (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      label TEXT NOT NULL,
      ordinal INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (project_id, ordinal)
    )`,
    `CREATE TABLE task (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      cycle_id TEXT NOT NULL REFERENCES cycle(id),
      name TEXT NOT NULL,
      task_type TEXT NOT NULL CHECK (task_type IN ('feature', 'fix', 'research', 'review', 'document')),
      scope TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL
    )`,
    `CREATE TABLE task_dependency (
      task_id TEXT NOT NULL REFERENCES task(id),
      depends_on_task_id TEXT NOT NULL REFERENCES task(id),
      PRIMARY KEY (task_id, depends_on_task_id),
      CHECK (task_id <> depends_on_task_id)
    )`,
    `CREATE TABLE plan_revision (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES task(id),
      document_id TEXT NOT NULL,
      version_label TEXT NOT NULL,
      revision_number INTEGER NOT NULL,
      parent_revision_id TEXT REFERENCES plan_revision(id),
      content TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      content_bytes INTEGER NOT NULL,
      origin_note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (task_id, document_id, revision_number)
    )`,
    `CREATE TABLE plan_stage (
      id TEXT PRIMARY KEY,
      plan_revision_id TEXT NOT NULL REFERENCES plan_revision(id),
      ordinal INTEGER NOT NULL,
      name TEXT NOT NULL,
      source_location TEXT NOT NULL,
      completion_condition TEXT NOT NULL,
      UNIQUE (plan_revision_id, ordinal)
    )`
  ] },
  { version: 3, statements: [
    `CREATE TABLE role (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL
    )`,
    `CREATE TABLE actor (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      display_name TEXT NOT NULL,
      tool TEXT NOT NULL,
      model TEXT NOT NULL,
      environment TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL
    )`,
    `CREATE TABLE assignment (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      task_id TEXT NOT NULL REFERENCES task(id),
      role_id TEXT NOT NULL REFERENCES role(id),
      actor_id TEXT NOT NULL REFERENCES actor(id),
      scope TEXT NOT NULL,
      granted_basis TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT,
      end_reason TEXT,
      predecessor_id TEXT REFERENCES assignment(id),
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL
    )`,
    `CREATE TABLE source (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      tool_name TEXT NOT NULL,
      tool_version TEXT NOT NULL,
      entry_kind TEXT NOT NULL,
      connection_state TEXT NOT NULL,
      capabilities TEXT NOT NULL,
      allowed_root TEXT,
      last_verified_at TEXT,
      enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL
    )`
  ] },
  { version: 4, statements: [
    `CREATE TABLE run (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      task_id TEXT NOT NULL REFERENCES task(id),
      source_id TEXT NOT NULL REFERENCES source(id),
      session_ref TEXT NOT NULL,
      session_check TEXT NOT NULL CHECK (session_check IN ('declared', 'verified')),
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL,
      UNIQUE (source_id, session_ref)
    )`,
    `CREATE TABLE run_binding (
      id TEXT PRIMARY KEY,
      run_id TEXT NOT NULL REFERENCES run(id),
      plan_revision_id TEXT NOT NULL REFERENCES plan_revision(id),
      stage_id TEXT NOT NULL REFERENCES plan_stage(id),
      assignment_id TEXT NOT NULL REFERENCES assignment(id),
      origin TEXT NOT NULL CHECK (origin IN ('manual', 'verified')),
      effective_from TEXT NOT NULL,
      effective_to TEXT,
      bound_at TEXT NOT NULL,
      revision INTEGER NOT NULL
    )`,
    `CREATE TABLE observation (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      task_id TEXT NOT NULL REFERENCES task(id),
      run_id TEXT REFERENCES run(id),
      binding_id TEXT REFERENCES run_binding(id),
      source_id TEXT NOT NULL REFERENCES source(id),
      kind TEXT NOT NULL,
      event_sequence INTEGER,
      occurred_at TEXT,
      received_at TEXT NOT NULL,
      summary TEXT NOT NULL,
      pending_review INTEGER NOT NULL CHECK (pending_review IN (0, 1)),
      duplicate_count INTEGER NOT NULL
    )`,
    `CREATE TABLE audit_record (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT,
      entry TEXT NOT NULL,
      action TEXT NOT NULL,
      object_type TEXT NOT NULL,
      object_id TEXT NOT NULL,
      from_revision INTEGER,
      to_revision INTEGER,
      result TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE operation_result (
      request_id TEXT PRIMARY KEY,
      method TEXT NOT NULL,
      params_hash TEXT NOT NULL,
      entry TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('succeeded', 'failed')),
      result_json TEXT,
      error_code TEXT,
      object_id TEXT,
      revision INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  ] },
  { version: 5, statements: [
    `CREATE TABLE source_identity (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL REFERENCES source(id),
      salt TEXT NOT NULL,
      digest TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT
    )`,
    "CREATE INDEX source_identity_source ON source_identity (source_id, revoked_at)",
    `CREATE TABLE ingress_session_candidate (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL REFERENCES source(id),
      session_ref TEXT NOT NULL,
      normalized_cwd TEXT NOT NULL,
      created_at TEXT NOT NULL,
      window_expires_at TEXT NOT NULL,
      confirmed_at TEXT
    )`
  ] },
  { version: 6, statements: [
    "ALTER TABLE observation RENAME TO observation_v4",
    `CREATE TABLE observation (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      task_id TEXT REFERENCES task(id),
      run_id TEXT REFERENCES run(id),
      binding_id TEXT REFERENCES run_binding(id),
      source_id TEXT NOT NULL REFERENCES source(id),
      session_ref TEXT NOT NULL,
      kind TEXT NOT NULL,
      event_sequence INTEGER,
      occurred_at TEXT,
      received_at TEXT NOT NULL,
      summary TEXT NOT NULL,
      pending_review INTEGER NOT NULL CHECK (pending_review IN (0, 1)),
      duplicate_count INTEGER NOT NULL
    )`,
    `INSERT INTO observation (id, project_id, task_id, run_id, binding_id, source_id, session_ref, kind, event_sequence,
      occurred_at, received_at, summary, pending_review, duplicate_count)
      SELECT id, project_id, task_id, run_id, binding_id, source_id, '', kind, event_sequence, occurred_at,
      received_at, summary, pending_review, duplicate_count FROM observation_v4`,
    "DROP TABLE observation_v4",
    "CREATE UNIQUE INDEX observation_event ON observation (source_id, session_ref, event_sequence)"
  ] },
  { version: 7, statements: [
    "ALTER TABLE source ADD COLUMN discovery_started_at TEXT",
    "ALTER TABLE source ADD COLUMN discovery_expires_at TEXT"
  ] },
  { version: 8, statements: [
    "CREATE INDEX observation_project_time ON observation (project_id, received_at DESC, id DESC)",
    "CREATE INDEX audit_record_project_time ON audit_record (project_id, created_at DESC, id DESC)"
  ] },
  { version: 9, statements: [
    "ALTER TABLE assignment ADD COLUMN ended_at TEXT"
  ] },
  { version: 10, statements: [
    // 配置失效的持久状态：成功时间用于证明已收口，失败标记用于下一次入口补做（V05）。
    "ALTER TABLE source ADD COLUMN config_invalidated_at TEXT",
    "ALTER TABLE source ADD COLUMN config_invalidation_failed INTEGER NOT NULL DEFAULT 0"
  ] }
  ,
  { version: 11, statements: [
    "CREATE TABLE agent_signature (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, task_id TEXT, assignment_id TEXT, source_id TEXT, session_ref TEXT, agent TEXT NOT NULL, tool TEXT NOT NULL, model TEXT NOT NULL, started_at TEXT, finished_at TEXT NOT NULL, artifacts_json TEXT NOT NULL, artifacts_hash TEXT NOT NULL, signature_hash TEXT NOT NULL, created_at TEXT NOT NULL)",
    "CREATE TABLE notification (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, kind TEXT NOT NULL, source_id TEXT, session_ref TEXT, event_key TEXT NOT NULL, title TEXT NOT NULL, body TEXT, target_page TEXT, created_at TEXT NOT NULL, read_at TEXT)",
    "CREATE UNIQUE INDEX notification_event ON notification (event_key)"
  ] },
  { version: 12, statements: [
    // 文件写入的持久阶段：意图与结果先落库，磁盘操作按阶段留痕；SQL 回滚不能代表文件未变。
    `CREATE TABLE file_operation (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL UNIQUE,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      method TEXT NOT NULL,
      params_hash TEXT NOT NULL,
      target_path TEXT NOT NULL,
      intent TEXT NOT NULL CHECK (intent IN ('update', 'newDraft')),
      stage TEXT NOT NULL CHECK (stage IN ('intent', 'backed_up', 'staged', 'replaced', 'verified', 'committed', 'failed')),
      expected_sha256 TEXT,
      written_sha256 TEXT,
      backup_ref TEXT,
      backup_sha256 TEXT,
      temp_ref TEXT,
      result_json TEXT NOT NULL,
      detail TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    "CREATE INDEX file_operation_stage ON file_operation (stage, updated_at)"
  ] },
  { version: 13, statements: [
    // 请求主体（可信入口标识）用于恢复与同号比较，避免不同来源互认。
    "ALTER TABLE file_operation ADD COLUMN subject TEXT NOT NULL DEFAULT ''"
  ] },
  { version: 14, statements: [
    // 来源登记工具格式与许可，未知也落明状态；不把未核验的许可写成已确认。
    "ALTER TABLE source ADD COLUMN tool_format TEXT",
    "ALTER TABLE source ADD COLUMN tool_license TEXT",
    "ALTER TABLE source ADD COLUMN tool_license_status TEXT NOT NULL DEFAULT 'unknown'",
    // 事件内容键：同一序号在原地改写时按内容区分；缺序号的事件也能按内容去重。
    "ALTER TABLE observation ADD COLUMN content_key TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE observation ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 1",
    "DROP INDEX observation_event",
    "CREATE UNIQUE INDEX observation_event ON observation (source_id, session_ref, event_sequence, content_key) WHERE event_sequence IS NOT NULL",
    "CREATE UNIQUE INDEX observation_content ON observation (source_id, session_ref, content_key) WHERE event_sequence IS NULL",
    // 扫描批次与逐项账本：每个发现的源项只落最终类别，批次汇总保存发现/支持数。
    `CREATE TABLE scan_batch (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      source_id TEXT REFERENCES source(id),
      agent TEXT NOT NULL,
      root_dir TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'partial', 'failed', 'rejected')),
      reason TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      discovered INTEGER NOT NULL DEFAULT 0,
      supported INTEGER NOT NULL DEFAULT 0,
      succeeded INTEGER NOT NULL DEFAULT 0,
      duplicates INTEGER NOT NULL DEFAULT 0,
      updated INTEGER NOT NULL DEFAULT 0,
      rejected INTEGER NOT NULL DEFAULT 0,
      failed INTEGER NOT NULL DEFAULT 0,
      missing INTEGER NOT NULL DEFAULT 0,
      last_success_at TEXT
    )`,
    "CREATE INDEX scan_batch_project_time ON scan_batch (project_id, started_at DESC, id DESC)",
    `CREATE TABLE scan_entry (
      id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL REFERENCES scan_batch(id),
      project_id TEXT NOT NULL,
      source_id TEXT,
      agent TEXT NOT NULL,
      item_ref TEXT NOT NULL,
      label TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('succeeded', 'duplicate', 'updated', 'rejected', 'failed', 'missing')),
      reason TEXT,
      format TEXT,
      occurred_at TEXT,
      recorded_at TEXT NOT NULL,
      observation_id TEXT
    )`,
    "CREATE INDEX scan_entry_batch_time ON scan_entry (batch_id, recorded_at, id)",
    "CREATE INDEX scan_entry_project_source ON scan_entry (project_id, source_id, recorded_at DESC)",
    // 归属账本：改归属只追加核对与审计，原始观察行保持不动。
    `CREATE TABLE observation_attribution (
      id TEXT PRIMARY KEY,
      observation_id TEXT NOT NULL REFERENCES observation(id),
      project_id TEXT NOT NULL REFERENCES project(id),
      task_id TEXT NOT NULL REFERENCES task(id),
      stage_id TEXT REFERENCES plan_stage(id),
      stage_name TEXT NOT NULL,
      node_id TEXT,
      assignment_id TEXT NOT NULL REFERENCES assignment(id),
      reason TEXT NOT NULL,
      entry TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    "CREATE INDEX observation_attribution_observation ON observation_attribution (observation_id, created_at DESC)"
  ] },
  { version: 15, statements: [
    // 文档版本：磁盘正文之外的修订与批准事实；恢复仍以磁盘真实 hash 为准。
    `CREATE TABLE doc_version (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      path TEXT NOT NULL,
      revision INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'approved')),
      origin TEXT NOT NULL,
      approval_ref TEXT,
      previous_version_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (project_id, path, revision)
    )`,
    "CREATE INDEX doc_version_path ON doc_version (project_id, path, revision DESC)",
    "CREATE INDEX doc_version_sha ON doc_version (project_id, sha256)",
    // 初始化运行：预演哈希、逐项分类与失败现场；重复执行按磁盘实况重分类，不覆盖已有文件。
    `CREATE TABLE init_run (
      id TEXT PRIMARY KEY,
      project_id TEXT,
      root_path TEXT NOT NULL,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      params_hash TEXT NOT NULL,
      preview_hash TEXT NOT NULL,
      state TEXT NOT NULL CHECK (state IN ('running', 'succeeded', 'failed')),
      created_json TEXT NOT NULL DEFAULT '[]',
      skipped_json TEXT NOT NULL DEFAULT '[]',
      conflicts_json TEXT NOT NULL DEFAULT '[]',
      warnings_json TEXT NOT NULL DEFAULT '[]',
      failure_path TEXT,
      error_code TEXT,
      result_json TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT
    )`,
    "CREATE INDEX init_run_root_time ON init_run (root_path, started_at DESC)",
    // 文件写入阶段携带版本意图；恢复时按同一记录补写版本行。
    "ALTER TABLE file_operation ADD COLUMN version_json TEXT"
  ] },
  ...REPORT_MIGRATIONS,
  ...NOTICE_MIGRATIONS
];
