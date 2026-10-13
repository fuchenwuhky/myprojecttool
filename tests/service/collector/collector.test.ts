import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { protectToFile } from "../../../packages/collectors/windows/config-protection.js";
import { OBSERVATION_MAX_BYTES, type ObservationPage } from "../../../packages/contracts/observation/observation.js";
import type { Source } from "../../../packages/contracts/identity/source.js";
import { readProtectedConfig, writeProtectedConfig, type ProtectedConfig } from "../../../packages/collectors/windows/config-store.js";
import { createSourceIdentity, digestOf, matchesIdentity } from "../../../packages/service/observations/identity.js";
import { startIngress, type Ingress } from "../../../packages/service/observations/ingress.js";
import { call, closeHarness, expectSuccess, helperScriptPath, openHarness, prepareProject, prepareSource } from "../harness.js";

/** 一次合法观察提交的测试内容；只含占位文字，不含真实会话内容。 */
function submission(sourceId: string, eventSequence: number): Record<string, unknown> {
  return { protocolVersion: "C01/1", sourceId, kind: "session_start", eventSequence,
    occurredAt: "2026-10-13T00:00:00.000Z", summary: "占位观察摘要", sessionRef: "会话-占位", bindingVersion: null };
}

test("来源身份至少 256 位且只保存核验表示", /** 验证秘密长度、加盐核验表示与恒定时间比较的判定。 */ () => {
  const identity = createSourceIdentity();
  assert.equal(Buffer.from(identity.secret, "base64url").length, 32);
  assert.match(identity.digest, /^[0-9a-f]{64}$/);
  assert.equal(matchesIdentity(identity.secret, identity.salt, identity.digest), true);
  assert.equal(matchesIdentity("错误的占位身份", identity.salt, identity.digest), false);
  assert.equal(matchesIdentity(identity.secret, identity.salt, "00".repeat(32)), false);
  assert.notEqual(digestOf(identity.secret, identity.salt), digestOf(identity.secret, createSourceIdentity().salt));
});

test("受保护配置写入后可读回且磁盘上不含明文", /** 验证当前用户范围保护、原子替换与明文不落盘。 */ () => {
  const harness = openHarness();
  try {
    const roots = harness.deps.collector?.roots;
    assert.ok(roots);
    const now = new Date().toISOString();
    const config: ProtectedConfig = { protocolVersion: "C01/1", sourceId: "source-placeholder",
      sourceIdentity: "占位无效身份不用于真实连接", port: 51234, allowedRoot: "受控 占位目录",
      confirmedSessions: ["会话-占位"], bindingVersion: null, issuedAt: now, expiresAt: now };
    writeProtectedConfig(helperScriptPath(), roots, config);
    assert.deepEqual(readProtectedConfig(helperScriptPath(), roots), config);
    const bytes = readFileSync(join(roots.run, "plugin-config.dat"));
    assert.equal(bytes.includes(Buffer.from(config.sourceIdentity, "utf8")), false);
  } finally {
    closeHarness(harness);
  }
});

test("固定助手拒绝配置根外路径、链接逃逸与通配符", /** 验证越界与链接绕出都在助手内被拒绝。 */ () => {
  const harness = openHarness();
  try {
    const roots = harness.deps.collector?.roots;
    assert.ok(roots);
    const outside = protectToFile(helperScriptPath(), roots.base, join(harness.workspace, "outside.dat"), "占位");
    assert.equal(outside.ok, false);
    assert.equal(outside.ok ? "" : outside.error, "SCOPE_DENIED");
    const outsideDirectory = join(harness.workspace, "外部目录");
    mkdirSync(outsideDirectory);
    symlinkSync(outsideDirectory, join(roots.run, "逃逸"), "junction");
    const escaped = protectToFile(helperScriptPath(), roots.base, join(roots.run, "逃逸", "x.dat"), "占位");
    assert.equal(escaped.ok, false);
    const wildcard = protectToFile(helperScriptPath(), roots.base, join(roots.run, "*.dat"), "占位");
    assert.equal(wildcard.ok, false);
  } finally {
    closeHarness(harness);
  }
});

