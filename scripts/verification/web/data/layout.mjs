/**
 * 合成测试根的目录布局、标记文件与清理规则：所有造数路径都从工作目录派生，
 * 不接受调用方另指目录；重复生成必须先给 --force，避免覆盖非测试目录里的既有文件。
 */

import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { MARKER_FILE, MARKER_KIND } from "../isolation.mjs";

/** 生成器版本；写入标记与计数清单，便于复核同一种子是否得到同一版本的数据。 */
export const GENERATOR_VERSION = "c02-web-test/1";

/** 造数区间口径；与交接要求的 30 个日历日一致。 */
export const RANGE = Object.freeze({ from: "2026-09-29", to: "2026-10-29" });

/** 从工作目录派生的固定布局；库目录由服务首次打开时创建，这里只登记路径。 */
export function workspacePaths(workspace) {
  const root = resolve(workspace);
  const project = join(root, "project");
  return { workspace: root, project, data: join(root, "data"), docs: join(project, "docs"),
    evidence: join(project, "evidence"), marker: join(root, MARKER_FILE), logs: join(root, "logs") };
}

/** 清空上一次生成的产物；已有产物要显式 --force，非测试目录一律拒绝覆盖。 */
export function resetWorkspace(paths, force) {
  const marked = existsSync(paths.marker);
  if (marked && !force) throw new Error("SHELL_WORKSPACE_EXISTS");
  if (!marked && existsSync(paths.workspace) && readdirSync(paths.workspace).length > 0) {
    throw new Error("SHELL_WORKSPACE_NOT_MARKED");
  }
  for (const dir of [paths.project, paths.data, paths.logs, join(paths.workspace, "collector-config")]) {
    rmSync(dir, { recursive: true, force: true });
  }
  rmSync(join(paths.workspace, "shell.json"), { force: true });
  rmSync(join(paths.workspace, "c02-web-test-counts.json"), { force: true });
  for (const dir of [paths.project, paths.docs, paths.evidence, paths.logs]) mkdirSync(dir, { recursive: true });
}

/** 写合成测试根标记；测试壳只认这个标记，缺标记的目录一律拒绝启动。 */
export function writeMarker(paths, options) {
  const body = { kind: MARKER_KIND, generator: GENERATOR_VERSION, seed: options.seed,
    projectRoot: paths.project, dataDirectory: paths.data, range: RANGE,
    note: "合成测试数据，不是真实业务记录" };
  writeFileSync(paths.marker, `${JSON.stringify(body, null, 2)}\n`, "utf8");
}
