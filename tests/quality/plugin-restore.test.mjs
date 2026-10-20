import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareBackup } from "../../scripts/verification/plugin/prepare-plugin-install.mjs";
import { restoreBatch } from "../../scripts/verification/plugin/restore-plugin-profile.mjs";

const bundle = "@myprojecttool/c01-collector";
const marker = "PLACEHOLDER_BACKUP_SECRET_NOT_REAL";

/** 一份合成 profile：本项目条目带块内空行/同层注释、其他插件、用户改过的提供方与占位“秘密”。 */
function buildProfile(name, blankLine = false, sameLevelComment = false) {
  const root = mkdtempSync(join(tmpdir(), `c01-${name}-`));
  writeFileSync(join(root, "package.json"), `${JSON.stringify({ name: "synthetic-profile",
    dependencies: { [bundle]: "file:./collector.tgz", "@other/plugin": "1.0.0" },
    dsh: { profile: { bundles: ["dsh-base", bundle, "@other/plugin"] }, provider: "user-changed" } }, null, 2)}\n`,
    "utf8");
  const row = ["- id: myprojecttool-c01-collector", "  name: '@myprojecttool/c01-collector'",
    ...(blankLine ? [""] : []), ...(sameLevelComment ? ["# 本项目配置如下"] : []), "  config:",
    "    sourceId: PLACEHOLDER_SOURCE"];
  writeFileSync(join(root, "cordis.patch.yml"),
    ["# 合成配置", "plugins:", "  - id: dsh-base", "    config:", "      theme: light", ...row,
      "  - id: provider", "    config:", `      apiKey: ${marker}`, ""].join("\n"), "utf8");
  writeFileSync(join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
  writeFileSync(join(root, "pnpm-workspace.yaml"), "packages: []\n", "utf8");
  return root;
}

/** 备份后模拟用户自己的改动：换提供方、加插件、改锁文件。 */
function applyUserChanges(profile) {
  const manifest = JSON.parse(readFileSync(join(profile, "package.json"), "utf8"));
  manifest.dsh.provider = "cline2";
  manifest.dsh.profile.bundles.push("@user/extra-plugin");
  writeFileSync(join(profile, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  appendFileSync(join(profile, "pnpm-lock.yaml"), "# 用户后来改动\n", "utf8");
}

test("撤回只删除本项目条目并保留用户后来改动", { skip: process.platform !== 'win32' ? 'Windows 专有（PowerShell/DPAPI）' : false }, /** 验证块内空行、同层注释、邻接条目、用户改动与其他插件都正确处理。 */ () => {
  const profile = buildProfile("blank-row", true, true);
  const backupRoot = mkdtempSync(join(tmpdir(), "c01-backup-"));
  try {
    const prepared = prepareBackup(profile, backupRoot);
    applyUserChanges(profile);
    const report = restoreBatch(prepared.directory, profile);
    const manifest = JSON.parse(readFileSync(join(profile, "package.json"), "utf8"));
    assert.equal(manifest.dsh.profile.bundles.includes(bundle), false, "本项目 bundle 已移除");
    assert.equal(manifest.dsh.profile.bundles.includes("@other/plugin"), true, "其他插件保留");
    assert.equal(manifest.dsh.profile.bundles.includes("@user/extra-plugin"), true, "用户新加插件保留");
    assert.equal(manifest.dsh.provider, "cline2", "用户改过的提供方保留");
    assert.equal(manifest.dependencies[bundle], undefined, "本项目依赖已移除");
    const patch = readFileSync(join(profile, "cordis.patch.yml"), "utf8");
    assert.equal(patch.includes("myprojecttool-c01-collector"), false, "本项目条目行已移除");
    assert.equal(patch.includes("PLACEHOLDER_SOURCE"), false, "本项目 config 不得残留");
    assert.equal(patch.includes("id: dsh-base"), true, "前一条目保留");
    assert.equal(patch.includes("id: provider"), true, "后一条目保留");
    assert.equal(patch.includes(marker), true, "邻接条目内容逐字保留");
    assert.equal(report.conflicts.some(/** 锁文件被用户改过。 */ (item) => item.name === "pnpm-lock.yaml"), true);
  } finally {
    rmSync(profile, { recursive: true, force: true });
    rmSync(backupRoot, { recursive: true, force: true });
  }
});

test("备份落盘是受保护密文且可恢复", { skip: process.platform !== 'win32' ? 'Windows 专有（PowerShell/DPAPI）' : false }, /** 验证备份不含明文、解密可还原原文、批次不覆盖历史。 */ () => {
  const profile = buildProfile("protected");
  const backupRoot = mkdtempSync(join(tmpdir(), "c01-backup2-"));
  try {
    const prepared = prepareBackup(profile, backupRoot);
    const stored = readFileSync(join(prepared.directory, "cordis.patch.yml"));
    assert.equal(stored.includes(Buffer.from(marker)), false, "备份不得包含明文占位内容");
    assert.equal(stored.toString("latin1").includes("plugins:"), false, "备份不是可直接阅读的文本");
    assert.equal(prepared.manifest.protection, "dpapi-current-user");
    assert.throws(/** 同一批次编号必须拒绝。 */ () => prepareBackup(profile, backupRoot, prepared.batchId), /BATCH_EXISTS/);
    const second = prepareBackup(profile, backupRoot);
    assert.notEqual(second.batchId, prepared.batchId, "新一次备份必须是新批次");
    const report = restoreBatch(prepared.directory, profile);
    assert.equal(report.files.find(/** 取 patch 结果。 */ (item) => item.name === "cordis.patch.yml").changed, true);
  } finally {
    rmSync(profile, { recursive: true, force: true });
    rmSync(backupRoot, { recursive: true, force: true });
  }
});

test("损坏或指向别的目标的备份在写入前被拒绝", { skip: process.platform !== 'win32' ? 'Windows 专有（PowerShell/DPAPI）' : false }, /** 验证完整性校验在改动目标前完成，损坏批次与错目标都抛稳定错误。 */ () => {
  const profile = buildProfile("integrity");
  const other = buildProfile("other-target");
  const backupRoot = mkdtempSync(join(tmpdir(), "c01-backup3-"));
  try {
    const prepared = prepareBackup(profile, backupRoot);
    const before = readFileSync(join(profile, "package.json"));
    appendFileSync(join(prepared.directory, "package.json"), "TAMPERED", "utf8");
    assert.throws(/** 密文被改动必须拒绝。 */ () => restoreBatch(prepared.directory, profile), /BACKUP_CORRUPTED/);
    assert.equal(readFileSync(join(profile, "package.json")).equals(before), true, "被拒绝时目标不得改动");
    const clean = prepareBackup(profile, backupRoot);
    assert.throws(/** 备份不属于该目标时必须拒绝。 */ () => restoreBatch(clean.directory, other), /BACKUP_TARGET_MISMATCH/);
    assert.equal(readFileSync(join(other, "package.json")).toString("utf8").includes(bundle), true,
      "错目标未被改动");
  } finally {
    for (const path of [profile, other]) rmSync(path, { recursive: true, force: true });
    rmSync(backupRoot, { recursive: true, force: true });
  }
});

test("dry-run 只报告不写回", { skip: process.platform !== 'win32' ? 'Windows 专有（PowerShell/DPAPI）' : false }, /** 验证预演不修改任何目标文件。 */ () => {
  const profile = buildProfile("dry-run");
  const backupRoot = mkdtempSync(join(tmpdir(), "c01-backup4-"));
  try {
    const prepared = prepareBackup(profile, backupRoot);
    const before = readFileSync(join(profile, "package.json"));
    const report = restoreBatch(prepared.directory, profile, { dryRun: true });
    assert.equal(report.files.find(/** 取包清单结果。 */ (item) => item.name === "package.json").changed, true);
    assert.equal(readFileSync(join(profile, "package.json")).equals(before), true, "预演不得写回");
  } finally {
    rmSync(profile, { recursive: true, force: true });
    rmSync(backupRoot, { recursive: true, force: true });
  }
});
