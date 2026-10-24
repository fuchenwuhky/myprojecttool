import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { saveDocOperation } from "../../../packages/service/docs/save.js";
import { recoverFileOperation, sha256Text, SimulatedCrash } from "../../../packages/service/operations/file-operation.js";
import { applyDotC01Migration, backupMigrationDatabase, planDotC01Migration } from "../../../packages/service/dotc01/migrate.js";
import { readDotC01, writeDotC01 } from "../../../packages/service/dotc01/spec.js";
import { dispatch } from "../../../packages/service/runtime/dispatch.js";
import { call, closeHarness, context, envelope, expectFailure, expectSuccess, openHarness, prepareProject,
  reopenHarness, type Harness } from "../harness.js";

/** 读取调用方当前能看到的最新修订；路径从未保存过时为 0。 */
function latestRevision(harness: Harness, projectId: string, params: Record<string, unknown>): number {
  const path = typeof params.path === "string" ? params.path : "";
  const row = harness.deps.database.get<{ revision: number }>(
    "SELECT revision FROM doc_version WHERE project_id = ? AND path = ? ORDER BY revision DESC LIMIT 1", [projectId, path]);
  return row?.revision ?? 0;
}

/** 通过真实派发入口保存文档；重放时必须指定与首次相同的修订。 */
function save(harness: Harness, projectId: string, params: Record<string, unknown>,
  options: { readonly requestId?: string; readonly expectedRevision?: number } = {}) {
  const pinned = { expectedRevision: options.expectedRevision ?? latestRevision(harness, projectId, params) };
  const full = options.requestId === undefined ? pinned : { ...pinned, requestId: options.requestId };
  return call(harness.deps, "docs.save", { projectId, ...params }, full);
}

/** 直接调用服务函数，便于在阶段间注入真实文件变化与中断。 */
function direct(harness: Harness, projectId: string, ...rest: [Record<string, unknown>, string,
  { afterStage?: (stage: string) => void; afterRename?: () => void }?]) {
  const [params, requestId, hooks] = rest;
  const expectedRevision = latestRevision(harness, projectId, params);
  return saveDocOperation({ database: harness.deps.database, request: envelope("docs.save",
    { projectId, ...params }, { requestId, expectedRevision }), root: harness.workspace, entry: "diagnostic-window",
    subject: "diagnostic-window", hooks: hooks as never });
}

/** 写一份 v1 文档，返回其 sha256。 */
function seedDoc(harness: Harness, projectId: string): string {
  const created = expectSuccess<{ sha256: string }>(save(harness, projectId,
    { path: "docs/a.md", content: "v1", intent: "newDraft", newPath: "docs/a.md" }));
  return created.sha256;
}

/** 建旧格式三文件夹具，返回根目录。 */
function legacyFixture(): string {
  const root = mkdtempSync(join(tmpdir(), "c02-rework-"));
  mkdirSync(join(root, ".c01"), { recursive: true });
  writeFileSync(join(root, ".c01", "project.json"), JSON.stringify({ id: "p0", name: "original",
    createdAt: "2026-10-20T08:00:00.000Z" }), "utf8");
  writeFileSync(join(root, ".c01", "roles.json"), JSON.stringify({ roles: [{ id: "r0", role: "后端", agent: "dsh",
    startedAt: "2026-10-20T08:00:00.000Z", endedAt: null }] }), "utf8");
  writeFileSync(join(root, ".c01", "nodes.json"), JSON.stringify({ nodes: [{ id: "n0", name: "S0", status: "完成",
    ownerRoleId: "r0", updatedAt: "2026-10-20T08:00:00.000Z" }] }), "utf8");
  return root;
}

