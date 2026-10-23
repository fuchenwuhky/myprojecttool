import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { call, closeHarness, expectFailure, expectSuccess, openHarness } from "../harness.js";

/** 项目登记后的列表形状。 */
interface ListResult { readonly items: readonly { readonly id: string; readonly isCurrent: boolean }[] }

test("登记两个项目后列表含两条且首个为当前，切换后指针跟随", /** 验证多项目登记与切换。 */ () => {
  const harness = openHarness();
  try {
    const first = expectSuccess<{ project: { id: string }; isCurrent: boolean }>(
      call(harness.deps, "project.register", { name: "项目甲", rootPath: harness.workspace }));
    assert.equal(first.isCurrent, true);
    const secondRoot = join(harness.workspace, "项目乙");
    mkdirSync(secondRoot, { recursive: true });
    const second = expectSuccess<{ project: { id: string }; isCurrent: boolean }>(
      call(harness.deps, "project.register", { name: "项目乙", rootPath: secondRoot }));
    assert.equal(second.isCurrent, false);
    const list = expectSuccess<ListResult>(call(harness.deps, "project.list", {}));
    assert.equal(list.items.length, 2);
    assert.equal(list.items.find(/** 找第一个项目。 */ (item) => item.id === first.project.id)?.isCurrent, true);
    expectSuccess(call(harness.deps, "project.setCurrent", { projectId: second.project.id }));
    const after = expectSuccess<ListResult>(call(harness.deps, "project.list", {}));
    assert.equal(after.items.find(/** 找第二个项目。 */ (item) => item.id === second.project.id)?.isCurrent, true);
    expectFailure(call(harness.deps, "project.setCurrent", { projectId: "missing" }), "NOT_FOUND");
  } finally {
    closeHarness(harness);
  }
});
