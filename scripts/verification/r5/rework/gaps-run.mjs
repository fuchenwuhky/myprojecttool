/**
 * R5-01 缺口补齐返工的入口：把真实库的隔离副本再复制成夹具库，补登记三个测试项目，
 * 然后逐行调用 gaps-checks.mjs 的核对函数，把每行的期望与实际写成 JSON 输出。
 * 只在临时夹具目录里写；真实库、真实项目目录、宿主与已批准窗口都不动，证据不含截图。
 */

import { randomUUID } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import Database from "better-sqlite3";
import { boot, createHarness } from "../renderer-harness.mjs";
import { closeService, must, openService } from "../service-runtime.mjs";
import { installElementFallback, rowArtifacts, rowDocs, rowGaps, rowGit, rowGitStates, rowPathSamples,
  rowPlanPermission, rowPlanVersions, rowPlans, rowProjectSelect, rowSettings, rowTeam, rowTeamPermission,
  rowTemplatePreview } from "./gaps-checks.mjs";

/** 取命令行参数；缺参数直接失败，避免误开真实库。 */
function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0 || !process.argv[index + 1]) throw new Error(`MISSING_${name.toUpperCase()}`);
  return resolve(process.argv[index + 1]);
}

/** 逐文件复制目录；递归 cpSync 在本机复制大库时会静默中断，故自行遍历并逐个复制。 */
function copyTree(source, target) {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) copyTree(from, to);
    else if (entry.isFile()) copyFileSync(from, to);
  }
}

/** 复制隔离副本为夹具库，并补登记四个测试项目；返回夹具目录、项目编号与真实路径。 */
function buildFixture(dataDirectory) {
  const root = join(tmpdir(), "myprojecttool-C02-R5-01-rework");
  rmSync(root, { recursive: true, force: true });
  const data = join(root, "C01 数据验证");
  copyTree(dataDirectory, data);
  const plain = join(root, "夹具目录", "普通目录");
  mkdirSync(plain, { recursive: true });
  const notDirectory = join(root, "夹具目录", "占位文件.txt");
  writeFileSync(notDirectory, "夹具文件，用于验证不是目录的提示。\n");
  const missing = join(root, "夹具目录", "不存在目录");
  const spaced = join(root, "带 空格 目录");
  const spacedDoc = join(spaced, "docs", "PLN-0001-路径样本-v1.2.md");
  mkdirSync(join(spaced, "docs"), { recursive: true });
  writeFileSync(spacedDoc, "# 路径样本\n\n用于验证含空格与中文的目录能按真实路径读取。\n");
  const database = new Database(join(data, "C01 内部验证.sqlite"));
  try {
    const purpose = database.prepare("select purpose from directory_grant limit 1").get().purpose;
    const insertGrant = database.prepare("insert into directory_grant (id, purpose, normalized_path, created_at, revoked_at) values (?, ?, ?, ?, null)");
    const insertProject = database.prepare("insert into project (id, name, remote_kind, remote_url, enterprise_state, directory_grant_id, created_at, revision) values (?, ?, 'none', null, 'not_applicable', ?, ?, 1)");
    const now = new Date().toISOString();
    const ids = {};
    const rows = [["missing", "返工夹具-缺目录", missing], ["notDirectory", "返工夹具-非目录", notDirectory],
      ["notRepo", "返工夹具-普通目录", plain], ["spaced", "返工夹具-空格路径", spaced]];
    for (const [key, name, path] of rows) {
      const grantId = randomUUID();
      const projectId = randomUUID();
      insertGrant.run(grantId, purpose, path, now);
      insertProject.run(projectId, name, grantId, now);
      ids[key] = projectId;
    }
    return { root, data, ids, paths: { missing, notDirectory, plain, spaced, spacedDoc } };
  } finally {
    database.close();
  }
}

/** 建一次独立渲染环境并引导，供一行核对独占一个沙箱。 */
async function freshHarness(service) {
  const harness = createHarness(service.bridge);
  await boot(harness.context);
  installElementFallback(harness.context);
  return harness;
}

/** 主流程：建夹具库、逐行核对、输出 JSON；结束时关闭服务连接。 */
async function main() {
  const dataDirectory = argument("data");
  const startedAt = new Date().toISOString();
  const fixture = buildFixture(dataDirectory);
  const service = openService(fixture.data, fixture.root);
  try {
    const projects = must(service.deps, "project.list", {}).items;
    const current = projects.find(/** 找当前项目。 */ (item) => item.isCurrent);
    const projectId = current.id;
    const repoRoot = current.rootPath;
    const rows = {};
    rows["R-01-A-P01目录不可用"] = await rowProjectSelect(service, await freshHarness(service));
    rows["R-01-B-P01模板预演"] = await rowTemplatePreview(service, await freshHarness(service), projectId, repoRoot);
    rows["R-05-A-P05节点跳转与版本"] = await rowPlans(service, await freshHarness(service), projectId);
    rows["R-05-A-P05版本取值"] = await rowPlanVersions(service, await freshHarness(service));
    rows["R-05-B-P05编辑权限"] = await rowPlanPermission(service, await freshHarness(service));
    rows["R-06-A-P06哈希与类型"] = await rowArtifacts(service, await freshHarness(service), projectId, repoRoot);
    rows["R-07-A-P07分支与分页"] = await rowGit(service, await freshHarness(service), projectId);
    rows["R-07-A-P07状态文字"] = await rowGitStates(service, await freshHarness(service), projectId, fixture);
    rows["R-09-B-P09四类分列"] = await rowTeam(service, await freshHarness(service), projectId);
    rows["R-09-B-P09结束权限"] = await rowTeamPermission(service, await freshHarness(service));
    rows["R-10-A-P10五块独立"] = await rowSettings(service, await freshHarness(service), projectId);
    rows["R-11-A文档库分类与数量"] = await rowDocs(service, await freshHarness(service), projectId, repoRoot);
    rows["路径样本-含空格与中文"] = rowPathSamples(service, fixture.ids.spaced, fixture.paths.spacedDoc);
    rows["C类四项现状"] = await rowGaps(service, await freshHarness(service), projectId);
    const checks = Object.values(rows).reduce(/** 汇总核对条数。 */ (sum, row) => sum + row.checks.length, 0);
    const passed = Object.values(rows).reduce(/** 汇总通过条数。 */ (sum, row) => sum + row.checks.filter(/** 通过的核对。 */ (check) => check.pass).length, 0);
    process.stdout.write(`${JSON.stringify({
      startedAt, finishedAt: new Date().toISOString(), dataDirectory,
      fixtureDirectory: fixture.root, fixtureWrites: [
        "夹具库副本 C01 数据验证/C01 内部验证.sqlite",
        "夹具目录/普通目录（空目录）", "夹具目录/占位文件.txt",
        "带 空格 目录/docs/PLN-0001-路径样本-v1.2.md",
        "directory_grant 4 行", "project 4 行"
      ],
      schemaVersion: service.deps.database.pragma("user_version", true),
      projects: projects.map(/** 只留核对需要的字段。 */ (item) => ({ name: item.name, isCurrent: item.isCurrent,
        rootPath: item.rootPath, available: item.directory.available, reason: item.directory.reason })),
      rows, totals: { checks, passed, failed: checks - passed }
    }, null, 2)}\n`);
  } finally {
    closeService(service);
  }
}

await main();