test("F01 备份目录是目录连接时不外写", /** 验证备份目录祖先链接在任何写之前被拒绝。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const outside = mkdtempSync(join(tmpdir(), "c02-outside-"));
    mkdirSync(join(harness.workspace, ".c02"), { recursive: true });
    symlinkSync(outside, join(harness.workspace, ".c02/file-backup"), "junction");
    expectFailure(save(harness, projectId, { path: "docs/a.md", content: "v2", intent: "update",
      baseSha256: sha256Text("v1") }), "SCOPE_DENIED");
    assert.deepEqual(readdirSync(outside), []);
    assert.equal(readFileSync(join(harness.workspace, "docs/a.md"), "utf8"), "v1");
    rmSync(outside, { recursive: true, force: true });
  } finally {
    closeHarness(harness);
  }
});

test("F02 临时写后用户改动会让替换拒绝并保留后续内容", /** 验证替换前重核基线，不覆盖后来修改。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const result = direct(harness, projectId, { path: "docs/a.md", content: "v2", intent: "update",
      baseSha256: sha256Text("v1") }, randomUUID(), { afterStage: /** 在临时写后模拟用户修改。 */ (stage) => {
      if (stage === "staged") writeFileSync(join(harness.workspace, "docs/a.md"), "later-user-edit", "utf8");
    } });
    expectFailure(result, "CONFLICT_VERSION");
    assert.equal(readFileSync(join(harness.workspace, "docs/a.md"), "utf8"), "later-user-edit");
  } finally {
    closeHarness(harness);
  }
});

test("F03 替换后用户改动不会被旧备份回滚", /** 验证补偿只在仍是本操作内容时进行。 */ () => {
  const harness = openHarness();
  let reopened: Harness | null = null;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const requestId = randomUUID();
    assert.throws(/** 替换后改内容并中断。 */ () => {
      direct(harness, projectId, { path: "docs/a.md", content: "v2", intent: "update", baseSha256: sha256Text("v1") },
        requestId, { afterStage: /** 替换阶段写用户内容后中断。 */ (stage) => {
          if (stage === "replaced") {
            writeFileSync(join(harness.workspace, "docs/a.md"), "later-user-edit", "utf8");
            throw new SimulatedCrash("替换后中断");
          }
        } });
    }, SimulatedCrash);
    reopened = reopenHarness(harness);
    const recovered = recoverFileOperation(reopened.deps.database, requestId, "diagnostic-window",
      { subject: "diagnostic-window" });
    expectFailure(recovered ?? ({ ok: true } as never), "RESULT_UNKNOWN");
    assert.equal(readFileSync(join(harness.workspace, "docs/a.md"), "utf8"), "later-user-edit");
  } finally {
    if (reopened) closeHarness(reopened); else closeHarness(harness);
  }
});

test("F04 授权撤回后查询不删临时文件也不结算", /** 验证恢复先核当前授权且查询无文件副作用。 */ () => {
  const harness = openHarness();
  let reopened: Harness | null = null;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const requestId = randomUUID();
    assert.throws(/** 临时写后中断。 */ () => {
      direct(harness, projectId, { path: "docs/a.md", content: "v2", intent: "update", baseSha256: sha256Text("v1") },
        requestId, { afterStage: /** 写临时文件后崩溃。 */ (stage) => { if (stage === "staged") throw new SimulatedCrash("中断"); } });
    }, SimulatedCrash);
    const temp = join(harness.workspace, `docs/a.md.${requestId}.tmp`);
    assert.equal(existsSync(temp), true);
    harness.deps.database.run("UPDATE directory_grant SET revoked_at = ? WHERE purpose = 'project-directory'",
      [new Date().toISOString()]);
    reopened = reopenHarness(harness);
    const queried = call(reopened.deps, "operation.getResult", { requestId });
    expectFailure(queried, "RESULT_UNKNOWN");
    assert.equal(existsSync(temp), true, "无权恢复不得删除临时文件");
    const row = reopened.deps.database.get<{ stage: string }>("SELECT stage FROM file_operation WHERE request_id = ?", [requestId]);
    assert.equal(row?.stage, "staged");
  } finally {
    if (reopened) closeHarness(reopened); else closeHarness(harness);
  }
});

