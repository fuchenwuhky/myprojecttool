/**
 * @file schema-report.ts
 * @description R3 结构版本：开工、交付、产物、身份核对、批准、验收与签名引用；
 *  只追加在既有版本之后，旧库按版本号补齐，不改写已发布版本。
 */
import type { Migration } from "./schema.js";

/** R3 新增结构版本；语句顺序固定，版本号在同一事务内写入。 */
export const REPORT_MIGRATIONS: readonly Migration[] = [
  { version: 16, statements: [
    // 开工记录：来源自报与页面人工代录分开存，人工记录不因带来源字段变成来源上报。
    `CREATE TABLE start_report (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      task_id TEXT NOT NULL REFERENCES task(id),
      node_id TEXT,
      assignment_id TEXT NOT NULL REFERENCES assignment(id),
      run_id TEXT REFERENCES run(id),
      source_id TEXT REFERENCES source(id),
      origin TEXT NOT NULL CHECK (origin IN ('source', 'manual')),
      entry TEXT NOT NULL,
      declared_agent TEXT NOT NULL,
      declared_tool TEXT NOT NULL,
      declared_model TEXT NOT NULL,
      model_status TEXT NOT NULL CHECK (model_status IN ('declared', 'unknown')),
      source_ref TEXT NOT NULL,
      scope_version TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL
    )`,
    "CREATE INDEX start_report_project_time ON start_report (project_id, created_at DESC, id DESC)",
    "CREATE INDEX start_report_scope ON start_report (project_id, scope_version, created_at DESC)",
    // 交付：同一开工记录内版本递增；哈希口径固定为服务端实读字节。
    `CREATE TABLE delivery (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      task_id TEXT NOT NULL REFERENCES task(id),
      start_report_id TEXT NOT NULL REFERENCES start_report(id),
      version_number INTEGER NOT NULL,
      delivery_version TEXT NOT NULL,
      source_id TEXT REFERENCES source(id),
      assignment_id TEXT NOT NULL REFERENCES assignment(id),
      artifacts_hash TEXT NOT NULL,
      artifact_count INTEGER NOT NULL,
      declared_agent TEXT NOT NULL,
      declared_tool TEXT NOT NULL,
      declared_model TEXT NOT NULL,
      model_status TEXT NOT NULL CHECK (model_status IN ('declared', 'unknown')),
      hash_scope TEXT NOT NULL CHECK (hash_scope = 'bytes-only'),
      pending_review INTEGER NOT NULL CHECK (pending_review IN (0, 1)),
      created_at TEXT NOT NULL,
      revision INTEGER NOT NULL,
      UNIQUE (start_report_id, version_number)
    )`,
    "CREATE INDEX delivery_project_time ON delivery (project_id, created_at DESC, id DESC)",
    "CREATE INDEX delivery_start_version ON delivery (start_report_id, version_number DESC)",
    // 产物：服务端实算字节与哈希；调用方声明值只作对照。
    `CREATE TABLE delivery_artifact (
      delivery_id TEXT NOT NULL REFERENCES delivery(id),
      path TEXT NOT NULL,
      bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      declared_sha256 TEXT,
      hash_status TEXT NOT NULL CHECK (hash_status IN ('match', 'mismatch', 'not-declared')),
      created_at TEXT NOT NULL,
      PRIMARY KEY (delivery_id, path)
    )`,
    // 身份核对：与观察、交付分开存；未知不补历史型号，冲突进待核对。
    `CREATE TABLE identity_check (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      delivery_id TEXT NOT NULL REFERENCES delivery(id),
      start_report_id TEXT NOT NULL REFERENCES start_report(id),
      source_id TEXT REFERENCES source(id),
      assignment_id TEXT NOT NULL REFERENCES assignment(id),
      claimed_agent TEXT NOT NULL,
      claimed_tool TEXT NOT NULL,
      claimed_model TEXT NOT NULL,
      claimed_model_status TEXT NOT NULL CHECK (claimed_model_status IN ('declared', 'unknown')),
      observed_agent TEXT,
      observed_tool TEXT,
      observed_model TEXT,
      observed_model_status TEXT CHECK (observed_model_status IN ('declared', 'unknown')),
      result TEXT NOT NULL CHECK (result IN ('match', 'unknown', 'conflict')),
      cited_source_id TEXT,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    "CREATE INDEX identity_check_delivery_time ON identity_check (delivery_id, created_at DESC)",
    "CREATE INDEX identity_check_project_result ON identity_check (project_id, result, created_at DESC)",
    // 批准：计划与路线两类分开；同一对象版本只保留一条生效记录，历史导入只待核。
    `CREATE TABLE approval (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      kind TEXT NOT NULL CHECK (kind IN ('plan', 'route')),
      object_id TEXT NOT NULL,
      object_version TEXT NOT NULL,
      content_sha256 TEXT NOT NULL,
      decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
      scope TEXT NOT NULL,
      limits TEXT,
      basis_ref TEXT NOT NULL,
      source_ref TEXT NOT NULL,
      origin TEXT NOT NULL CHECK (origin IN ('user', 'imported')),
      effective INTEGER NOT NULL CHECK (effective IN (0, 1)),
      entry TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    "CREATE INDEX approval_project_kind_time ON approval (project_id, kind, created_at DESC)",
    "CREATE UNIQUE INDEX approval_effective_version ON approval (project_id, kind, object_id, object_version) WHERE effective = 1",
    // 验收：绑定确切交付版本与内容哈希；一个交付版本只有一条生效结论，退回后须交新版本。
    `CREATE TABLE review (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      delivery_id TEXT NOT NULL REFERENCES delivery(id),
      start_report_id TEXT NOT NULL REFERENCES start_report(id),
      object_version TEXT NOT NULL,
      content_sha256 TEXT NOT NULL,
      conclusion TEXT NOT NULL CHECK (conclusion IN ('passed', 'returned')),
      scope TEXT NOT NULL,
      limits TEXT,
      basis_refs_json TEXT NOT NULL,
      reviewer TEXT NOT NULL,
      reviewer_source_id TEXT,
      reviewer_assignment_id TEXT,
      origin TEXT NOT NULL CHECK (origin IN ('user', 'imported')),
      effective INTEGER NOT NULL CHECK (effective IN (0, 1)),
      entry TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    "CREATE INDEX review_delivery_time ON review (delivery_id, created_at DESC)",
    "CREATE INDEX review_project_conclusion ON review (project_id, effective, conclusion, created_at DESC)",
    "CREATE UNIQUE INDEX review_effective_delivery ON review (delivery_id) WHERE effective = 1",
    // 旧签名方法补充认证状态与引用；auth_state 只允许 declared，不能自写已认证。
    "ALTER TABLE agent_signature ADD COLUMN auth_state TEXT NOT NULL DEFAULT 'declared'",
    "ALTER TABLE agent_signature ADD COLUMN start_report_id TEXT",
    "ALTER TABLE agent_signature ADD COLUMN delivery_id TEXT"
  ] }
];
