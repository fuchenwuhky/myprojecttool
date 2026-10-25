import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { InitExecuteData, InitFileItem, InitPreviewData } from "../../../packages/contracts/project/init.js";
import { dispatch } from "../../../packages/service/runtime/dispatch.js";
import { call, closeHarness, context, envelope, expectFailure, expectSuccess, openHarness, prepareProject,
  type Harness } from "../harness.js";

/** 走真实原生目录选择登记项目根授权；预演与创建都不接受页面自报路径。 */
function grantDirectory(harness: Harness, root: string): void {
  expectSuccess(dispatch(harness.deps, envelope("system.chooseProjectDirectory", { purpose: "project-root" }),
    { ...context, nativeDirectoryChoice: root }));
}

/** 模板预演结果的最小字段。 */
interface TemplatePreview {
  readonly templateId: string;
  readonly version: string;
  readonly preparedAt: string;
  readonly files: readonly InitFileItem[];
  readonly previewHash: string;
}

/** 通过真实入口做初始化预演。 */
function previewOf(harness: Harness, params: Record<string, unknown>): InitPreviewData {
  return expectSuccess<InitPreviewData>(call(harness.deps, "project.previewInit", params));
}

/** 把预演结果带回执参数；执行必须原样带回编号、时间与哈希。 */
function executeOf(preview: InitPreviewData, params: Record<string, unknown>): Record<string, unknown> {
  return { ...params, projectId: preview.projectId, preparedAt: preview.preparedAt, previewHash: preview.previewHash };
}

/** 在带中文与空格的临时根下初始化一个同名项目，返回编号与根。 */
function initNamedProject(harness: Harness, parent: string, name: string): { id: string; root: string } {
  const root = join(parent, `同名 ${name} 项目`);
  mkdirSync(root, { recursive: true });
  grantDirectory(harness, root);
  const params = { rootDir: root, name, templateIds: [], agreement: false };
  const preview = previewOf(harness, params);
  expectSuccess(call(harness.deps, "project.createAndInit", executeOf(preview, params)));
  return { id: preview.projectId, root };
}

test("初始化预演与执行一致，账本可核对且不初始化 Git", /** 验证四步一致、项目登记与运行账本。 */ () => {
  const harness = openHarness();
  try {
    grantDirectory(harness, harness.workspace);
    const params = { rootDir: harness.workspace, name: "初始化项目", templateIds: ["plan"],
      variables: { "PLN 编号": "PLN-T1" }, agreement: false };
    const preview = previewOf(harness, params);
    assert.equal(preview.kind, "project-init");
    assert.match(preview.projectId, /^[0-9a-f-]{36}$/i);
    assert.equal(preview.lastRun, null);
    assert.equal(preview.totals.create, preview.files.length);
    assert.equal(preview.files.some(/** 含身份文件。 */ (file) => file.path === ".c01/project.json"), true);
    assert.equal(preview.files.some(/** 含 README。 */ (file) => file.path === "README.md"), true);
    assert.equal(preview.files.some(/** 含所选模板。 */ (file) => file.path === "templates/plan/PLN.md"), true);
    assert.match(preview.previewHash, /^[0-9a-f]{64}$/);
    const requestId = randomUUID();
    const execute = executeOf(preview, params);
    const executed = expectSuccess<InitExecuteData>(call(harness.deps, "project.createAndInit", execute,
      { requestId }));
    assert.deepEqual([...executed.created].sort(), preview.files.map(/** 取路径。 */ (file) => file.path).sort());
    assert.equal(readFileSync(join(harness.workspace, "templates/plan/PLN.md"), "utf8").includes("PLN-T1"), true);
    assert.equal(existsSync(join(harness.workspace, ".git")), false, "初始化不重建 Git 仓库");
    const projects = expectSuccess<{ items: readonly { id: string }[] }>(call(harness.deps, "project.list", {}));
    assert.equal(projects.items.some(/** 候选编号即登记编号。 */ (item) => item.id === preview.projectId), true);
    const replayed = expectSuccess<InitExecuteData>(call(harness.deps, "project.createAndInit", execute,
      { requestId }));
    assert.equal(replayed.runId, executed.runId, "同一请求重放不重复执行");
    const row = harness.deps.database.get<{ state: string; preview_hash: string; created_json: string }>(
      "SELECT state, preview_hash, created_json FROM init_run WHERE id = ?", [executed.runId]);
    assert.equal(row?.state, "succeeded");
    assert.equal(row?.preview_hash, preview.previewHash);
    assert.equal(row?.created_json.includes("README.md"), true);
    const existing = previewOf(harness, { projectId: preview.projectId, agreement: false });
    assert.equal(existing.kind, "project-existing");
    assert.equal(existing.files.some(/** 已有身份文件不再重写。 */ (file) => file.path === ".c01/project.json"), false);
    assert.equal(existing.lastRun?.runId, executed.runId);
  } finally {
    closeHarness(harness);
  }
});