test("F05 非终态同号异内容只报冲突不改原操作", /** 验证先比较请求指纹，不结算原请求。 */ () => {
  const harness = openHarness();
  let reopened: Harness | null = null;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const requestId = randomUUID();
    assert.throws(/** 临时写后中断。 */ () => {
      direct(harness, projectId, { path: "docs/a.md", content: "v2", intent: "update", baseSha256: sha256Text("v1") },
        requestId, { afterStage: /** 写临时文件后崩溃。 */ (stage) => { if (stage === "staged") throw new SimulatedCrash("中断"); } });
    }, SimulatedCrash);
    reopened = reopenHarness(harness);
    expectFailure(save(reopened, projectId, { path: "docs/a.md", content: "other", intent: "update",
      baseSha256: sha256Text("v1") }, { requestId }), "CONFLICT_REQUEST");
    const row = reopened.deps.database.get<{ stage: string }>("SELECT stage FROM file_operation WHERE request_id = ?", [requestId]);
    assert.equal(row?.stage, "staged");
    assert.equal(readFileSync(join(harness.workspace, "docs/a.md"), "utf8"), "v1");
  } finally {
    if (reopened) closeHarness(reopened); else closeHarness(harness);
  }
});

test("F06 替换后、阶段写库前中断按磁盘判定已写", /** 验证不能按旧阶段认定未写。 */ () => {
  const harness = openHarness();
  let reopened: Harness | null = null;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const requestId = randomUUID();
    assert.throws(/** 真实 rename 后中断。 */ () => {
      direct(harness, projectId, { path: "docs/a.md", content: "v2", intent: "update", baseSha256: sha256Text("v1") },
        requestId, { afterRename: /** rename 完成后立即崩溃。 */ () => { throw new SimulatedCrash("rename 后中断"); } });
    }, SimulatedCrash);
    reopened = reopenHarness(harness);
    const row = reopened.deps.database.get<{ stage: string }>("SELECT stage FROM file_operation WHERE request_id = ?", [requestId]);
    assert.equal(row?.stage, "staged");
    const result = call(reopened.deps, "operation.getResult", { requestId });
    assert.equal(result.ok, true, "磁盘已是 v2 时应补记成功");
    assert.equal(readFileSync(join(harness.workspace, "docs/a.md"), "utf8"), "v2");
  } finally {
    if (reopened) closeHarness(reopened); else closeHarness(harness);
  }
});

test("F07 恢复成功返回完整数据与真实备份引用", /** 验证 path/hash/backupRef 不丢失。 */ () => {
  const harness = openHarness();
  let reopened: Harness | null = null;
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const requestId = randomUUID();
    assert.throws(/** 替换阶段后中断。 */ () => {
      direct(harness, projectId, { path: "docs/a.md", content: "v2", intent: "update", baseSha256: sha256Text("v1") },
        requestId, { afterStage: /** 替换后崩溃。 */ (stage) => { if (stage === "replaced") throw new SimulatedCrash("中断"); } });
    }, SimulatedCrash);
    reopened = reopenHarness(harness);
    const recovered = expectSuccess<{ sha256: string; previousSha256: string; backupRef: string }>(
      call(reopened.deps, "operation.getResult", { requestId }));
    assert.equal(recovered.sha256, sha256Text("v2"));
    assert.equal(recovered.previousSha256, sha256Text("v1"));
    assert.ok(recovered.backupRef !== null && existsSync(join(harness.workspace, recovered.backupRef)));
  } finally {
    if (reopened) closeHarness(reopened); else closeHarness(harness);
  }
});

test("F08 project-root 登记的授权可继续保存", /** 验证登记与编辑使用一致授权语义。 */ () => {
  const harness = openHarness();
  try {
    const registered = expectSuccess<{ project: { id: string } }>(call(harness.deps, "project.register",
      { name: "登记项目", rootPath: harness.workspace, cycleLabel: "第一周期" }));
    const result = save(harness, registered.project.id, { path: "docs/r.md", content: "ok",
      intent: "newDraft", newPath: "docs/r.md" });
    assert.equal(result.ok, true, result.ok ? "" : result.error);
  } finally {
    closeHarness(harness);
  }
});

