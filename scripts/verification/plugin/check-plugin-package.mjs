import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const tarball = process.argv[2];
if (!tarball || !existsSync(tarball)) {
  process.stdout.write(`${JSON.stringify({ ok: false, reason: "TARBALL_MISSING" })}\n`);
  process.exit(1);
}

/** 在独占临时目录内解包；结束后由调用方统一清理，不写仓库与用户目录。 */
function unpack(target) {
  execFileSync("tar", ["-xzf", tarball, "-C", target], { stdio: "ignore" });
  return join(target, "package");
}

/** 校验包清单：名称、版本、类型、入口与 bundle patch 声明都必须存在。 */
function checkManifest(root) {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const patch = manifest?.dsh?.bundle?.patch;
  const problems = [];
  if (typeof manifest.name !== "string" || manifest.name.length === 0) problems.push("NAME");
  if (typeof manifest.version !== "string" || manifest.version.length === 0) problems.push("VERSION");
  if (manifest.type !== "module") problems.push("TYPE");
  if (typeof manifest.main !== "string" || !existsSync(join(root, manifest.main))) problems.push("MAIN");
  if (typeof patch !== "string" || !existsSync(join(root, patch))) problems.push("PATCH");
  return { manifest, patch, problems };
}

/** 校验 patch 内容：只允许一行 insert，且该行的 id 与包名唯一对应。 */
function checkPatch(root, patchPath, bundleName) {
  const text = readFileSync(join(root, patchPath), "utf8");
  const rows = [...text.matchAll(/^\s*-\s*id:\s*(\S+)\s*$/gm)].map(/** 取出每行的 id 值。 */ (match) => match[1]);
  const names = [...text.matchAll(/^\s*name:\s*(.+?)\s*$/gm)].map(/** 取出每行的 name 值并去掉引号。 */ (match) => match[1].replace(/^['"]|['"]$/g, ""));
  const problems = [];
  if (!/^- insert:/m.test(text)) problems.push("NO_INSERT");
  if (rows.length !== 1) problems.push("ROW_COUNT");
  if (!names.includes(bundleName)) problems.push("NAME_MISMATCH");
  return { rows, names, problems, parsedBy: "structural" };
}

/** 加载入口模块并核对官方允许的两种导出形式之一；不执行任何业务动作。 */
async function checkEntry(root, main) {
  const module = await import(pathToFileURL(join(root, main)).href);
  const problems = [];
  const functionForm = typeof module.apply === "function" && Array.isArray(module.inject) && typeof module.name === "string";
  const classForm = typeof module.default === "function";
  if (!functionForm && !classForm) problems.push("EXPORT_FORM");
  return { functionForm, classForm, inject: module.inject ?? null, name: module.name ?? null, problems };
}

const staging = mkdtempSync(join(tmpdir(), "c01-plugin-check-"));
try {
  const root = unpack(staging);
  const manifest = checkManifest(root);
  const patch = manifest.patch === undefined ? { rows: [], names: [], problems: ["PATCH"], parsedBy: "none" }
    : checkPatch(root, manifest.patch, manifest.manifest.name);
  const entry = await checkEntry(root, manifest.manifest.main);
  const problems = [...manifest.problems, ...patch.problems, ...entry.problems];
  process.stdout.write(`${JSON.stringify({ ok: problems.length === 0, bundle: manifest.manifest.name,
    version: manifest.manifest.version, patchRows: patch.rows, patchNames: patch.names, patchParsedBy: patch.parsedBy,
    exportForm: entry.functionForm ? "apply" : entry.classForm ? "class" : "none", inject: entry.inject,
    problems })}\n`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
