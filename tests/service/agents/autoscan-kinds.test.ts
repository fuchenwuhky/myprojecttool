import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, closeHarness, expectSuccess, openHarness, prepareProject } from "../harness.js";
import type { Source } from "../../../packages/contracts/identity/source.js";
import type { ServiceDeps } from "../../../packages/service/runtime/dispatch.js";
import { readAgentRoots, runAgentAutoScan } from "../../../packages/service/agents/autoscan.js";
import { addAgentRoots, codexRootConflict, upsertAgentRoot } from "../../../packages/service/agents/roots.js";
import { toolAgentOf } from "../../../packages/service/agents/kinds.js";

/** transcripts 形态的一行事件。 */
function copilotRow(type: string, data: Record<string, unknown>, timestamp: string): string {
  return JSON.stringify({ type, data, id: "e1", timestamp, parentId: null });
}

/** 一份 Copilot transcripts 样本：一问一答，另带不应入库的会话行。 */
function copilotRows(): readonly string[] {
  return [
    copilotRow("session.start", { sessionId: "sess-copilot", startTime: "2026-11-18T10:00:00.000Z" },
      "2026-11-18T10:00:00.000Z"),
    copilotRow("user.message", { content: "自动链-Copilot 用户句" }, "2026-11-18T10:01:00.000Z"),
    copilotRow("assistant.message", { messageId: "m1", content: "自动链-Copilot 助手句" }, "2026-11-18T10:02:00.000Z")
  ];
}

/** 写一份 Copilot 会话目录并返回其根。 */
function writeCopilotSession(root: string): string {
  const dir = join(root, "copilot");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "sess-copilot.jsonl"), `${copilotRows().join("\n")}\n`, "utf8");
  return dir;
}

/** 某来源最近一批扫描的重复计数。 */
function lastDuplicatesOf(deps: ServiceDeps, sourceId: string): number {
  const row = deps.database.get<{ duplicates: number }>(
    "SELECT duplicates FROM scan_batch WHERE source_id = ? ORDER BY started_at DESC, id DESC LIMIT 1", [sourceId]);
  return row?.duplicates ?? 0;
}

/** 一行 Cursor 可见发言。 */
function cursorLine(text: string): string {
  return JSON.stringify({ role: "user", message: { content: [{ type: "text", text }] } });
}

/** 一行 Claude 可见发言。 */
function claudeLine(text: string): string {
  return JSON.stringify({ type: "user", isSidechain: false, timestamp: "2026-11-04T08:00:00.000Z",
    message: { role: "user", content: [{ type: "text", text }] } });
}

/** 一行反重力可见发言。 */
function antigravityLine(text: string): string {
  return JSON.stringify({ type: "USER_INPUT", content: text, step_index: 1, created_at: "2026-11-04T08:01:00.000Z" });
}

/** 一行 Codex 会话（新那套）可见发言。 */
function codexSessionLine(text: string): string {
  return JSON.stringify({ type: "response_item", ordinal: 1, timestamp: "2026-11-04T08:02:00.000Z",
    payload: { type: "message", role: "user", content: [{ text }] } });
}

/** 一行旧 Codex 日志。 */
function codexLegacyLine(): string {
  return JSON.stringify({ timestamp: "2026-11-04T08:03:00.000Z", ordinal: 1, type: "event_msg",
    payload: { type: "task_started" } });
}

/** 注册一个已启用来源；工具名按各家真实名字。 */
function registerSource(deps: ServiceDeps, projectId: string, toolName: string): string {
  const project = deps.database.get<{ directory_grant_id: string }>("SELECT directory_grant_id FROM project WHERE id = ?",
    [projectId]);
  const grant = project ? deps.database.get<{ normalized_path: string }>("SELECT normalized_path FROM directory_grant WHERE id = ?",
    [project.directory_grant_id]) : undefined;
  if (!grant) throw new Error("PROJECT_GRANT_MISSING");
  const source = expectSuccess<Source>(call(deps, "source.register", { projectId, toolName,
    toolVersion: "1.0", entryKind: "desktop-plugin", allowedRoot: grant.normalized_path }));
  expectSuccess<Source>(call(deps, "source.setEnabled", { projectId, sourceId: source.id, enabled: true },
    { expectedRevision: 1 }));
  return source.id;
}

