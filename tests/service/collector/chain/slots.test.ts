import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, helperScriptPath, openHarness, prepareProject, prepareSource } from "../../harness.js";
import { loadCurrentConfig, resolveCurrentRoots } from "../../../../packages/collectors/dsh/config/read.js";
import { prepareConfigRoot, readCurrentRunPointerState, readCurrentRunPointerStateAsync, readProtectedConfig,
  writeCurrentRunPointer, writeProtectedConfig, type ProtectedConfig } from "../../../../packages/collectors/windows/config-store.js";
import { disableSourceConfig } from "../../../../packages/service/observations/config.js";

/** 单轮读取预算。 */
const limits = { helperTimeoutMs: 4000, roundDeadlineMs: 8000 };

/** 一份形状合法的配置。 */
function configFor(sourceId: string, fingerprint?: string): ProtectedConfig {
  return { protocolVersion: "C01/1", sourceId, sourceIdentity: "A".repeat(43), port: 1, allowedRoot: null,
    confirmedSessions: [], bindingVersions: {}, issuedAt: "2026-11-05T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z", ...(fingerprint === undefined ? {} : { dataDirFingerprint: fingerprint }) };
}

/** 从旧单槽位里读来源编号，供槽位测试准备。 */
function legacySourceId(helper: string, base: string): string {
  const pointer = readCurrentRunPointerState(base);
  if (pointer === null) throw new Error("LEGACY_POINTER_MISSING");
  return readProtectedConfig(helper, { base, run: pointer.run }).sourceId;
}

/** 旧单槽位当前那份配置；指针或配置不可读时抛错。 */
function legacyConfig(helper: string, base: string): ProtectedConfig {
  const pointer = readCurrentRunPointerState(base);
  if (pointer === null) throw new Error("LEGACY_POINTER_MISSING");
  return readProtectedConfig(helper, { base, run: pointer.run });
}

test("停用非主来源不误伤旧指针，旧插件仍能读到主来源", /** 验证返工主项：旧指针只在代表该来源时才改写。 */ async () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const first = prepareSource(harness.deps, projectId);
    const second = prepareSource(harness.deps, projectId);
    const helper = helperScriptPath();
    const base = harness.deps.collector!.roots.base;
    const before = legacyConfig(helper, base);
    assert.equal(before.sourceId, first);
    assert.notEqual(before.sourceIdentity, "");
    const row = harness.deps.database.get<{ allowed_root: string | null }>(
      "SELECT allowed_root FROM source WHERE id = ?", [second]);
    assert.ok(row);
    disableSourceConfig(harness.deps.collector!, harness.deps.database, { id: second, allowed_root: row.allowed_root });
    const after = legacyConfig(helper, base);
    assert.equal(after.sourceId, first);
    assert.notEqual(after.sourceIdentity, "");
    const legacyRead = await loadCurrentConfig(helper, base, new Date(), { limits });
    assert.equal(legacyRead.ok ? legacyRead.config.sourceId : "", first);
    assert.equal((await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: second })).ok, false);
  } finally {
    closeHarness(harness);
  }
});

test("来源行删除后，它的槽位不再留活配置", /** 验证删除路径也写不可用槽位。 */ async () => {
  const root = mkdtempSync(join(tmpdir(), "c01-slot-deleted-"));
  try {
    const helper = helperScriptPath();
    const base = join(root, "collector-config");
    const deleted = "deleted-source-1";
    const slotRoots = prepareConfigRoot(helper, join(base, "slots", deleted));
    writeProtectedConfig(helper, slotRoots, configFor(deleted));
    writeCurrentRunPointer(base, slotRoots.run, undefined, deleted);
    const legacyRoots = prepareConfigRoot(helper, base);
    const harness = openHarness();
    try {
      assert.equal((await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: deleted })).ok, true);
      const context = { ingressPort: 0, helperScript: helper, roots: legacyRoots };
      disableSourceConfig(context, harness.deps.database, { id: deleted, allowed_root: null });
      const result = await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: deleted });
      assert.equal(result.ok === false ? result.reason : "", "IDENTITY_MISSING");
    } finally {
      closeHarness(harness);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("两个启用来源各读各的槽位，旧单槽位只留主来源", /** 验证 P1 槽位分家。 */ async () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const first = prepareSource(harness.deps, projectId);
    const second = prepareSource(harness.deps, projectId);
    const base = harness.deps.collector!.roots.base;
    const helper = helperScriptPath();
    const one = await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: first });
    const two = await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: second });
    assert.equal(one.ok ? one.config.sourceId : "", first);
    assert.equal(two.ok ? two.config.sourceId : "", second);
    assert.equal((await resolveCurrentRoots(base, first))?.base, join(base, "slots", first));
    assert.equal((await resolveCurrentRoots(base, second))?.base, join(base, "slots", second));
    assert.equal(legacySourceId(helper, base), first);
  } finally {
    closeHarness(harness);
  }
});

