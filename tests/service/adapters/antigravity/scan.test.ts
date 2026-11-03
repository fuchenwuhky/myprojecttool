import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, closeHarness, expectSuccess, openHarness, prepareProject } from "../../harness.js";
import type { Source } from "../../../../packages/contracts/identity/source.js";
import { findToolByToolName } from "../../../../packages/collectors/registry/tools.js";
import { ingestAntigravityTranscript } from "../../../../packages/collectors/antigravity/ingest.js";
import { scanAntigravityRoot } from "../../../../packages/collectors/antigravity/scan.js";

/** 一步反重力转写记录；字段名与真实 transcript.jsonl 一致。 */
function step(record: Record<string, unknown>): string {
  return JSON.stringify(record);
}

/** 用户输入行：真实文件把请求包在 USER_REQUEST 里，元数据另起一段。 */
function userLine(text: string, at = "2026-11-03T09:00:00+08:00"): string {
  const content = `<USER_REQUEST>\n${text}\n</USER_REQUEST>\n`
    + `<ADDITIONAL_METADATA>\nThe current local time is: ${at}.\n</ADDITIONAL_METADATA>`;
  return step({ step_index: 1, source: "USER_EXPLICIT", type: "USER_INPUT", status: "DONE", created_at: at, content });
}

/** 助手可见回复行。 */
function assistantLine(text: string, at = "2026-11-03T09:01:00+08:00"): string {
  return step({ step_index: 2, source: "MODEL", type: "PLANNER_RESPONSE", status: "DONE", created_at: at, content: text });
}

/** 工具面与系统面行：都不该入库。 */
function ignoredLines(): readonly string[] {
  const at = "2026-11-03T09:02:00+08:00";
  return [
    step({ step_index: 3, source: "MODEL", type: "GENERIC", status: "DONE", created_at: at,
      content: "Created At: 2026-11-03T09:02:00+08:00\nUsing prompt: 内部提示词" }),
    step({ step_index: 4, source: "SYSTEM", type: "SYSTEM_MESSAGE", status: "DONE", created_at: at,
      content: "system checkpoint" }),
    step({ step_index: 5, source: "MODEL", type: "PLANNER_RESPONSE", status: "DONE", created_at: at,
      thinking: "模型内部推理", tool_calls: [{ name: "run_command", args: "{}" }],
      input_tokens: 100, output_tokens: 20, cache_read_tokens: 0 })
  ];
}

/** 注册一个工具名为“反重力”的已启用来源。 */
function registerAntigravitySource(deps: Parameters<typeof prepareProject>[0], projectId: string): string {
  const project = deps.database.get<{ directory_grant_id: string }>("SELECT directory_grant_id FROM project WHERE id = ?",
    [projectId]);
  const grant = project ? deps.database.get<{ normalized_path: string }>("SELECT normalized_path FROM directory_grant WHERE id = ?",
    [project.directory_grant_id]) : undefined;
  if (!grant) throw new Error("PROJECT_GRANT_MISSING");
  const source = expectSuccess<Source>(call(deps, "source.register", { projectId, toolName: "反重力",
    toolVersion: "1.0", entryKind: "desktop-app", allowedRoot: grant.normalized_path }));
  expectSuccess<Source>(call(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  return source.id;
}

/** 按真实布局写一份会话转写：<root>/<会话 id>/.system_generated/logs/transcript.jsonl。 */
function transcriptFile(root: string, sessionId: string, rows: readonly string[]): string {
  const dir = join(root, sessionId, ".system_generated", "logs");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, "transcript.jsonl");
  writeFileSync(path, `${rows.join("\n")}\n`, "utf8");
  return path;
}

test("反重力按会话入库，只收用户与助手可见句", /** 验证可见句入库、系统与工具面跳过、时间与摘要口径。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-ag-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerAntigravitySource(harness.deps, projectId);
    transcriptFile(root, "162f682c-765b-44ec-a8bf-7d4df4c7d735",
      [userLine("先看启动日志"), assistantLine("定位到配置读取"), ...ignoredLines()]);
    transcriptFile(root, "a10ee53e-0f29-4772-99a0-1733ac1d525e", [assistantLine("第二段会话回复")]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const result = scanAntigravityRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(result.files, 2);
    assert.equal(result.stored, 3);
    const rows = harness.deps.database.all<{ summary: string; occurred_at: string | null; session_ref: string }>(
      "SELECT summary, occurred_at, session_ref FROM observation ORDER BY rowid", []);
    assert.deepEqual(rows.map(/** 取摘要。 */ (row) => row.summary).sort(),
      ["助手：定位到配置读取", "助手：第二段会话回复", "用户：先看启动日志"].sort());
    assert.equal(rows.every(/** 时间戳非空。 */ (row) => typeof row.occurred_at === "string" && row.occurred_at.length > 0), true);
    assert.equal(rows.some(/** 会话标识取会话目录名。 */ (row) => row.session_ref === "162f682c-765b-44ec-a8bf-7d4df4c7d735"), true);
    const joined = rows.map(/** 拼摘要。 */ (row) => row.summary).join("\n");
    assert.equal(/USER_REQUEST|ADDITIONAL_METADATA|内部推理|内部提示词|system checkpoint|tool_calls|input_tokens/.test(joined), false);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("重扫同一偏移不入库，换偏移重扫只记重复", /** 验证去重与偏移语义。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-ag-dup-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerAntigravitySource(harness.deps, projectId);
    transcriptFile(root, "session-x", [userLine("同一句话"), assistantLine("同一句回复")]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const first = scanAntigravityRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(first.stored, 2);
    const again = scanAntigravityRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
    assert.equal(again.stored, 0);
    const fresh = join(root, "offsets-2");
    mkdirSync(fresh, { recursive: true });
    const rescan = scanAntigravityRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: fresh });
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
  const root = mkdtempSync(join(tmpdir(), "c03-ag-root-"));
  const outside = mkdtempSync(join(tmpdir(), "c03-ag-outside-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerAntigravitySource(harness.deps, projectId);
    const outsideFile = join(outside, "transcript.jsonl");
    writeFileSync(outsideFile, `${userLine("不该被读到")}\n`, "utf8");
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    const result = ingestAntigravityTranscript(harness.deps.database, { sourceId, sessionRef: "outside",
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
  const root = mkdtempSync(join(tmpdir(), "c03-ag-redact-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerAntigravitySource(harness.deps, projectId);
    const secretLine = "我的 key 是 sk-abcdefghijklmnopqrstuvwx，请帮我看看";
    const pem = ["-----BEGIN", "RSA PRIVATE KEY-----", "MIIBOgIBAAJBAKfake", "-----END", "RSA PRIVATE KEY-----"].join(" ");
    transcriptFile(root, "session-redact", [userLine(secretLine), assistantLine(`收到 ${pem}`)]);
    const offsets = join(root, "offsets");
    mkdirSync(offsets, { recursive: true });
    scanAntigravityRoot(harness.deps.database, { sourceId, rootDir: root, offsetDir: offsets });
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

test("“反重力”这个工具名认到已登记的 gemini 项", /** 验证别名映射，不新增 TOOL_AGENTS。 */ () => {
  const tool = findToolByToolName("反重力");
  assert.equal(tool?.agent, "gemini");
  assert.equal(tool?.format, "antigravity-brain-json-v1");
});