/** 写一份会话文件并返回其根目录。 */
function writeSession(root: string, kind: string, text: string): string {
  const dir = join(root, kind);
  if (kind === "cursor") {
    mkdirSync(join(dir, "sess-a"), { recursive: true });
    writeFileSync(join(dir, "sess-a", "t.jsonl"), `${cursorLine(text)}\n`, "utf8");
  } else if (kind === "claude") {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "sess-b.jsonl"), `${claudeLine(text)}\n`, "utf8");
  } else if (kind === "antigravity") {
    mkdirSync(join(dir, "sess-c"), { recursive: true });
    writeFileSync(join(dir, "sess-c", "transcript.jsonl"), `${antigravityLine(text)}\n`, "utf8");
  } else if (kind === "codex-sessions") {
    mkdirSync(join(dir, "sess-d"), { recursive: true });
    writeFileSync(join(dir, "sess-d", "rollout-1.jsonl"), `${codexSessionLine(text)}\n`, "utf8");
  } else {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "rollout-legacy.jsonl"), `${codexLegacyLine()}\n`, "utf8");
  }
  return dir;
}

/** 写 agent-roots.json。 */
function writeRoots(dataDirectory: string, roots: readonly { sourceId: string; agent: string; rootDir: string }[]): void {
  writeFileSync(join(dataDirectory, "agent-roots.json"), JSON.stringify({ roots }), "utf8");
}

/** 统计某来源的观察条数。 */
function countOf(deps: ServiceDeps, sourceId: string): number {
  const row = deps.database.get<{ n: number }>("SELECT COUNT(*) AS n FROM observation WHERE source_id = ?", [sourceId]);
  return row?.n ?? 0;
}

