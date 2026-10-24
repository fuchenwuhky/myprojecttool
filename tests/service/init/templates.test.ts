import { test } from "node:test";
import assert from "node:assert/strict";
import type { TemplateInfo } from "../../../packages/contracts/project/init.js";
import { MAX_TEMPLATE_BYTES, MAX_TEMPLATE_FILES, MAX_TEMPLATE_TEXT_BYTES, readVariables,
  renderTemplates, type TemplateDefinition } from "../../../packages/service/init/templates.js";
import { call, closeHarness, expectSuccess, openHarness } from "../harness.js";

/** 造一份只有文件的模板定义；来源字段只需要通过形状，替换逻辑不读它们。 */
function definitionWith(files: readonly { path: string; content: string }[],
  variables: TemplateDefinition["variables"] = []): TemplateDefinition {
  return { id: "t", name: "t", version: "1.0.0", source: "builtin", sourceRef: "builtin:t@1.0.0",
    license: "Project-internal", licenseStatus: "self-authored", scope: "templates/t/",
    confirmationScope: "测试模板", variables, files };
}

test("模板清单固定来源、许可、版本与未展开哈希", /** 验证来源/许可/版本/哈希可核对且稳定。 */ () => {
  const harness = openHarness();
  try {
    const first = expectSuccess<{ items: TemplateInfo[] }>(call(harness.deps, "templates.list", {})).items;
    assert.deepEqual(first.map(/** 取编号。 */ (item) => item.id), ["frontend", "delivery", "plan"]);
    for (const item of first) {
      assert.equal(item.source, "builtin");
      assert.equal(item.sourceRef, `builtin:${item.id}@${item.version}`);
      assert.equal(item.license, "Project-internal");
      assert.equal(item.licenseStatus, "self-authored");
      assert.equal(item.confirmedBy, null);
      assert.equal(item.confirmedAt, null);
      assert.match(item.confirmationScope, /未经用户逐项确认/);
      assert.match(item.version, /^\d+\.\d+\.\d+$/);
      assert.equal(item.files.length > 0, true);
      for (const file of item.files) {
        assert.equal(file.path.startsWith("templates/"), true);
        assert.equal(file.bytes > 0, true);
        assert.match(file.sha256, /^[0-9a-f]{64}$/);
      }
      for (const variable of item.variables) {
        assert.equal(variable.name.length > 0, true);
        assert.equal(typeof variable.defaultValue, "string");
      }
    }
    const again = expectSuccess<{ items: TemplateInfo[] }>(call(harness.deps, "templates.list", {})).items;
    assert.deepEqual(again, first, "未展开哈希必须稳定");
  } finally {
    closeHarness(harness);
  }
});

test("模板变量输入按数量、单值、名字与类型上限拒绝", /** 验证变量上限与类型校验。 */ () => {
  const many = Object.fromEntries(Array.from({ length: 101 }, /** 造 101 个变量。 */ (_, index) => [`变量${index}`, "x"]));
  assert.throws(/** 超过 100 个变量。 */ () => readVariables(many), /LIMIT_EXCEEDED/);
  assert.throws(/** 单值超过 4KiB。 */ () => readVariables({ 名称: "x".repeat(4097) }), /TOO_LARGE/);
  assert.throws(/** 名字超过 128 字节。 */ () => readVariables({ ["名".repeat(65)]: "x" }), /TOO_LARGE/);
  assert.throws(/** 值必须是字符串。 */ () => readVariables({ 名称: 1 }), /INVALID_INPUT/);
  assert.throws(/** 输入必须是对象。 */ () => readVariables([]), /INVALID_INPUT/);
  assert.deepEqual(readVariables({ 名称: "页面" }), { 名称: "页面" });
});

test("模板展开只替换一次、长名优先并按文件与总量核限", /** 验证字面替换不递归与展开限额。 */ () => {
  const variables = [{ name: "a", required: true, defaultValue: "" }, { name: "b", required: true, defaultValue: "" }];
  const once = renderTemplates([definitionWith([{ path: "templates/t/a.md", content: "<a><b>" }], variables)],
    { a: "<b>", b: "X" });
  assert.equal(once[0]?.content, "<b>X", "替换结果不再参与后续替换");
  const longFirst = renderTemplates([definitionWith([{ path: "templates/t/b.md", content: "<名称全称>|<名称>" }],
    [{ name: "名称", required: true, defaultValue: "" }, { name: "名称全称", required: true, defaultValue: "" }])],
    { 名称: "短", 名称全称: "长" });
  assert.equal(longFirst[0]?.content, "长|短");
  const manyFiles = Array.from({ length: MAX_TEMPLATE_FILES + 1 }, /** 逐个造占位文件。 */ (_, index) => ({
    path: `templates/t/f${index}.md`, content: "x" }));
  assert.throws(/** 文件数超过上限。 */ () => renderTemplates([definitionWith(manyFiles)], {}), /TOO_LARGE/);
  const big = [{ path: "templates/t/big.md", content: "x".repeat(MAX_TEMPLATE_TEXT_BYTES + 1) }];
  assert.throws(/** 单份超过 2MiB。 */ () => renderTemplates([definitionWith(big)], {}), /TOO_LARGE/);
  const chunk = "x".repeat(MAX_TEMPLATE_TEXT_BYTES);
  const total = Array.from({ length: Math.ceil(MAX_TEMPLATE_BYTES / MAX_TEMPLATE_TEXT_BYTES) + 1 },
    /** 逐个造满额文件。 */ (_, index) => ({ path: `templates/t/c${index}.md`, content: chunk }));
  assert.throws(/** 累计超过 64MiB。 */ () => renderTemplates([definitionWith(total)], {}), /TOO_LARGE/);
});
