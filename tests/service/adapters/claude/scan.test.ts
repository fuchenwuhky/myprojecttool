import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, closeHarness, expectSuccess, openHarness, prepareProject } from "../../harness.js";
import type { Source } from "../../../../packages/contracts/identity/source.js";
import { ingestClaudeTranscript } from "../../../../packages/collectors/claude/ingest.js";
import { scanClaudeRoot } from "../../../../packages/collectors/claude/scan.js";

/** 一行 user／assistant 会话记录；内容按实际 Claude Code 转写形状。 */
function line(type: "user" | "assistant", text: string, timestamp = "2026-11-02T10:00:00.000Z"): string {
  return JSON.stringify({ type, isSidechain: false, timestamp, sessionId: "s", uuid: "u",
    message: { role: type, content: [{ type: "text", text }] } });
}

/** 一条字符串内容的 user 行。 */
function plainLine(text: string): string {
  return JSON.stringify({ type: "user", isSidechain: false, timestamp: "2026-11-02T10:01:00.000Z",
    message: { role: "user", content: text } });
}

/** 侧链行与非消息行不应入库。 */
function ignoredLines(): readonly string[] {
  return [
    JSON.stringify({ type: "assistant", isSidechain: true, timestamp: "2026-11-02T10:02:00.000Z",
      message: { role: "assistant", content: [{ type: "text", text: "侧链内容" }] } }),
    JSON.stringify({ type: "mode", mode: "default", sessionId: "s" }),
    JSON.stringify({ type: "assistant", isSidechain: false, timestamp: "2026-11-02T10:03:00.000Z",
      message: { role: "assistant", content: [{ type: "tool_use", name: "Bash", input: { command: "ls" } }] } })
  ];
}

/** 注册一个工具名为 Claude、已启用的来源。 */
function registerClaudeSource(deps: Parameters<typeof prepareProject>[0], projectId: string): string {
  const project = deps.database.get<{ directory_grant_id: string }>("SELECT directory_grant_id FROM project WHERE id = ?",
    [projectId]);
  const grant = project ? deps.database.get<{ normalized_path: string }>("SELECT normalized_path FROM directory_grant WHERE id = ?",
    [project.directory_grant_id]) : undefined;
  if (!grant) throw new Error("PROJECT_GRANT_MISSING");
  const source = expectSuccess<Source>(call(deps, "source.register", { projectId, toolName: "Claude",
    toolVersion: "2.0", entryKind: "desktop-plugin", allowedRoot: grant.normalized_path }));
  expectSuccess<Source>(call(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  return source.id;
}

/** 在临时根下写一份会话日志。 */
function sessionFile(root: string, project: string, sessionId: string, rows: readonly string[]): string {
  const dir = join(root, project);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${sessionId}.jsonl`);
  writeFileSync(path, `${rows.join("\n")}\n`, "utf8");
  return path;
}

test("Claude 会话按会话入库，跳过侧链与非消息行且写入 occurred_at", /** 验证可见句入库与时间戳。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-claude-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerClaudeSource(harness.deps, projectId);
    sessionFile(root, "proj-a", "session-a", [line("user", "先看启动日志"), plainLine("纯字符串内容"), ...ignoredLines()]);
    sessionFile(root, "proj-b", "session-b", [line("assistant", "定位到配置读取")]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const result = scanClaudeRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(result.files, 2);
    assert.equal(result.stored, 3);
    const rows = harness.deps.database.all<{ summary: string; occurred_at: string | null }>(
      "SELECT summary, occurred_at FROM observation ORDER BY rowid", []);
    assert.deepEqual(rows.map(/** 取摘要。 */ (row) => row.summary).sort(),
      ["助手：定位到配置读取", "用户：先看启动日志", "用户：纯字符串内容"].sort());
    assert.equal(rows.every(/** 时间戳非空。 */ (row) => typeof row.occurred_at === "string" && row.occurred_at.length > 0), true);
    const joined = rows.map(/** 拼摘要。 */ (row) => row.summary).join("\n");
    assert.equal(/侧链内容|tool_activity|token_count/.test(joined), false);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("重扫同一偏移不入库，换偏移重扫只记重复", /** 验证去重与偏移。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-claude-dup-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerClaudeSource(harness.deps, projectId);
    sessionFile(root, "proj", "session-x", [line("user", "同一句话"), line("assistant", "同一句回复")]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const first = scanClaudeRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(first.stored, 2);
    const again = scanClaudeRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(again.stored, 0);
    const fresh = join(root, "offsets-2");
    mkdirSync(fresh, { recursive: true });
    const rescan = scanClaudeRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: fresh });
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
  const root = mkdtempSync(join(tmpdir(), "c03-claude-root-"));
  const outside = mkdtempSync(join(tmpdir(), "c03-claude-outside-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerClaudeSource(harness.deps, projectId);
    const outsideFile = join(outside, "session-out.jsonl");
    writeFileSync(outsideFile, `${line("user", "不该被读到")}\n`, "utf8");
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const result = ingestClaudeTranscript(harness.deps.database, { sourceId, sessionRef: "session-out",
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
  const root = mkdtempSync(join(tmpdir(), "c03-claude-redact-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerClaudeSource(harness.deps, projectId);
    const secretLine = "我的 key 是 sk-abcdefghijklmnopqrstuvwx，请帮我看看";
    const pemLine = `${["-----BEGIN", "RSA PRIVATE KEY-----"].join(" ")}\nMIIBOgIBAAJBAKfake\n${["-----END", "RSA PRIVATE KEY-----"].join(" ")}`;
    sessionFile(root, "proj", "session-redact", [line("user", secretLine), line("assistant", `收到\n${pemLine}`)]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    scanClaudeRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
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
