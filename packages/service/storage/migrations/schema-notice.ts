/**
 * @file schema-notice.ts
 * @description R4 结构版本：消息、投递回执、问题、用户决定与来源回传；
 *  只追加在既有版本之后，旧库按版本号补齐，不改写已发布版本。
 */
import type { Migration } from "./schema.js";

/** R4 新增结构版本；语句顺序固定，版本号在同一事务内写入。 */
export const NOTICE_MIGRATIONS: readonly Migration[] = [
  { version: 17, statements: [
    // 消息：五类分开，来源键去重；已读只由用户标记写入。
    `CREATE TABLE notice (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      kind TEXT NOT NULL CHECK (kind IN ('pending-review', 'passed', 'returned', 'blocked', 'pending-user')),
      event_key TEXT NOT NULL,
      origin_kind TEXT NOT NULL CHECK (origin_kind IN ('delivery', 'review', 'question')),
      origin_id TEXT NOT NULL,
      node_id TEXT,
      question_id TEXT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT,
      revision INTEGER NOT NULL DEFAULT 1,
      UNIQUE (project_id, event_key)
    )`,
    "CREATE INDEX notice_project_time ON notice (project_id, created_at DESC, id DESC)",
    "CREATE INDEX notice_project_unread ON notice (project_id, read_at, created_at DESC)",
    // 投递回执：同一尝试的同一事件只记一次；displayed 不回写已读。
    `CREATE TABLE notice_receipt (
      id TEXT PRIMARY KEY,
      notice_id TEXT NOT NULL REFERENCES notice(id),
      project_id TEXT NOT NULL REFERENCES project(id),
      attempt_id TEXT NOT NULL,
      event TEXT NOT NULL CHECK (event IN ('displayed', 'failed', 'clicked')),
      reason TEXT CHECK (reason IS NULL OR reason IN ('unsupported', 'suppressed', 'error')),
      occurred_at TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      UNIQUE (notice_id, attempt_id, event)
    )`,
    "CREATE INDEX notice_receipt_notice ON notice_receipt (notice_id, recorded_at DESC)",
    // 问题：绑定来源、运行、任职、对象版本与请求号；同一请求未终态时只允许一条。
    `CREATE TABLE question (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES project(id),
      task_id TEXT NOT NULL REFERENCES task(id),
      node_id TEXT,
      assignment_id TEXT NOT NULL REFERENCES assignment(id),
      source_id TEXT NOT NULL REFERENCES source(id),
      run_id TEXT REFERENCES run(id),
      request_id TEXT NOT NULL,
      attempt_number INTEGER NOT NULL,
      retry_of TEXT REFERENCES question(id),
      object_version TEXT NOT NULL,
      action TEXT NOT NULL,
      body TEXT NOT NULL,
      impact TEXT NOT NULL,
      suggestion TEXT,
      context_refs_json TEXT NOT NULL DEFAULT '[]',
      valid_until TEXT NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('manual', 'auto')),
      status TEXT NOT NULL CHECK (status IN ('open', 'answered', 'received', 'acknowledged', 'in-progress',
        'result-succeeded', 'result-failed', 'result-unknown', 'expired', 'revoked')),
      revision INTEGER NOT NULL,
      reserved_bytes INTEGER NOT NULL,
      result_outcome TEXT CHECK (result_outcome IS NULL OR result_outcome IN ('in-progress', 'succeeded', 'failed', 'unknown')),
      result_summary TEXT,
      result_refs_json TEXT NOT NULL DEFAULT '[]',
      result_recorded_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revoked_at TEXT,
      revoke_reason TEXT
    )`,
    "CREATE INDEX question_project_status ON question (project_id, status, created_at DESC, id DESC)",
    `CREATE UNIQUE INDEX question_request_active ON question (project_id, source_id, request_id)
      WHERE status IN ('open', 'answered', 'received', 'acknowledged', 'in-progress')`,
    // 用户答复：绑定答复时的问题修订与对象版本；期限与依据同存，不改写问题本身。
    `CREATE TABLE question_decision (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL REFERENCES question(id),
      project_id TEXT NOT NULL REFERENCES project(id),
      question_revision INTEGER NOT NULL,
      object_version TEXT NOT NULL,
      content TEXT NOT NULL,
      scope TEXT NOT NULL,
      action TEXT NOT NULL,
      deadline TEXT,
      basis TEXT NOT NULL,
      decided_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    "CREATE UNIQUE INDEX question_decision_question ON question_decision (question_id)",
    // 来源回传：接收、ACK、结果与回传失败分开记；ACK 不写成执行成功。
    `CREATE TABLE question_receipt (
      id TEXT PRIMARY KEY,
      question_id TEXT NOT NULL REFERENCES question(id),
      decision_id TEXT REFERENCES question_decision(id),
      project_id TEXT NOT NULL REFERENCES project(id),
      assignment_id TEXT NOT NULL REFERENCES assignment(id),
      source_id TEXT NOT NULL REFERENCES source(id),
      kind TEXT NOT NULL CHECK (kind IN ('receive', 'ack', 'result', 'delivery-failed')),
      receipt_ref TEXT,
      outcome TEXT CHECK (outcome IS NULL OR outcome IN ('in-progress', 'succeeded', 'failed', 'unknown')),
      summary TEXT,
      evidence_refs_json TEXT NOT NULL DEFAULT '[]',
      reason TEXT,
      occurred_at TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    )`,
    "CREATE INDEX question_receipt_question ON question_receipt (question_id, recorded_at DESC)"
  ] },
  { version: 18, statements: [
    // 待答复消息收回：条件不再成立时只记收回时间，行保留可查；已读仍只由用户写入。
    "ALTER TABLE notice ADD COLUMN closed_at TEXT",
    "CREATE INDEX notice_project_closed ON notice (project_id, closed_at, created_at DESC)"
  ] }
];
