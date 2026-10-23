import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { currentProjectFile, pickCurrentProject, readCurrentProjectId, writeCurrentProjectId } from "../../../packages/service/projects/current.js";

test("指针缺失时按第一条项目回退", /** 验证无指针的默认选择。 */ () => {
  assert.equal(pickCurrentProject([{ id: "a" }, { id: "b" }], null)?.id, "a");
});

test("指针命中时以指针为准，失效指针回退第一条", /** 验证指针优先与失效回退。 */ () => {
  assert.equal(pickCurrentProject([{ id: "a" }, { id: "b" }], "b")?.id, "b");
  assert.equal(pickCurrentProject([{ id: "a" }, { id: "b" }], "missing")?.id, "a");
  assert.equal(pickCurrentProject([], "a"), null);
});

test("写入后可读回，损坏文件读为 null", /** 验证原子写与容错。 */ () => {
  const root = mkdtempSync(join(tmpdir(), "c02-current-"));
  const file = currentProjectFile(root);
  try {
    assert.equal(writeCurrentProjectId(file, "p1"), true);
    assert.equal(readCurrentProjectId(file), "p1");
    writeFileSync(file, "{broken", "utf8");
    assert.equal(readCurrentProjectId(file), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
