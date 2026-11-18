import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, closeHarness, expectSuccess, openHarness, prepareProject } from "../../harness.js";
import type { Source } from "../../../../packages/contracts/identity/source.js";
import { findToolByToolName } from "../../../../packages/collectors/registry/tools.js";
import { ingestCopilotTranscript } from "../../../../packages/collectors/copilot/ingest.js";
import { scanCopilotRoot } from "../../../../packages/collectors/copilot/scan.js";

/** transcripts 形态的一行事件。 */
function transcriptRow(type: string, data: Record<string, unknown>, timestamp: string): string {
  return JSON.stringify({ type, data, id: "e1", timestamp, parentId: null });
}

/** 一份 transcripts 样本：用户、助手各一句，另有会话与工具行不应入库。 */
function transcriptRows(): readonly string[] {
  return [
    transcriptRow("session.start", { sessionId: "sess-a", startTime: "2026-11-18T10:00:00.000Z" }, "2026-11-18T10:00:00.000Z"),
    transcriptRow("user.message", { content: "帮我看看启动慢在哪", attachments: [] }, "2026-11-18T10:01:00.000Z"),
    transcriptRow("assistant.message", { messageId: "m1", content: "先量启动耗时", toolRequests: [] },
      "2026-11-18T10:02:00.000Z"),
    transcriptRow("tool.execution_start", { toolName: "read_file", arguments: "{}" }, "2026-11-18T10:03:00.000Z")
  ];
}

/** 一份 chatSessions 样本：kind=0 快照里一问一答，kind=1 增量行不入库。 */
function chatRows(): readonly string[] {
  return [
    JSON.stringify({ kind: 0, v: { version: 3, creationDate: 1763450400000, sessionId: "sess-b", requests: [
      { requestId: "request-1", timestamp: 1763450400000, message: { text: "把日志按会话分开",
        parts: [{ range: { start: 0, endExclusive: 8 }, text: "把日志按会话分开", kind: "text" }] },
      response: [{ kind: "progressMessage", didStartServerIds: [] },
        { value: "已按会话拆开", supportHtml: false, supportThemeIcons: true }] }
    ] } }),
    JSON.stringify({ kind: 1, v: { 0: { requests: [] } } })
  ];
}