test("F09 重放不产生第二次业务变更与审计", /** 验证结果/审计同事务且重放无副作用。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const requestId = randomUUID();
    const params = { path: "docs/a.md", content: "v2", intent: "update", baseSha256: sha256Text("v1") };
    expectSuccess(save(harness, projectId, params, { requestId }));
    expectSuccess(save(harness, projectId, params, { requestId, expectedRevision: 1 }));
    const audits = harness.deps.database.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM audit_record WHERE object_id = ? AND reason = ?", ["docs/a.md", sha256Text("v1")]);
    assert.equal(audits?.count, 1);
  } finally {
    closeHarness(harness);
  }
});

test("F10 备份后父目录被换成连接时不写临时文件", /** 验证预检后边界变化仍无外写。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    seedDoc(harness, projectId);
    const outside = mkdtempSync(join(tmpdir(), "c02-outside-"));
    const requestId = randomUUID();
    const result = direct(harness, projectId, { path: "docs/a.md", content: "v2", intent: "update",
      baseSha256: sha256Text("v1") }, requestId, { afterStage: /** 备份后替换 docs 为目录连接。 */ (stage) => {
      if (stage !== "backed_up") return;
      const moved = join(harness.workspace, "docs-moved");
      renameSync(join(harness.workspace, "docs"), moved);
      symlinkSync(outside, join(harness.workspace, "docs"), "junction");
    } });
    expectFailure(result, "SCOPE_DENIED");
    assert.equal(existsSync(join(outside, `a.md.${requestId}.tmp`)), false);
    rmSync(outside, { recursive: true, force: true });
  } finally {
    closeHarness(harness);
  }
});