test("预演哈希失效、重复创建与旧格式都不覆盖", /** 验证哈希重核、不重建身份文件和旧格式拒绝。 */ () => {
  const harness = openHarness();
  try {
    grantDirectory(harness, harness.workspace);
    const params = { rootDir: harness.workspace, name: "核对项目", templateIds: [], agreement: false };
    const preview = previewOf(harness, params);
    const wrongHash = `${preview.previewHash[0] === "0" ? "1" : "0"}${preview.previewHash.slice(1)}`;
    expectFailure(call(harness.deps, "project.createAndInit", { ...params, projectId: preview.projectId,
      preparedAt: preview.preparedAt, previewHash: wrongHash }), "CONFLICT_VERSION");
    assert.equal(existsSync(join(harness.workspace, ".c01")), false, "哈希不符不写任何文件");
    expectSuccess(call(harness.deps, "project.createAndInit", executeOf(preview, params)));
    expectFailure(call(harness.deps, "project.createAndInit", { rootDir: harness.workspace,
      projectId: preview.projectId, name: "核对项目" }), "CONFLICT_VERSION");
    const existing = previewOf(harness, { projectId: preview.projectId, agreement: false });
    expectFailure(call(harness.deps, "project.initExisting", { projectId: preview.projectId,
      preparedAt: existing.preparedAt, previewHash: wrongHash, agreement: false }), "CONFLICT_VERSION");
    const filled = expectSuccess<InitExecuteData>(call(harness.deps, "project.initExisting",
      { projectId: preview.projectId, preparedAt: existing.preparedAt, previewHash: existing.previewHash,
        agreement: false }));
    assert.equal(filled.skipped.includes("README.md"), true, "相同内容按跳过处理");
    const legacy = JSON.stringify({ id: "p0", name: "旧格式" });
    writeFileSync(join(harness.workspace, ".c01", "project.json"), legacy, "utf8");
    expectFailure(call(harness.deps, "project.previewInit", { projectId: preview.projectId,
      agreement: false }), "CONFLICT_VERSION");
    expectFailure(call(harness.deps, "project.initExisting", { projectId: preview.projectId,
      preparedAt: existing.preparedAt, previewHash: existing.previewHash, agreement: false }), "CONFLICT_VERSION");
    assert.equal(readFileSync(join(harness.workspace, ".c01", "project.json"), "utf8"), legacy);
  } finally {
    closeHarness(harness);
  }
});

test("同名项目在中文空格路径下各自初始化，身份不串", /** 验证 SAMP-01 同名不同路径。 */ () => {
  const harness = openHarness();
  const parents = [mkdtempSync(join(tmpdir(), "c02-same-a-")), mkdtempSync(join(tmpdir(), "c02-same-b-"))];
  try {
    const first = initNamedProject(harness, parents[0] ?? tmpdir(), "同名项目");
    const second = initNamedProject(harness, parents[1] ?? tmpdir(), "同名项目");
    assert.notEqual(first.id, second.id, "同名项目必须拿到不同编号");
    const identityOf = /** 读取身份文件。 */ (root: string): { projectId: string; name: string } =>
      JSON.parse(readFileSync(join(root, ".c01/project.json"), "utf8")) as { projectId: string; name: string };
    assert.equal(identityOf(first.root).projectId, first.id);
    assert.equal(identityOf(second.root).projectId, second.id);
    assert.equal(identityOf(second.root).name, "同名项目");
    assert.equal(existsSync(join(first.root, "README.md")), true);
    assert.equal(existsSync(join(second.root, "README.md")), true);
    const again = previewOf(harness, { projectId: first.id, agreement: false });
    assert.equal(again.kind, "project-existing");
    assert.equal(again.rootPath, first.root);
  } finally {
    for (const parent of parents) rmSync(parent, { recursive: true, force: true });
    closeHarness(harness);
  }
});

test("模板应用按预演创建、跳过与冲突，不覆盖已有文件", /** 验证模板预演哈希与冲突语义。 */ () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const base = { projectId, templateId: "frontend", variables: { 名称: "测试页" }, agreement: false };
    const preview = expectSuccess<TemplatePreview>(call(harness.deps, "templates.preview", base));
    assert.equal(preview.files.length, 2);
    assert.equal(preview.files.every(/** 全新项目全部创建。 */ (file) => file.action === "create"), true);
    expectFailure(call(harness.deps, "templates.apply", { ...base, preparedAt: preview.preparedAt,
      previewHash: "0".repeat(64) }), "CONFLICT_VERSION");
    assert.equal(existsSync(join(harness.workspace, "templates/frontend/page.md")), false);
    const applied = expectSuccess<InitExecuteData>(call(harness.deps, "templates.apply", { ...base,
      preparedAt: preview.preparedAt, previewHash: preview.previewHash }));
    assert.deepEqual([...applied.created].sort(), preview.files.map(/** 取路径。 */ (file) => file.path).sort());
    const page = join(harness.workspace, "templates/frontend/page.md");
    assert.equal(readFileSync(page, "utf8").includes("测试页"), true);
    const skipped = expectSuccess<TemplatePreview>(call(harness.deps, "templates.preview", base));
    assert.equal(skipped.files.every(/** 相同内容跳过。 */ (file) => file.action === "skip"), true);
    writeFileSync(page, "用户后来改动", "utf8");
    const conflict = expectSuccess<TemplatePreview>(call(harness.deps, "templates.preview", base));
    const changed = conflict.files.find(/** 定位被改文件。 */ (file) => file.path === "templates/frontend/page.md");
    assert.equal(changed?.action, "conflict");
    assert.equal(changed?.reason, "EXISTS_DIFFERENT");
    const second = expectSuccess<InitExecuteData>(call(harness.deps, "templates.apply", { ...base,
      preparedAt: conflict.preparedAt, previewHash: conflict.previewHash }));
    assert.deepEqual(second.conflicts, ["templates/frontend/page.md"]);
    assert.equal(readFileSync(page, "utf8"), "用户后来改动", "冲突不覆盖用户内容");
    expectFailure(call(harness.deps, "templates.preview", { ...base, templateId: "missing" }), "NOT_FOUND");
    const row = harness.deps.database.get<{ kind: string; state: string }>(
      "SELECT kind, state FROM init_run WHERE id = ?", [applied.runId]);
    assert.equal(row?.kind, "templates.apply");
    assert.equal(row?.state, "succeeded");
  } finally {
    closeHarness(harness);
  }
});