test("停用一个来源只让它的槽位失效，另一个来源仍可读", /** 验证停用不互相牵连。 */ async () => {
  const harness = openHarness();
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const first = prepareSource(harness.deps, projectId);
    const second = prepareSource(harness.deps, projectId);
    const row = harness.deps.database.get<{ id: string; allowed_root: string | null }>(
      "SELECT id, allowed_root FROM source WHERE id = ?", [second]);
    assert.ok(row);
    disableSourceConfig(harness.deps.collector!, harness.deps.database, { id: row.id, allowed_root: row.allowed_root });
    const helper = helperScriptPath();
    const base = harness.deps.collector!.roots.base;
    assert.equal((await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: second })).ok, false);
    assert.equal((await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: first })).ok, true);
  } finally {
    closeHarness(harness);
  }
});

test("指针指纹与配置指纹不一致时按外来处理", /** 验证 P3 插件侧核对。 */ async () => {
  const root = mkdtempSync(join(tmpdir(), "c01-slot-fp-"));
  try {
    const helper = helperScriptPath();
    const base = join(root, "collector-config");
    const slotBase = join(base, "slots", "source-fp");
    const roots = prepareConfigRoot(helper, slotBase);
    writeProtectedConfig(helper, roots, configFor("source-fp", "instance-aaaa"));
    writeCurrentRunPointer(base, roots.run, "instance-bbbb", "source-fp");
    const foreign = await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: "source-fp" });
    assert.equal(foreign.ok === false ? foreign.reason : "", "CONFIG_UNAVAILABLE");
    writeCurrentRunPointer(base, roots.run, "instance-aaaa", "source-fp");
    assert.equal((await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: "source-fp" })).ok, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("槽位缺失时回退旧单槽位，旧格式无指纹仍可用", /** 验证旧指针兼容。 */ async () => {
  const root = mkdtempSync(join(tmpdir(), "c01-slot-legacy-"));
  try {
    const helper = helperScriptPath();
    const base = join(root, "collector-config");
    const roots = prepareConfigRoot(helper, base);
    writeProtectedConfig(helper, roots, configFor("source-legacy"));
    writeCurrentRunPointer(base, roots.run);
    const helperResult = await loadCurrentConfig(helper, base, new Date(), { limits, sourceId: "source-unknown" });
    assert.equal(helperResult.ok ? helperResult.config.sourceId : "", "source-legacy");
    const noSource = await loadCurrentConfig(helper, base, new Date(), { limits });
    assert.equal(noSource.ok, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("异步读带出指纹，非法槽位名拒绝写入", /** 验证 P3 异步路径与非穿越。 */ async () => {
  const root = mkdtempSync(join(tmpdir(), "c01-slot-async-"));
  try {
    const base = join(root, "collector-config");
    const roots = prepareConfigRoot(helperScriptPath(), base);
    writeCurrentRunPointer(base, roots.run, "instance-aaaa");
    const pointer = await readCurrentRunPointerStateAsync(base);
    assert.equal(pointer?.dataDirFingerprint, "instance-aaaa");
    assert.throws(/** 槽位名不得穿越。 */ () => writeCurrentRunPointer(base, roots.run, "fp", "../evil"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
