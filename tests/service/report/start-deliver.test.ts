import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, expectFailure, expectSuccess } from "../harness.js";
import { WORKER, closeScene, deliverOf, openScene, sha256Text, startOf, writeArtifact,
  type ArtifactClaim, type Scene } from "./scene.js";

/** 组装交付参数；失败样本直接走派发入口，便于断言稳定编号。 */
function deliverParams(scene: Scene, startReportId: string, claims: readonly ArtifactClaim[]): Record<string, unknown> {
  return { projectId: scene.projectId, startReportId, deliveryVersion: "R3-交付-1", agent: WORKER.agent,
    tool: WORKER.tool, model: WORKER.model, modelStatus: WORKER.modelStatus, artifacts: claims };
}

test("来源上报与人工代录分开存放，人工不能附来源冒充", /** 验证 R3-01 两种开工来源不互相顶替。 */ () => {
  const scene = openScene();
  try {
    const manual = startOf(scene);
    assert.equal(manual.origin, "manual");
    assert.equal(manual.sourceId, null);
    assert.equal(manual.runId, null);
    assert.equal(manual.entry, "diagnostic-window");
    assert.equal(manual.declared.model, WORKER.model);
    const source = startOf(scene, { origin: "source" });
    assert.equal(source.origin, "source");
    assert.equal(source.sourceId, scene.sourceId);
    assert.equal(source.runId, scene.runId);
    expectFailure(call(scene.harness.deps, "report.start", { projectId: scene.projectId, taskId: scene.taskId,
      assignmentId: scene.assignmentId, origin: "manual", sourceId: scene.sourceId }), "INVALID_INPUT");
    expectFailure(call(scene.harness.deps, "report.start", { projectId: scene.projectId, taskId: scene.taskId,
      assignmentId: scene.assignmentId, origin: "source", sourceId: scene.sourceId, runId: "不存在的运行" }), "NOT_FOUND");
  } finally {
    closeScene(scene);
  }
});

test("开工与交付都要求仍有效的任职，结束后不能再记", /** 验证任职结束后旧开工不能补交付。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene);
    const file = writeArtifact(scene.root, "交接说明.md", "交接前交付");
    const delivered = deliverOf(scene, start.id, [{ path: file.path, sha256: file.sha256 }]);
    assert.equal(delivered.delivery.versionNumber, 1);
    expectSuccess(call(scene.harness.deps, "assignment.end", { projectId: scene.projectId,
      assignmentId: scene.assignmentId, endedAt: new Date().toISOString(), reason: "换人交接" }, { expectedRevision: 1 }));
    expectFailure(call(scene.harness.deps, "report.start", { projectId: scene.projectId, taskId: scene.taskId,
      assignmentId: scene.assignmentId, origin: "manual" }), "STALE_BINDING");
    expectFailure(call(scene.harness.deps, "report.deliver",
      deliverParams(scene, start.id, [{ path: file.path, sha256: null }])), "STALE_BINDING");
  } finally {
    closeScene(scene);
  }
});

test("产物按授权路径实读，声明哈希只作对照", /** 验证 R3-02 服务端实算与声明比对。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene);
    const file = writeArtifact(scene.root, "核对.md", "字节核对文本");
    const matched = deliverOf(scene, start.id, [{ path: file.path, sha256: file.sha256 }]);
    const artifact = matched.delivery.artifacts[0];
    assert.equal(artifact?.sha256, file.sha256);
    assert.equal(artifact?.bytes, Buffer.byteLength("字节核对文本", "utf8"));
    assert.equal(artifact?.hashStatus, "match");
    assert.equal(matched.delivery.hashScope, "bytes-only");
    assert.match(matched.delivery.hashMeaning, /不证明作者/);
    const wrong = deliverOf(scene, start.id,
      [{ path: file.path, sha256: sha256Text("调用方自己的结论") }], { deliveryVersion: "错误声明" });
    assert.equal(wrong.delivery.artifacts[0]?.hashStatus, "mismatch");
    assert.equal(wrong.delivery.artifacts[0]?.sha256, file.sha256);
    assert.equal(wrong.delivery.pendingReview, true);
    const missing = deliverOf(scene, start.id, [{ path: file.path, sha256: null }], { deliveryVersion: "未声明" });
    assert.equal(missing.delivery.artifacts[0]?.hashStatus, "not-declared");
    expectFailure(call(scene.harness.deps, "report.deliver",
      deliverParams(scene, start.id, [{ path: "相对路径.md", sha256: null }])), "INVALID_INPUT");
  } finally {
    closeScene(scene);
  }
});

test("产物被改后新交付记录新哈希，旧交付保持原样", /** 验证旧产物行不因文件后来改动而改写。 */ () => {
  const scene = openScene();
  try {
    const start = startOf(scene);
    const first = writeArtifact(scene.root, "变更.md", "第一版内容");
    const v1 = deliverOf(scene, start.id, [{ path: first.path, sha256: first.sha256 }], { deliveryVersion: "v1" });
    const second = writeArtifact(scene.root, "变更.md", "第二版内容");
    const v2 = deliverOf(scene, start.id, [{ path: second.path, sha256: second.sha256 }], { deliveryVersion: "v2" });
    assert.equal(v2.delivery.versionNumber, 2);
    assert.notEqual(v1.delivery.artifactsHash, v2.delivery.artifactsHash);
    const stored = scene.harness.deps.database.get<{ sha256: string }>(
      "SELECT sha256 FROM delivery_artifact WHERE delivery_id = ?", [v1.delivery.id]);
    assert.equal(stored?.sha256, first.sha256);
    assert.equal(v2.delivery.artifacts[0]?.sha256, second.sha256);
  } finally {
    closeScene(scene);
  }
});

