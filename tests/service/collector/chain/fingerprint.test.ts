import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeHarness, helperScriptPath, openHarness, prepareProject, prepareSource } from "../../harness.js";
import { prepareConfigRoot, writeCurrentRunPointer } from "../../../../packages/collectors/windows/config-store.js";
import { disableSourceConfig, writeSourceConfig, type CollectorContext }
  from "../../../../packages/service/observations/config.js";
import { readPointedConfig } from "../../../../packages/service/sources/revocation.js";
import type { SourceRow } from "../../../../packages/service/permissions/rows.js";

/** 取来源行。 */
function rowOf(deps: Parameters<typeof prepareSource>[0], sourceId: string): SourceRow {
  const row = deps.database.get<SourceRow>("SELECT * FROM source WHERE id = ?", [sourceId]);
  if (!row) throw new Error("SOURCE_MISSING");
  return row;
}

test("两个数据目录实例互不采信对方指针，停用一方不把另一方打成空身份", /** 验证 G3 窄做法。 */ () => {
  const harness = openHarness();
  const root = mkdtempSync(join(tmpdir(), "c01-fingerprint-"));
  try {
    const { projectId } = prepareProject(harness.deps, harness.workspace);
    const first = prepareSource(harness.deps, projectId);
    const second = prepareSource(harness.deps, projectId);
    const helper = helperScriptPath();
    const base = join(root, "collector-config");
    const rootsA = prepareConfigRoot(helper, base);
    const rootsB = prepareConfigRoot(helper, base);
    const contextA: CollectorContext = { ingressPort: 0, helperScript: helper, roots: rootsA, fingerprint: "instance-aaaa" };
    const contextB: CollectorContext = { ingressPort: 0, helperScript: helper, roots: rootsB, fingerprint: "instance-bbbb" };
    const rowA = rowOf(harness.deps, first);
    const rowB = rowOf(harness.deps, second);
    writeSourceConfig(contextA, harness.deps.database, rowA, { secret: "identity-aaaa" });
    writeSourceConfig(contextB, harness.deps.database, rowB, { secret: "identity-bbbb" });
    const fromA = readPointedConfig(contextA);
    const fromB = readPointedConfig(contextB);
    assert.equal(fromA?.sourceId, rowA.id);
    assert.equal(fromB?.sourceId, rowB.id);
    disableSourceConfig(contextA, harness.deps.database, { id: rowA.id, allowed_root: rowA.allowed_root });
    const afterB = readPointedConfig(contextB);
    assert.equal(afterB?.sourceId, rowB.id);
    assert.notEqual(afterB?.sourceIdentity, "");
    writeCurrentRunPointer(base, rootsA.run);
    assert.equal(readPointedConfig(contextB)?.sourceId, rowA.id);
  } finally {
    closeHarness(harness);
    rmSync(root, { recursive: true, force: true });
  }
});
