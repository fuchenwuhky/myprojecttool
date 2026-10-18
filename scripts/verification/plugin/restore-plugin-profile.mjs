import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveHelper, sha256, unprotectBytes } from "./protected-store.mjs";

/** 本项目在 profile 中的固定标识；撤回只处理与它相关的条目。 */
const bundleName = "@myprojecttool/c01-collector";
const rowId = "myprojecttool-c01-collector";
/** 只处理这四个文件；其余文件与目录一律不碰。 */
const files = ["package.json", "pnpm-lock.yaml", "cordis.patch.yml", "pnpm-workspace.yaml"];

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

/** 判断一行是否本项目条目行（允许行尾空白，不接受其他 id）。 */
function isProjectRow(line) {
  return new RegExp(`^\\s*-\\s*id:\\s*${rowId}\\s*$`).test(line);
}

/** 计算行的缩进宽度；只用于比较同层关系。 */
function indentOf(line) {
  return line.length - line.trimStart().length;
}

/** 找到本项目条目块的结束位置（含）：从起始行之后包含空行、注释与更深缩进的行，
 *  注释和空行本身**不能**结束条目（同层注释也属于本项目条目内部）；遇到下一个条目
 *  （任意缩进的 `- id:`／`- name:`）或同层/更浅的正文行即停。
 *  末尾连续空行与独立注释不计入块，避免吞掉邻接插件之间的分隔。参数 lines 为全部行，start 为起始下标。 */
function blockEnd(lines, start) {
  const base = indentOf(lines[start]);
  let last = start;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    if (/^\s*-\s*(id|name):/.test(line)) break;
    if (indentOf(line) <= base) break;
    last = index;
  }
  return last;
}

/** 从 cordis.patch.yml 中只移除本项目那一行及其缩进块（含块内空行与注释），其余行逐字保留。
 *  返回新文本与是否改动；没有匹配行时保持原文。 */
function stripProjectRow(text) {
  const lines = text.split("\n");
  const start = lines.findIndex(/** 定位本项目条目起始行。 */ (line) => isProjectRow(line));
  if (start < 0) return { text, changed: false };
  const end = blockEnd(lines, start);
  const kept = [...lines.slice(0, start), ...lines.slice(end + 1)];
  return { text: kept.join("\n"), changed: true };
}

/** 按清单核对一个备份文件：存在、密文哈希、可解密、明文哈希都对得上才算有效，返回明文。
 *  entry 为 {name, batch, record, helper}；任一不符抛稳定编号，绝不返回可疑内容。 */
function verifiedPlaintext(entry) {
  const { name, batch, record, helper } = entry;
  const path = resolve(batch, name);
  if (!record || !existsSync(path)) throw new Error("BACKUP_MISSING");
  const cipher = readFileSync(path);
  if (sha256(cipher) !== record.ciphertextSha256) throw new Error("BACKUP_CORRUPTED");
  const plain = unprotectBytes(helper, batch, path);
  if (sha256(plain) !== record.plaintextSha256) throw new Error("BACKUP_CORRUPTED");
  return plain;
}

/** 清单里只允许固定助手名称；解析为仓库内固定路径，避免清单指向任意脚本。 */
function manifestHelper(manifest) {
  if (manifest.helper !== "protect.ps1") throw new Error("BACKUP_HELPER_UNSUPPORTED");
  return undefined;
}

/** 读取备份批次：先核对目标与清单，再逐个核对完整性；全部通过才返回可用明文。
 *  batch 为备份批次目录，profile 为目标 profile，manifest 为清单。 */
function verifyBatch(batch, profile, manifest) {
  if (resolve(manifest.profile ?? "") !== resolve(profile)) throw new Error("BACKUP_TARGET_MISMATCH");
  const helper = resolveHelper(manifestHelper(manifest));
  const contents = {};
  for (const name of files) {
    const record = manifest.files?.[name];
    if (!record) continue;
    contents[name] = verifiedPlaintext({ name, batch, record, helper });
  }
  return contents;
}

