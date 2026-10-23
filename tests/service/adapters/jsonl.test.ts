import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readLines } from "../../../packages/collectors/adapters/jsonl/read.js";

/** 建临时文件。 */
function fixture(content: string): { root: string; file: string } {
  const root = mkdtempSync(join(tmpdir(), "c02-jsonl-"));
  const file = join(root, "log.jsonl");
  writeFileSync(file, content, "utf8");
  return { root, file };
}

test("小块读取把每行完整还原，不重复不丢行", /** 验证分块边界跨行处理。 */ () => {
  const { root, file } = fixture(["alpha", "beta-gamma", "delta"].join("\n"));
  try {
    const first = readLines(file, 0, 4);
    assert.deepEqual(first.lines, ["alpha", "beta-gamma", "delta"]);
    assert.equal(first.nextOffset, 22);
    const second = readLines(file, first.nextOffset, 4);
    assert.deepEqual(second.lines, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