test("授权目录外与其他项目根内的产物都被拒绝", /** 验证跨项目产物不能顶用本项目授权。 */ () => {
  const outside = mkdtempSync(join(tmpdir(), "c02-r3-outside-"));
  const scene = openScene();
  try {
    const start = startOf(scene);
    const outsideFile = join(outside, "外部产物.txt");
    writeFileSync(outsideFile, "授权外内容", "utf8");
    expectFailure(call(scene.harness.deps, "report.deliver",
      deliverParams(scene, start.id, [{ path: outsideFile, sha256: null }])), "SCOPE_DENIED");
    expectSuccess(call(scene.harness.deps, "project.register", { name: "另一项目", rootPath: outside }));
    const otherFile = join(outside, "另一项目产物.txt");
    writeFileSync(otherFile, "另一项目内容", "utf8");
    expectFailure(call(scene.harness.deps, "report.deliver",
      deliverParams(scene, start.id, [{ path: otherFile, sha256: null }])), "SCOPE_DENIED");
  } finally {
    closeScene(scene);
    rmSync(outside, { recursive: true, force: true });
  }
});

test("身份能对上才引用来源，未知写未知，冲突进待核对", /** 验证 R3-02 身份核对三类结论。 */ () => {
  const scene = openScene();
  try {
    const manualStart = startOf(scene);
    const manualFile = writeArtifact(scene.root, "人工交付.md", "人工代录交付");
    const manual = deliverOf(scene, manualStart.id, [{ path: manualFile.path, sha256: manualFile.sha256 }]);
    assert.equal(manual.delivery.identityCheck.result, "unknown");
    assert.equal(manual.delivery.identityCheck.citedSourceId, null);
    assert.match(manual.delivery.identityCheck.note, /人工代录/);
    assert.equal(manual.delivery.pendingReview, false);
    const sourceStart = startOf(scene, { origin: "source" });
    const sourceFile = writeArtifact(scene.root, "来源交付.md", "来源自报交付");
    const matched = deliverOf(scene, sourceStart.id, [{ path: sourceFile.path, sha256: sourceFile.sha256 }]);
    assert.equal(matched.delivery.identityCheck.result, "match");
    assert.equal(matched.delivery.identityCheck.citedSourceId, scene.sourceId);
    assert.equal(matched.delivery.pendingReview, false);
    const conflict = deliverOf(scene, sourceStart.id, [{ path: sourceFile.path, sha256: sourceFile.sha256 }],
      { declared: { ...WORKER, tool: "Qoder Desktop" }, deliveryVersion: "工具不一致" });
    assert.equal(conflict.delivery.identityCheck.result, "conflict");
    assert.equal(conflict.delivery.pendingReview, true);
  } finally {
    closeScene(scene);
  }
});

test("模型未核到不补历史型号，哈希不证明作者", /** 验证未知模型保持未知且交付状态来自核对。 */ () => {
  const scene = openScene();
  const unknown = { ...WORKER, model: "未知", modelStatus: "unknown" as const };
  try {
    const start = startOf(scene, { declared: unknown });
    const file = writeArtifact(scene.root, "未知模型.md", "未知模型交付");
    const kept = deliverOf(scene, start.id, [{ path: file.path, sha256: file.sha256 }], { declared: unknown });
    assert.equal(kept.delivery.declared.model, "未知");
    assert.equal(kept.delivery.identityCheck.result, "unknown");
    assert.match(kept.delivery.identityCheck.note, /不补历史型号/);
    assert.equal(kept.delivery.hashScope, "bytes-only");
    const claimed = deliverOf(scene, start.id, [{ path: file.path, sha256: file.sha256 }],
      { declared: WORKER, deliveryVersion: "补历史型号" });
    assert.equal(claimed.delivery.identityCheck.result, "unknown");
    assert.equal(claimed.delivery.identityCheck.observed?.modelStatus, "unknown");
  } finally {
    closeScene(scene);
  }
});
