import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, closeHarness, expectSuccess, openHarness, prepareProject } from "../../harness.js";
import type { Source } from "../../../../packages/contracts/identity/source.js";
import { findToolByToolName } from "../../../../packages/collectors/registry/tools.js";
import { ingestCodexTranscript } from "../../../../packages/collectors/codex/ingest.js";
import { scanCodexSessions } from "../../../../packages/collectors/codex/scan.js";

/** 一行 rollout 记录；字段名与真实文件一致。 */
function row(type: string, payload: Record<string, unknown>, at = "2026-11-03T20:00:00.000Z"): string {
  return JSON.stringify({ timestamp: at, type, payload });
}

/** 一条可见消息；用户用 input_text，助手用 output_text。 */
function message(role: "user" | "assistant" | "developer", text: string, at = "2026-11-03T20:00:00.000Z"): string {
  const kind = role === "assistant" ? "output_text" : "input_text";
  return row("response_item", { type: "message", role, content: [{ type: kind, text }] }, at);
}

/** 系统注入与工具面行：都不该入库。 */
function ignoredLines(): readonly string[] {
  return [
    message("developer", "<app-context>\n# Codex desktop context\n</app-context>"),
    message("user", "<environment_context>\n  <cwd>C:\\Users\\x</cwd>\n</environment_context>"),
    message("user", '<external_codex_apps_open_page>{"page_id":null}</external_codex_apps_open_page>'),
    row("response_item", { type: "reasoning", summary: [] }),
    row("response_item", { type: "custom_tool_call", name: "shell", input: "{}" }),
    row("event_msg", { type: "token_count", info: {} }),
    row("turn_context", { turn_id: "t1", cwd: "C:\\x" })
  ];
}

/** 注册一个工具名为 Codex 的已启用来源。 */
function registerCodexSource(deps: Parameters<typeof prepareProject>[0], projectId: string): string {
  const project = deps.database.get<{ directory_grant_id: string }>("SELECT directory_grant_id FROM project WHERE id = ?",
    [projectId]);
  const grant = project ? deps.database.get<{ normalized_path: string }>("SELECT normalized_path FROM directory_grant WHERE id = ?",
    [project.directory_grant_id]) : undefined;
  if (!grant) throw new Error("PROJECT_GRANT_MISSING");
  const source = expectSuccess<Source>(call(deps, "source.register", { projectId, toolName: "Codex",
    toolVersion: "0.9", entryKind: "desktop-app", allowedRoot: grant.normalized_path }));
  expectSuccess<Source>(call(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  return source.id;
}

/** 按真实布局写一份 rollout：<root>/<年>/<月>/<日>/rollout-<时间>-<会话 id>.jsonl。 */
function rolloutFile(root: string, name: string, rows: readonly string[]): string {
  const dir = join(root, "2026", "11", "03");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  writeFileSync(path, `${rows.join("\n")}\n`, "utf8");
  return path;
}

test("Codex 按会话入库，只收用户与助手可见句", /** 验证可见句入库、系统注入与工具面跳过、时间与摘要口径。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-codex-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerCodexSource(harness.deps, projectId);
    rolloutFile(root, "rollout-2026-11-03T20-00-00-01a143e3-5346-7143-9ef2-adfc16755789.jsonl",
      [message("user", "先看启动日志"), message("assistant", "定位到配置读取"), ...ignoredLines()]);
    rolloutFile(root, "rollout-2026-11-03T21-00-00-0b8e7b20-8572-ed03-c36f-1a2b3c4d5e6f.jsonl",
      [message("assistant", "第二段会话回复")]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const result = scanCodexSessions(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(result.files, 2);
    assert.equal(result.stored, 3);
    const rows = harness.deps.database.all<{ summary: string; occurred_at: string | null; session_ref: string }>(
      "SELECT summary, occurred_at, session_ref FROM observation ORDER BY rowid", []);
    assert.deepEqual(rows.map(/** 取摘要。 */ (item) => item.summary).sort(),
      ["助手：定位到配置读取", "助手：第二段会话回复", "用户：先看启动日志"].sort());
    assert.equal(rows.every(/** 时间戳非空。 */ (item) => typeof item.occurred_at === "string" && item.occurred_at.length > 0), true);
    assert.equal(rows.some(/** 会话标识取文件名里的会话 id。 */ (item) => item.session_ref === "01a143e3-5346-7143-9ef2-adfc16755789"), true);
    const joined = rows.map(/** 拼摘要。 */ (item) => item.summary).join("\n");
    assert.equal(/environment_context|app-context|external_codex|reasoning|token_count|turn_context|custom_tool_call/.test(joined), false);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("重扫同一偏移不入库，换偏移重扫只记重复", /** 验证去重与偏移语义。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-codex-dup-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerCodexSource(harness.deps, projectId);
    rolloutFile(root, "rollout-2026-11-03T20-00-00-01a143e3-5346-7143-9ef2-adfc16755789.jsonl",
      [message("user", "同一句话"), message("assistant", "同一句回复")]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const first = scanCodexSessions(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(first.stored, 2);
    const again = scanCodexSessions(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(again.stored, 0);
    const fresh = join(root, "offsets-2");
    mkdirSync(fresh, { recursive: true });
    const rescan = scanCodexSessions(harness.deps.database, { sourceId, rootDir: root, offsetDir: fresh });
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
  const root = mkdtempSync(join(tmpdir(), "c03-codex-root-"));
  const outside = mkdtempSync(join(tmpdir(), "c03-codex-outside-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerCodexSource(harness.deps, projectId);
    const outsideFile = join(outside, "rollout-outside.jsonl");
    writeFileSync(outsideFile, `${message("user", "不该被读到")}\n`, "utf8");
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const result = ingestCodexTranscript(harness.deps.database, { sourceId, sessionRef: "outside",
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

test("夹具里的假凭据入库前被打码", /** 验证密钥与私钥不落库。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-codex-redact-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerCodexSource(harness.deps, projectId);
    const secretLine = "我的 key 是 sk-abcdefghijklmnopqrstuvwx，请帮我看看";
    const pem = ["-----BEGIN", "RSA PRIVATE KEY-----", "MIIBOgIBAAJBAKfake", "-----END", "RSA PRIVATE KEY-----"].join(" ");
    rolloutFile(root, "rollout-2026-11-03T22-00-00-01a143e3-5346-7143-9ef2-adfc16755789.jsonl",
      [message("user", secretLine), message("assistant", `收到 ${pem}`)]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    scanCodexSessions(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    const rows = harness.deps.database.all<{ summary: string }>("SELECT summary FROM observation", []);
    const joined = rows.map(/** 拼摘要。 */ (item) => item.summary).join("\n");
    assert.equal(joined.includes("sk-abcdefghijklmnopqrstuvwx"), false);
    assert.equal(joined.includes("MIIBOgIBAAJBAKfake"), false);
    assert.equal(joined.includes("已隐去"), true);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("Codex 这个工具名认到已登记的 codex 项", /** 验证别名映射，不新增 TOOL_AGENTS。 */ () => {
  const tool = findToolByToolName("Codex");
  assert.equal(tool?.agent, "codex");
  assert.equal(tool?.format, "codex-rollout-jsonl-v1");
});