/** package.json：在当前文件上只删本项目条目，因此用户后来改的模型、提供方与其他插件都保留。
 *  备份只用于完整性核对与锁文件比较，不用它整份覆盖当前配置。 */
function restoreJson(contents, profile, options) {
  if (!contents["package.json"]) return { name: "package.json", action: "missing", changed: false };
  const current = resolve(profile, "package.json");
  if (!existsSync(current)) return { name: "package.json", action: "missing", changed: false };
  const parsed = JSON.parse(readFileSync(current, "utf8"));
  const changed = stripProjectEntries(parsed);
  if (changed && options.dryRun !== true) {
    writeFileSync(current, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  }
  return { name: "package.json", action: changed ? "stripped-project-entries" : "unchanged", changed };
}

/** cordis.patch.yml：在当前文件上只删本项目那一行及其缩进块，其他条目与注释逐字保留。 */
function restorePatch(contents, profile, options) {
  if (!contents["cordis.patch.yml"]) return { name: "cordis.patch.yml", action: "missing", changed: false };
  const current = resolve(profile, "cordis.patch.yml");
  if (!existsSync(current)) return { name: "cordis.patch.yml", action: "missing", changed: false };
  const result = stripProjectRow(readFileSync(current, "utf8"));
  if (result.changed && options.dryRun !== true) {
    writeFileSync(current, result.text, "utf8");
  }
  return { name: "cordis.patch.yml", action: result.changed ? "removed-project-row" : "unchanged",
    changed: result.changed };
}

/** 锁文件：与备份一致时视为没有变化；不一致只登记冲突、不写入，避免覆盖用户或包管理器的新状态。
 *  entry 为 {name, profile, account, report}。 */
function restoreLockFile(entry) {
  const { name, profile, account, report } = entry;
  const backup = account[name];
  if (!backup) return { name, action: "missing", changed: false };
  const current = resolve(profile, name);
  if (!existsSync(current)) return { name, action: "missing", changed: false };
  if (sha256(readFileSync(current)) === sha256(backup)) return { name, action: "unchanged", changed: false };
  report.conflicts.push({ name, reason: "CHANGED_SINCE_BACKUP" });
  return { name, action: "conflict-left-untouched", changed: false };
}

/** 撤回单个 profile：先完整校验备份，再只删本项目条目；锁文件变化报冲突不写回。
 *  batch 为备份批次目录，profile 为目标 profile，options 支持 dryRun。 */
export function restoreBatch(batch, profile, options = {}) {
  const manifestPath = resolve(batch, "manifest.json");
  if (!existsSync(manifestPath)) throw new Error("BATCH_MANIFEST_MISSING");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const contents = verifyBatch(resolve(batch), resolve(profile), manifest);
  const report = { batch: resolve(batch), profile: resolve(profile), files: [], conflicts: [] };
  report.files.push(restoreJson(contents, profile, options));
  report.files.push(restorePatch(contents, profile, options));
  for (const name of ["pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
    report.files.push(restoreLockFile({ name, profile, account: contents, report }));
  }
  return report;
}

if (process.argv[1]?.endsWith("restore-plugin-profile.mjs")) {
  const batch = process.argv[2];
  const profileFlag = process.argv.indexOf("--profile");
  if (!batch) {
    process.stderr.write("用法：node restore-plugin-profile.mjs <备份批次目录> --profile <profile 目录> [--dry-run]\n");
    process.exitCode = 1;
  } else {
    const profile = process.argv[profileFlag + 1] ?? "";
    try {
      const report = restoreBatch(batch, profile, { dryRun: process.argv.includes("--dry-run") });
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      if (report.conflicts.length > 0) process.exitCode = 2;
    } catch (error) {
      process.stderr.write(`${error instanceof Error ? error.message : "RESTORE_FAILED"}\n`);
      process.exitCode = 3;
    }
  }
}