test("四类新采集器接入自动链：首跑入库、二跑不重复、偏移目录各自独立", /** 验证四类分派与偏移。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-autoscan-kinds-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const kinds = [["cursor", "Cursor"], ["claude", "Claude"], ["antigravity", "Gemini / Antigravity"],
      ["codex-sessions", "Codex CLI"]] as const;
    const roots = kinds.map(/** 每类一个来源与根。 */ ([kind, toolName]) => ({
      sourceId: registerSource(harness.deps, projectId, toolName), agent: kind, rootDir: writeSession(root, kind, `自动链-${kind}`)
    }));
    writeRoots(harness.dataDirectory, roots);
    const first = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(first.roots, 4);
    assert.equal(first.stored, 4);
    for (const item of roots) assert.equal(countOf(harness.deps, item.sourceId), 1);
    for (const item of roots) {
      assert.equal(existsSync(join(harness.dataDirectory, `${item.agent}-offsets`, item.sourceId)), true);
    }
    const second = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(second.stored, 0);
    for (const item of roots) rmSync(join(harness.dataDirectory, `${item.agent}-offsets`, item.sourceId), { recursive: true, force: true });
    const third = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(third.stored, 0);
    for (const item of roots) assert.equal(countOf(harness.deps, item.sourceId), 1);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("坏登记进 failed 不影响其他登记，停用来源被跳过", /** 验证失败隔离与停用过滤。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-autoscan-bad-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const good = registerSource(harness.deps, projectId, "Cursor");
    const bad = registerSource(harness.deps, projectId, "Claude");
    const off = registerSource(harness.deps, projectId, "Codex CLI");
    const revision = harness.deps.database.get<{ revision: number }>("SELECT revision FROM source WHERE id = ?", [off])?.revision ?? 1;
    expectSuccess<Source>(call(harness.deps, "source.setEnabled", { projectId, sourceId: off, enabled: false },
      { expectedRevision: revision }));
    writeRoots(harness.dataDirectory, [
      { sourceId: good, agent: "cursor", rootDir: writeSession(root, "cursor", "坏根旁边仍入库") },
      { sourceId: bad, agent: "claude", rootDir: join(root, "missing-root") },
      { sourceId: off, agent: "codex-sessions", rootDir: writeSession(root, "codex-sessions", "停用不入库") }
    ]);
    const result = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(result.stored, 1);
    assert.deepEqual(result.failed, [bad]);
    assert.equal(countOf(harness.deps, good), 1);
    assert.equal(countOf(harness.deps, bad), 0);
    assert.equal(countOf(harness.deps, off), 0);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("Codex 新旧两套指向同一目录被拦截，旧类型之间不拦", /** 验证双跑冲突与归一比较。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c03-autoscan-conflict-"));
  try {
    assert.equal(upsertAgentRoot(root, { sourceId: "s1", agent: "codex", rootDir: "D:/Shared/Root" })?.length, 1);
    assert.equal(codexRootConflict(root, { sourceId: "s2", agent: "codex-sessions", rootDir: "d:\\shared\\root\\" }), true);
    assert.equal(upsertAgentRoot(root, { sourceId: "s2", agent: "codex-sessions", rootDir: "d:\\shared\\root\\" }), null);
    assert.equal(readAgentRoots(root).length, 1);
    const reversed = mkdtempSync(join(tmpdir(), "c03-autoscan-conflict2-"));
    try {
      assert.equal(upsertAgentRoot(reversed, { sourceId: "s3", agent: "codex-sessions", rootDir: "D:/Same" })?.length, 1);
      assert.equal(upsertAgentRoot(reversed, { sourceId: "s4", agent: "codex", rootDir: "D:/Same/" }), null);
      assert.equal(addAgentRoots(reversed, [{ sourceId: "s4", agent: "codex", rootDir: "D:/Same/" }]), null);
    } finally {
      rmSync(reversed, { recursive: true, force: true });
    }
    const pair = mkdtempSync(join(tmpdir(), "c03-autoscan-pair-"));
    try {
      assert.equal(addAgentRoots(pair, [
        { sourceId: "s5", agent: "codex", rootDir: "D:/One" },
        { sourceId: "s6", agent: "qoder", rootDir: "D:/One" }
      ])?.length, 2);
      assert.equal(addAgentRoots(pair, [
        { sourceId: "s7", agent: "codex", rootDir: "D:/Two" },
        { sourceId: "s8", agent: "codex-sessions", rootDir: "D:/Two" }
      ]), null);
    } finally {
      rmSync(pair, { recursive: true, force: true });
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("agent.setRoot 拒绝未知类型，杂项目录给 ROOT_CONFLICT 且都不落盘", /** 验证分派白名单与冲突原因。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerSource(harness.deps, projectId, "Cursor");
    const before = existsSync(join(harness.dataDirectory, "agent-roots.json"));
    const unknown = call(harness.deps, "agent.setRoot", { projectId, sourceId, agent: "unknown", rootDir: "D:/x" });
    assert.equal(unknown.ok, false);
    assert.equal(unknown.ok === false ? unknown.error : "", "INVALID_INPUT");
    assert.equal(existsSync(join(harness.dataDirectory, "agent-roots.json")), before);
    expectSuccess(call(harness.deps, "agent.setRoot", { projectId, sourceId, agent: "codex", rootDir: "D:/Shared" }));
    const conflict = call(harness.deps, "agent.setRoot", { projectId, sourceId, agent: "codex-sessions", rootDir: "d:/shared/" });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.ok === false ? conflict.error : "", "ROOT_CONFLICT");
    assert.equal(readFileSync(join(harness.dataDirectory, "agent-roots.json"), "utf8").includes("codex-sessions"), false);
  } finally {
    closeHarness(harness);
  }
});

test("旧三条路由保持原样：qoder 与旧 codex 仍走旧适配器", /** 验证旧路由回归。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-autoscan-legacy-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const qoder = registerSource(harness.deps, projectId, "Qoder");
    const codex = registerSource(harness.deps, projectId, "Codex CLI");
    writeRoots(harness.dataDirectory, [
      { sourceId: qoder, agent: "qoder", rootDir: join(root, "qoder") },
      { sourceId: codex, agent: "codex", rootDir: writeSession(root, "codex", "") }
    ]);
    const qoderDir = join(root, "qoder", "s1");
    mkdirSync(qoderDir, { recursive: true });
    writeFileSync(join(qoderDir, "seg.jsonl"), JSON.stringify({ ts: "2026-11-04T08:04:00+08:00", seq: 1, type: "tool.call", data: {} }), "utf8");
    const result = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(result.roots, 2);
    assert.equal(result.stored >= 2, true);
    assert.equal(result.failed.length, 0);
    assert.equal(existsSync(join(harness.dataDirectory, "qoder-offsets", qoder)), true);
    assert.equal(existsSync(join(harness.dataDirectory, "codex-offsets", codex)), true);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("Copilot 接入自动链：首跑入库、二跑去重、偏移独立、停用与坏根隔离", /** 验证 copilot 分派、去重与隔离。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-autoscan-copilot-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const enabled = registerSource(harness.deps, projectId, "Copilot");
    const off = registerSource(harness.deps, projectId, "Copilot");
    const bad = registerSource(harness.deps, projectId, "Copilot");
    const revision = harness.deps.database.get<{ revision: number }>("SELECT revision FROM source WHERE id = ?", [off])?.revision ?? 1;
    expectSuccess<Source>(call(harness.deps, "source.setEnabled", { projectId, sourceId: off, enabled: false },
      { expectedRevision: revision }));
    assert.equal(toolAgentOf("copilot"), "copilot");
    writeRoots(harness.dataDirectory, [
      { sourceId: enabled, agent: "copilot", rootDir: writeCopilotSession(root) },
      { sourceId: off, agent: "copilot", rootDir: writeCopilotSession(join(root, "off")) },
      { sourceId: bad, agent: "copilot", rootDir: join(root, "missing-root") }
    ]);
    const first = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(first.roots, 3);
    assert.equal(first.stored, 2);
    assert.deepEqual(first.failed, [bad]);
    assert.equal(countOf(harness.deps, enabled), 2);
    assert.equal(countOf(harness.deps, off), 0);
    assert.equal(countOf(harness.deps, bad), 0);
    assert.equal(existsSync(join(harness.dataDirectory, "copilot-offsets", enabled)), true);
    assert.equal(existsSync(join(harness.dataDirectory, "cursor-offsets", enabled)), false);
    const second = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(second.stored, 0);
    assert.equal(countOf(harness.deps, enabled), 2);
    rmSync(join(harness.dataDirectory, "copilot-offsets", enabled), { recursive: true, force: true });
    const third = runAgentAutoScan(harness.deps.database, harness.dataDirectory);
    assert.equal(third.stored, 0);
    assert.equal(lastDuplicatesOf(harness.deps, enabled), 2);
    assert.equal(countOf(harness.deps, enabled), 2);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});

test("agent.setRoot 接受 copilot 并落盘，未知 kind 仍失败", /** 验证分派白名单放行 copilot。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c03-autoscan-copilot-root-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = registerSource(harness.deps, projectId, "Copilot");
    expectSuccess(call(harness.deps, "agent.setRoot", { projectId, sourceId, agent: "copilot", rootDir: root }));
    assert.equal(readFileSync(join(harness.dataDirectory, "agent-roots.json"), "utf8").includes('"copilot"'), true);
    const unknown = call(harness.deps, "agent.setRoot", { projectId, sourceId, agent: "unknown", rootDir: root });
    assert.equal(unknown.ok, false);
    assert.equal(unknown.ok === false ? unknown.error : "", "INVALID_INPUT");
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