/** 注册一个工具名为 Copilot、已启用的来源。 */
function registerCopilotSource(deps: Parameters<typeof prepareProject>[0], projectId: string): string {
  const project = deps.database.get<{ directory_grant_id: string }>("SELECT directory_grant_id FROM project WHERE id = ?",
    [projectId]);
  const grant = project ? deps.database.get<{ normalized_path: string }>("SELECT normalized_path FROM directory_grant WHERE id = ?",
    [project.directory_grant_id]) : undefined;
  if (!grant) throw new Error("PROJECT_GRANT_MISSING");
  const source = expectSuccess<Source>(call(deps, "source.register", { projectId, toolName: "Copilot",
    toolVersion: "0.45", entryKind: "desktop-plugin", allowedRoot: grant.normalized_path }));
  expectSuccess<Source>(call(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  return source.id;
}

/** 在临时根下写一份会话日志。 */
function sessionFile(root: string, dirName: string, sessionId: string, rows: readonly string[]): string {
  const dir = join(root, dirName);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${sessionId}.jsonl`);
  writeFileSync(path, `${rows.join("\n")}\n`, "utf8");
  return path;
}

test("Copilot 两种 JSONL 按会话入库，摘要写人话且带 occurred_at", /** 验证 transcripts 与 chatSessions 两形态。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-copilot-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerCopilotSource(harness.deps, projectId);
    assert.equal(findToolByToolName("Copilot")?.agent, "copilot");
    sessionFile(root, join("w1", "GitHub.copilot-chat", "transcripts"), "sess-a", transcriptRows());
    sessionFile(root, join("w1", "chatSessions"), "sess-b", chatRows());
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const result = scanCopilotRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(result.files, 2);
    assert.equal(result.stored, 4);
    const rows = harness.deps.database.all<{ summary: string; occurred_at: string | null; session_ref: string }>(
      "SELECT summary, occurred_at, session_ref FROM observation ORDER BY rowid", []);
    assert.deepEqual(rows.map(/** 取摘要。 */ (row) => row.summary).sort(),
      ["助手：先量启动耗时", "助手：已按会话拆开", "用户：帮我看看启动慢在哪", "用户：把日志按会话分开"].sort());
    assert.equal(rows.every(/** 时间戳非空。 */ (row) => typeof row.occurred_at === "string" && row.occurred_at.length > 0), true);
    assert.deepEqual([...new Set(rows.map(/** 取会话。 */ (row) => row.session_ref))].sort(), ["sess-a", "sess-b"]);
    const joined = rows.map(/** 拼摘要。 */ (row) => row.summary).join("\n");
    assert.equal(/tool_activity|token_count|function_call|tool\.execution|progressMessage/.test(joined), false);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("重扫同一偏移不入库，换偏移重扫只记重复", /** 验证去重与偏移。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-copilot-dup-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerCopilotSource(harness.deps, projectId);
    sessionFile(root, "transcripts", "sess-x", transcriptRows());
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    assert.equal(scanCopilotRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets }).stored, 2);
    assert.equal(scanCopilotRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets }).stored, 0);
    const fresh = join(root, "offsets-2");
    mkdirSync(fresh, { recursive: true });
    const rescan = scanCopilotRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: fresh });
    assert.equal(rescan.stored, 0);
    assert.equal(rescan.duplicates, 2);
    const count = harness.deps.database.get<{ n: number }>("SELECT COUNT(*) AS n FROM observation", []);
    assert.equal(count?.n, 2);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("授权根外路径被拒绝且不读文件", /** 验证越权路径拒绝。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-copilot-root-"));
  const outside = mkdtempSync(join(tmpdir(), "c03-copilot-outside-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerCopilotSource(harness.deps, projectId);
    const outsideFile = join(outside, "sess-out.jsonl");
    writeFileSync(outsideFile, `${transcriptRows().join("\n")}\n`, "utf8");
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const result = ingestCopilotTranscript(harness.deps.database, { sourceId, sessionRef: "sess-out",
      logPath: outsideFile, offsetPath: join(offsets, "out.json"), rootDir: root });
    assert.equal(result.stored, 0);
    assert.equal(result.rejected, 1);
    assert.equal(result.items[0]?.reason, "PATH_OUTSIDE_ROOT");
    const count = harness.deps.database.get<{ n: number }>("SELECT COUNT(*) AS n FROM observation", []);
    assert.equal(count?.n, 0);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("夹具里的假凭据入库前被打码", /** 验证私钥与令牌不落库。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-copilot-redact-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerCopilotSource(harness.deps, projectId);
    const secret = "我的 key 是 sk-abcdefghijklmnopqrstuvwx，请帮我看看";
    const pem = `${["-----BEGIN", "RSA PRIVATE KEY-----"].join(" ")}\nMIIBOgIBAAJBAKfake\n${["-----END", "RSA PRIVATE KEY-----"].join(" ")}`;
    sessionFile(root, "transcripts", "sess-redact", [
      transcriptRow("user.message", { content: secret }, "2026-11-18T10:05:00.000Z"),
      transcriptRow("assistant.message", { content: `收到\n${pem}` }, "2026-11-18T10:06:00.000Z")
    ]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    scanCopilotRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    const rows = harness.deps.database.all<{ summary: string }>("SELECT summary FROM observation", []);
    const joined = rows.map(/** 拼摘要。 */ (row) => row.summary).join("\n");
    assert.equal(joined.includes("sk-abcdefghijklmnopqrstuvwx"), false);
    assert.equal(joined.includes("MIIBOgIBAAJBAKfake"), false);
    assert.equal(joined.includes("已隐去"), true);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
