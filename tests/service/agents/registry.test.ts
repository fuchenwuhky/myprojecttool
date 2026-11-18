import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findTool, TOOL_REGISTRY } from "../../../packages/collectors/registry/tools.js";
import { newestSessionDir, newestSessionDirs } from "../../../packages/service/agents/autoconnect.js";
import { call, closeHarness, expectSuccess, openHarness, prepareProject } from "../harness.js";

test("已声明工具各自登记格式与许可，未实证能力保持未验证", /** 验证工具登记口径（含 Cursor／Claude／Copilot 三家）。 */ () => {
  const agents = TOOL_REGISTRY.map(/** 取工具类型。 */ (tool) => tool.agent);
  assert.deepEqual(agents, ["qoder", "codex", "gemini", "cursor", "claude", "copilot", "dsh"]);
  const formats = TOOL_REGISTRY.map(/** 取日志格式。 */ (tool) => tool.format);
  assert.deepEqual(formats, ["qoder-session-jsonl-v1", "codex-rollout-jsonl-v1", "antigravity-brain-json-v1",
    "cursor-agent-transcript-jsonl-v1", "claude-code-transcript-jsonl-v1", "copilot-chat-jsonl-v1",
    "c01-plugin-observation-v1"]);
  for (const tool of TOOL_REGISTRY) {
    assert.ok(tool.license.length > 0);
    assert.equal(tool.capabilities.backfill, "unsupported");
    assert.notEqual(tool.capabilities.eventIdentity, "verified");
    assert.notEqual(tool.capabilities.stageRecognition, "verified");
    assert.notEqual(tool.capabilities.fieldSummary, "verified");
  }
  assert.equal(findTool("gemini")?.licenseStatus, "unknown");
  assert.equal(findTool("dsh")?.licenseStatus, "declared");
  assert.equal(findTool("unknown"), null);
});

test("来源登记保存版本并按工具登记补格式与许可", /** 验证版本来自登记、格式与许可取登记默认值、能力仍未验证。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const registered = expectSuccess<{ toolVersion: string; format: string; licenseStatus: string;
      capabilities: Record<string, string> }>(call(harness.deps, "source.register", { projectId,
      toolName: "Qoder", toolVersion: "0.8.0", entryKind: "desktop-log" }));
    assert.equal(registered.toolVersion, "0.8.0");
    assert.equal(registered.format, "qoder-session-jsonl-v1");
    assert.equal(registered.licenseStatus, "unknown");
    assert.equal(registered.capabilities.eventIdentity, "unverified");
  } finally {
    closeHarness(harness);
  }
});

test("每个工具按修改时间至少纳入两个会话候选", /** 验证不只取最新一个会话。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-candidates-"));
  try {
    ["s1", "s2", "s3"].forEach(/** 造三个不同修改时间的会话目录。 */ (name, index) => {
      const dir = join(root, name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "log.jsonl"), "{}\n", "utf8");
      const time = new Date(Date.now() - (index + 1) * 60_000);
      utimesSync(dir, time, time);
    });
    const dirs = newestSessionDirs(root, 2);
    assert.equal(dirs.length, 2);
    assert.equal(dirs[0], join(root, "s1"));
    assert.equal(dirs[1], join(root, "s2"));
    assert.equal(newestSessionDir(root), join(root, "s1"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
