import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { planDotC01Migration, applyDotC01Migration } from "../../../packages/service/dotc01/migrate.js";
import { readDotC01 } from "../../../packages/service/dotc01/spec.js";
import { sha256Text } from "../../../packages/service/operations/file-operation.js";

/** 建临时项目根并在其中写 .c01 文件。 */
function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "c02-migrate-"));
  mkdirSync(join(root, ".c01"), { recursive: true });
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, ".c01", name), content, "utf8");
  return root;
}

/** 旧格式三文件：无 specVersion、project 用 id 别名、任职缺 model。 */
function legacyFiles(): Record<string, string> {
  return {
    "project.json": JSON.stringify({ id: "p0", name: "旧项目", createdAt: "2026-10-20T08:00:00.000Z" }),
    "roles.json": JSON.stringify({ roles: [{ id: "r0", role: "后端", agent: "dsh", startedAt: "2026-10-20T08:00:00.000Z", endedAt: null }] }),
    "nodes.json": JSON.stringify({ nodes: [{ id: "n0", name: "S0", status: "完成", ownerRoleId: "r0", updatedAt: "2026-10-20T08:00:00.000Z" }] })
  };
}

test("旧格式生成迁移计划并在隔离副本执行，原件有备份且回读为 v2", /** 验证迁移映射、备份 hash 与回读。 */ () => {
  const root = fixture(legacyFiles());
  try {
    const before = readDotC01(root);
    const plan = planDotC01Migration(before, root);
    assert.equal(plan.needed, true);
    assert.equal(plan.blocked, false);
    const result = applyDotC01Migration(root, plan, "req-1");
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const project = readFileSync(join(root, ".c01", "project.json"), "utf8");
    const parsed = JSON.parse(project) as { specVersion: number; projectId: string };
    assert.equal(parsed.specVersion, 2);
    assert.equal(parsed.projectId, "p0");
    const after = readDotC01(root);
    assert.equal(after.legacy, false);
    assert.deepEqual(after.issues, []);
    const backup = readFileSync(join(root, result.backupRef, "project.json"), "utf8");
    assert.equal(sha256Text(backup), result.hashes["project.json"] ?? "");
    assert.equal(backup, legacyFiles()["project.json"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("未知版本、缺文件与未知归属都阻止迁移，不猜测内容", /** 验证 blocked 分支与原因。 */ () => {
  const unknown = fixture({ ...legacyFiles(), "project.json": JSON.stringify({ specVersion: 9, id: "p0", name: "x", createdAt: "2026-10-20T08:00:00.000Z" }) });
  const missing = fixture({ "project.json": legacyFiles()["project.json"] ?? "" });
  const orphan = fixture({ ...legacyFiles(), "nodes.json": JSON.stringify({ nodes: [{ id: "n0", name: "S0", status: "完成", ownerRoleId: "r9", updatedAt: "2026-10-20T08:00:00.000Z" }] }) });
  try {
    assert.equal(planDotC01Migration(readDotC01(unknown), unknown).blocked, true);
    assert.equal(planDotC01Migration(readDotC01(missing), missing).blocked, true);
    const orphanPlan = planDotC01Migration(readDotC01(orphan), orphan);
    assert.equal(orphanPlan.blocked, true);
    assert.equal(orphanPlan.reason, "UNKNOWN_OWNER");
  } finally {
    rmSync(unknown, { recursive: true, force: true });
    rmSync(missing, { recursive: true, force: true });
    rmSync(orphan, { recursive: true, force: true });
  }
});

test("已为 v2 时不生成迁移，也不重复备份", /** 验证幂等边界。 */ () => {
  const root = fixture({
    "project.json": JSON.stringify({ specVersion: 2, projectId: "p1", name: "项目甲", createdAt: "2026-10-23T08:00:00.000Z" }),
    "roles.json": JSON.stringify({ specVersion: 2, roles: [] }),
    "nodes.json": JSON.stringify({ specVersion: 2, nodes: [] })
  });
  try {
    const plan = planDotC01Migration(readDotC01(root), root);
    assert.equal(plan.needed, false);
    assert.equal(plan.reason, "NO_MIGRATION_NEEDED");
    const result = applyDotC01Migration(root, plan, "req-2");
    assert.deepEqual(result, { ok: false, error: "NO_MIGRATION_NEEDED" });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