test("固定助手拒绝未支持模式且不执行输入内容", /** 验证任意模式被拒绝，输入不会被当作命令执行。 */ () => {
  const harness = openHarness();
  try {
    const roots = harness.deps.collector?.roots;
    assert.ok(roots);
    const request = JSON.stringify({ mode: "exec", path: join(roots.run, "plugin-config.dat"), data: "Y21kIC9jIHdob2FtaQ==" });
    const execution = spawnSync("powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-File", helperScriptPath(), "-Root", roots.base],
      { input: request, encoding: "utf8", windowsHide: true, timeout: 20000 });
    assert.equal(execution.status, 0);
    assert.match(execution.stdout, /UNSUPPORTED_MODE/);
  } finally {
    closeHarness(harness);
  }
});

test("接收入口只接受回环内的合法单条观察并拒绝越界请求", /** 验证身份、来源、方法、大小与浏览器来源边界，落盘后才回复成功。 */ async () => {
  const harness = openHarness();
  let ingress: Ingress | undefined;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const sourceId = prepareSource(harness.deps, projectId);
    const roots = harness.deps.collector?.roots;
    assert.ok(roots);
    const config = readProtectedConfig(helperScriptPath(), roots);
    assert.equal(config.sourceId, sourceId);
    assert.equal(config.sourceIdentity.length >= 43, true);
    ingress = await startIngress(harness.deps.database);
    const url = `http://127.0.0.1:${ingress.port}/v1/observation`;
    const headers = { "content-type": "application/json", "x-c01-source-identity": config.sourceIdentity };
    const accepted = await fetch(url, { method: "POST", headers, body: JSON.stringify(submission(sourceId, 1)) });
    assert.equal(accepted.status, 200);
    const stored = await accepted.json() as { ok: boolean; pendingReview: boolean };
    assert.equal(stored.ok, true);
    assert.equal(stored.pendingReview, true);
    const duplicate = await fetch(url, { method: "POST", headers, body: JSON.stringify(submission(sourceId, 1)) });
    assert.equal((await duplicate.json() as { duplicate: boolean }).duplicate, true);
    const listed = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId }));
    assert.equal(listed.items.length, 1);
    assert.equal(listed.items[0]?.duplicateCount, 1);
    assert.equal(listed.items[0]?.summary, "占位观察摘要");
    const browser = await fetch(url, { method: "POST", headers: { ...headers, origin: "https://example.invalid" },
      body: JSON.stringify(submission(sourceId, 2)) });
    assert.equal(browser.status, 403);
    const anonymous = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(submission(sourceId, 2)) });
    assert.equal(anonymous.status, 403);
    const wrongIdentity = await fetch(url, { method: "POST",
      headers: { ...headers, "x-c01-source-identity": "A".repeat(43) }, body: JSON.stringify(submission(sourceId, 2)) });
    assert.equal(wrongIdentity.status, 403);
    const oversized = await fetch(url, { method: "POST", headers,
      body: JSON.stringify({ ...submission(sourceId, 2), summary: "甲".repeat(OBSERVATION_MAX_BYTES) }) });
    assert.equal(oversized.status, 413);
    const extraField = await fetch(url, { method: "POST", headers,
      body: JSON.stringify({ ...submission(sourceId, 2), data: { 任意字段: "内容" } }) });
    assert.equal(extraField.status, 400);
    const oldProtocol = await fetch(url, { method: "POST", headers,
      body: JSON.stringify({ ...submission(sourceId, 2), protocolVersion: "C00/1" }) });
    assert.equal(oldProtocol.status, 400);
    const wrongMethod = await fetch(url, { method: "GET", headers });
    assert.equal(wrongMethod.status, 404);
    const stillOne = expectSuccess<ObservationPage>(call(harness.deps, "observation.list", { projectId }));
    assert.equal(stillOne.items.length, 1);
    expectSuccess<Source>(call(harness.deps, "source.setEnabled", { projectId, sourceId, enabled: false },
      { expectedRevision: 2 }));
    const revoked = await fetch(url, { method: "POST", headers, body: JSON.stringify(submission(sourceId, 3)) });
    assert.equal(revoked.status, 403);
    assert.equal((await revoked.json() as { error: string }).error, "SOURCE_UNAVAILABLE");
    assert.equal(readProtectedConfig(helperScriptPath(), roots).sourceIdentity, "");
  } finally {
    await ingress?.close();
    closeHarness(harness);
  }
});
