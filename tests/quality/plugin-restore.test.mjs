import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prepareBackup } from "../../scripts/verification/plugin/prepare-plugin-install.mjs";
import { restoreBatch } from "../../scripts/verification/plugin/restore-plugin-profile.mjs";

/** 一份合成 profile：含本项目条目、其他插件与用户后来会改的模型字段。 */
function buildProfile() {
  const root = mkdtempSync(join(tmpdir(), "c01-profile-"));
  writeFileSync(join(root, "package.json"), `${JSON.stringify({ name: "synthetic-profile",
    dependencies: { "@myprojecttool/c01-collector": "file:./collector.tgz", "@other/plugin": "1.0.0" },
    dsh: { profile: { bundles: ["dsh-base", "@myprojecttool/c01-collector", "@other/plugin"] },
      model: { provider: "cline", name: "before" } } }, null, 2)}\n`, "utf8");
  writeFileSync(join(root, "cordis.patch.yml"), ["# 合成配置", "plugins:", "  - id: dsh-base",
    "    config:", "      theme: light", "  - id: myprojecttool-c01-collector", "    name: '@myprojecttool/c01-collector'",
    "    config:", "      sourceId: synthetic", "  - id: other-plugin", "    config: {}"].join("\n") + "\n", "utf8");
  writeFileSync(join(root, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
  writeFileSync(join(root, "pnpm-workspace.yaml"), "packages: []\n", "utf8");
  return root;
}

/** 模拟窗口后用户自己的改动：换模型提供方、加一个插件。 */
function applyUserChanges(profile) {
  const manifest = JSON.parse(readFileSync(join(profile, "package.json"), "utf8"));
  manifest.dsh.model = { provider: "cline2", name: "after-user-edit" };
  manifest.dsh.profile.bundles.push("@user/extra-plugin");
  writeFileSync(join(profile, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

test("撤回只删除本项目条目并保留用户后来改动", /** 验证合成 profile 的包清单与 patch 只撤本项目，用户模型与他人插件保留。 */ () => {
  const profile = buildProfile();
  const backupRoot = mkdtempSync(join(tmpdir(), "c01-backup-"));
  try {
    const prepared = prepareBackup(profile, backupRoot);
    applyUserChanges(profile);
    const report = restoreBatch(prepared.directory, profile);
    const manifest = JSON.parse(readFileSync(join(profile, "package.json"), "utf8"));
    assert.equal(manifest.dsh.profile.bundles.includes("@myprojecttool/c01-collector"), false, "本项目 bundle 已移除");
    assert.equal(manifest.dsh.profile.bundles.includes("@user/extra-plugin"), true, "用户新加插件必须保留");
    assert.equal(manifest.dsh.profile.bundles.includes("dsh-base"), true, "原有插件必须保留");
    assert.equal(manifest.dependencies["@myprojecttool/c01-collector"], undefined, "本项目依赖已移除");
    assert.equal(manifest.dependencies["@other/plugin"], "1.0.0", "其他依赖必须保留");
    assert.equal(manifest.dsh.model.provider, "cline2", "用户改过的提供方必须保留");
    assert.equal(manifest.dsh.model.name, "after-user-edit");
    const patch = readFileSync(join(profile, "cordis.patch.yml"), "utf8");
    assert.equal(patch.includes("myprojecttool-c01-collector"), false, "本项目 patch 行已移除");
    assert.equal(patch.includes("id: dsh-base"), true, "其他 patch 条目保留");
    assert.equal(patch.includes("theme: light"), true, "其他配置逐字保留");
    assert.equal(patch.includes("id: other-plugin"), true);
    assert.equal(report.conflicts.length, 0);
  } finally {
    rmSync(profile, { recursive: true, force: true });
    rmSync(backupRoot, { recursive: true, force: true });
  }
});

test("备份批次不覆盖历史且锁文件变化时报冲突", /** 验证批次唯一、旧备份不被覆盖、变化过的锁文件只报冲突不写回。 */ () => {
  const profile = buildProfile();
  const backupRoot = mkdtempSync(join(tmpdir(), "c01-backup2-"));
  try {
    const first = prepareBackup(profile, backupRoot);
    assert.throws(/** 同一批次编号必须拒绝。 */ () => prepareBackup(profile, backupRoot, first.batchId), /BATCH_EXISTS/);
    const second = prepareBackup(profile, backupRoot);
    assert.notEqual(second.batchId, first.batchId, "新一次备份必须是新批次");
    writeFileSync(join(profile, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n# 用户后来改动\n", "utf8");
    const report = restoreBatch(second.directory, profile);
    assert.equal(report.conflicts.some(/** 锁文件被改动过。 */ (item) => item.name === "pnpm-lock.yaml"), true);
    assert.equal(readFileSync(join(profile, "pnpm-lock.yaml"), "utf8").includes("用户后来改动"), true,
      "冲突时不得覆盖用户改动");
  } finally {
    rmSync(profile, { recursive: true, force: true });
    rmSync(backupRoot, { recursive: true, force: true });
  }
});