test("M01 计划后源文件被改则迁移拒绝并保留新内容", /** 验证计划指纹重核。 */ () => {
  const root = legacyFixture();
  try {
    const plan = planDotC01Migration(readDotC01(root), root);
    writeFileSync(join(root, ".c01", "project.json"), JSON.stringify({ id: "p0", name: "later-user-edit",
      createdAt: "2026-10-20T08:00:00.000Z" }), "utf8");
    const result = applyDotC01Migration(root, plan, "req-1");
    assert.equal(result.ok, false);
    assert.equal(result.ok === false ? result.error : "", "STALE_PLAN");
    const parsed = JSON.parse(readFileSync(join(root, ".c01", "project.json"), "utf8")) as { name: string };
    assert.equal(parsed.name, "later-user-edit");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

/** 把迁移返回的失败对象转成与 expectFailure 相同的形状。 */
function MigrationFailure(result: { ok: boolean; error?: string }): { ok: boolean; error?: string } {
  return result;
}

test("M02 迁移临时写失败后原号可恢复且三文件一致", /** 验证失败不留混合版本、可原号重试。 */ () => {
  const root = legacyFixture();
  const id = "req-2";
  try {
    const plan = planDotC01Migration(readDotC01(root), root);
    mkdirSync(join(root, ".c01", `roles.json.${id}.tmp`));
    const first = applyDotC01Migration(root, plan, id);
    assert.equal(first.ok, false);
    const versions = ["project.json", "roles.json", "nodes.json"].map(
      /** 读取文件版本。 */ (name) => (JSON.parse(readFileSync(join(root, ".c01", name), "utf8")) as { specVersion?: number }).specVersion);
    assert.deepEqual(versions, [undefined, undefined, undefined]);
    rmSync(join(root, ".c01", `roles.json.${id}.tmp`), { recursive: true, force: true });
    const second = applyDotC01Migration(root, plan, id);
    assert.equal(second.ok, true, second.ok ? "" : second.error);
    assert.equal(readDotC01(root).specVersion, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("M03 .c01 是目录连接时拒绝写入", /** 验证祖先链接不外写。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-rework-"));
  const outside = mkdtempSync(join(tmpdir(), "c02-outside-"));
  try {
    symlinkSync(outside, join(root, ".c01"), "junction");
    const result = writeDotC01(root, { project: { specVersion: 2, projectId: "p0", name: "x",
      createdAt: "2026-10-20T08:00:00.000Z" }, roles: [], nodes: [] });
    assert.deepEqual(result, { ok: false, error: "WRITE_FAILED" });
    assert.deepEqual(readdirSync(outside), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(outside, { recursive: true, force: true });
  }
});

test("M04 半初始化阻断迁移，不报告无需迁移", /** 验证缺文件按不完整处理。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-rework-"));
  try {
    mkdirSync(join(root, ".c01"), { recursive: true });
    writeFileSync(join(root, ".c01", "project.json"), JSON.stringify({ specVersion: 2, projectId: "p0", name: "fixture",
      createdAt: "2026-10-20T08:00:00.000Z" }), "utf8");
    const plan = planDotC01Migration(readDotC01(root), root);
    assert.equal(plan.blocked, true);
    assert.equal(plan.reason, "INCOMPLETE_SPEC");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("M05 授权撤回后初始化拒绝且不写文件", /** 验证初始化核当前授权。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    harness.deps.database.run("UPDATE directory_grant SET revoked_at = ? WHERE purpose = 'project-directory'",
      [new Date().toISOString()]);
    const result = call(harness.deps, "project.initExisting", { projectId });
    expectFailure(result, "SCOPE_DENIED");
    assert.equal(existsSync(join(harness.workspace, ".c01")), false);
  } finally {
    closeHarness(harness);
  }
});

test("M06 未知版本 nodes 不被子节点生成覆盖", /** 验证 node.seed 尊重未知版本只读边界。 */ () => {
  const harness = openHarness();
  try {
    const { projectId, cycleId } = prepareProject(harness.deps, harness.workspace);
    expectSuccess(call(harness.deps, "task.save", { projectId, cycleId, name: "任务", taskType: "feature",
      scope: "范围", dependsOnTaskIds: [] }));
    const plan = expectSuccess<{ id: string }>(call(harness.deps, "plan.saveRevision", { taskId:
      harness.deps.database.get<{ id: string }>("SELECT id FROM task WHERE project_id = ?", [projectId])?.id ?? "",
    documentId: "PLN", versionLabel: "v0.1", content: "计划", originNote: "测试", parentRevisionId: null,
    stages: [{ name: "阶段", sourceLocation: "x", completionCondition: "y" }] }));
    assert.ok(plan.id.length > 0);
    mkdirSync(join(harness.workspace, ".c01"), { recursive: true });
    writeFileSync(join(harness.workspace, ".c01", "project.json"), JSON.stringify({ specVersion: 2, projectId,
      name: "p", createdAt: "2026-10-20T08:00:00.000Z" }), "utf8");
    writeFileSync(join(harness.workspace, ".c01", "roles.json"), JSON.stringify({ specVersion: 2, roles: [] }), "utf8");
    writeFileSync(join(harness.workspace, ".c01", "nodes.json"), JSON.stringify({ specVersion: 9, nodes: [] }), "utf8");
    const result = call(harness.deps, "node.seed", { projectId });
    expectFailure(result, "UNSUPPORTED_VERSION");
    const raw = readFileSync(join(harness.workspace, ".c01", "nodes.json"), "utf8");
    assert.equal((JSON.parse(raw) as { specVersion: number }).specVersion, 9);
  } finally {
    closeHarness(harness);
  }
});

test("M07 迁移前可生成可核对库备份", /** 验证库侧备份文件真实存在且 hash 可复核。 */ async () => {
  const harness = openHarness();
  try {
    prepareProject(harness.deps, harness.workspace);
    const backup = await backupMigrationDatabase(harness.deps.database, harness.workspace, "req-db");
    assert.equal(existsSync(backup.path), true);
    assert.equal(readFileSync(backup.path).subarray(0, 15).toString("utf8"), "SQLite format 3");
    assert.match(backup.sha256, /^[0-9a-f]{64}$/);
  } finally {
    closeHarness(harness);
  }
});