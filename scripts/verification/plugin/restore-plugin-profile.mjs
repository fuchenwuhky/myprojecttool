import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** 本项目在 profile 中的固定标识；撤回只处理与它相关的条目。 */
const bundleName = "@myprojecttool/c01-collector";
const rowId = "myprojecttool-c01-collector";
/** 只处理这四个文件；其余文件与目录一律不碰。 */
const files = ["package.json", "pnpm-lock.yaml", "cordis.patch.yml", "pnpm-workspace.yaml"];

/** 计算文件指纹；不存在时返回 null。 */
function digestOf(path) {
  return existsSync(path) ? createHash("sha256").update(readFileSync(path)).digest("hex") : null;
}

/** 从 JSON 对象里只移除本项目的 bundle 与依赖；其他键与其他插件保持原样，返回是否有改动。 */
function stripProjectEntries(manifest) {
  let changed = false;
  const profile = manifest?.dsh?.profile;
  if (Array.isArray(profile?.bundles) && profile.bundles.includes(bundleName)) {
    profile.bundles = profile.bundles.filter(/** 只移除本项目那一条。 */ (item) => item !== bundleName);
    changed = true;
  }
  if (manifest?.dependencies && Object.prototype.hasOwnProperty.call(manifest.dependencies, bundleName)) {
    delete manifest.dependencies[bundleName];
    changed = true;
  }
  return changed;
}

/** 从 cordis.patch.yml 中只移除本项目那一行及其缩进块；其余行逐字保留，返回新文本与是否改动。 */
function stripProjectRow(text) {
  const lines = text.split("\n");
  const kept = [];
  let changed = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!new RegExp(`^\\s*-\\s*id:\\s*${rowId}\\s*$`).test(line)) {
      kept.push(line);
      continue;
    }
    changed = true;
    const indent = line.length - line.trimStart().length;
    index += 1;
    while (index < lines.length) {
      const next = lines[index];
      const nextIndent = next.length - next.trimStart().length;
      if (next.trim() === "" || nextIndent <= indent) break;
      index += 1;
    }
    index -= 1;
  }
  return { text: kept.join("\n"), changed };
}

/** 撤回单个 profile：package.json 与 patch 只删本项目条目；锁文件仅在未变化时还原，变化就报冲突。
 *  batch 为备份批次目录，profile 为目标 profile；dryRun 为真时只报告不写入。 */
export function restoreBatch(batch, profile, options = {}) {
  const manifestPath = join(batch, "manifest.json");
  if (!existsSync(manifestPath)) throw new Error("BATCH_MANIFEST_MISSING");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const report = { batch, profile, files: [], conflicts: [] };
  for (const name of files) {
    const current = join(profile, name);
    const backup = join(batch, name);
    const backedUp = manifest.files?.[name] ?? null;
    if (!existsSync(backup)) continue;
    if (name === "package.json") {
      report.files.push(restoreJson(current, backup, options));
      continue;
    }
    if (name === "cordis.patch.yml") {
      report.files.push(restorePatch(current, backup, options));
      continue;
    }
    report.files.push(restoreIfUnchanged({ name, current, backedUp, report }));
  }
  return report;
}

/** package.json：只删本项目条目，保留用户后来修改的模型、提供方与其他插件。 */
function restoreJson(current, backup, options) {
  if (!existsSync(current)) return { name: "package.json", action: "missing", changed: false };
  const parsed = JSON.parse(readFileSync(current, "utf8"));
  const changed = stripProjectEntries(parsed);
  if (changed && options.dryRun !== true) writeFileSync(current, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  return { name: "package.json", action: changed ? "stripped-project-entries" : "unchanged", changed };
}

/** cordis.patch.yml：只删本项目那一行及其缩进块，其他条目与注释逐字保留。 */
function restorePatch(current, backup, options) {
  if (!existsSync(current)) return { name: "cordis.patch.yml", action: "missing", changed: false };
  const result = stripProjectRow(readFileSync(current, "utf8"));
  if (result.changed && options.dryRun !== true) writeFileSync(current, result.text, "utf8");
  return { name: "cordis.patch.yml", action: result.changed ? "removed-project-row" : "unchanged",
    changed: result.changed };
}

/** 锁文件：与备份一致时视为没有变化而保持原样；不一致只登记冲突、不写入，
 *  避免覆盖用户或包管理器后来产生的新状态。参数打包为一个对象以控制参数个数。 */
function restoreIfUnchanged(entry) {
  const { name, current, backedUp, report } = entry;
  const now = digestOf(current);
  if (now === null) return { name, action: "missing", changed: false };
  if (backedUp !== null && now === backedUp) return { name, action: "unchanged", changed: false };
  report.conflicts.push({ name, reason: "CHANGED_SINCE_BACKUP" });
  return { name, action: "conflict-left-untouched", changed: false };
}

if (process.argv[1]?.endsWith("restore-plugin-profile.mjs")) {
  const batch = process.argv[2];
  const profileFlag = process.argv.indexOf("--profile");
  if (!batch) {
    process.stderr.write("用法：node restore-plugin-profile.mjs <备份批次目录> [--profile <profile 目录>] [--dry-run]\n");
    process.exitCode = 1;
  } else {
    const profile = profileFlag === -1 ? process.argv[3] ?? "" : process.argv[profileFlag + 1] ?? "";
    const report = restoreBatch(resolve(batch), resolve(profile),
      { dryRun: process.argv.includes("--dry-run") });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    if (report.conflicts.length > 0) process.exitCode = 2;
  }
}
