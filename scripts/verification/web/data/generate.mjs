/**
 * 合成测试项目的造数入口：在显式合成测试根内打开真实服务，按固定种子登记项目，
 * 写入 30 天数据、文档、证据与 Git 提交，最后输出计数清单供复核按同一口径核对。
 * 只写调用方给出的合成测试根；不碰真实数据目录、真实项目与主记录仓库。
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertIsolated } from "../isolation.mjs";
import { callAt, closeService, must, mustAt, openService } from "../../r5/service-runtime.mjs";
import { collectCounts, writeCounts } from "./counts.mjs";
import { GENERATOR_VERSION, RANGE, resetWorkspace, workspacePaths, writeMarker } from "./layout.mjs";
import { createRandom, dayAt, iso } from "./seed.mjs";
import { seedNotices, seedObservations, seedQuestions } from "./loader.mjs";
import { buildNodes, writeDocs, writeDotC01, writeEvidence } from "./writers/files.mjs";
import { registerProject, seedRoles, seedSources } from "./writers/project.mjs";
import { seedAssignments, seedPlans, seedTasks } from "./writers/work.mjs";
import { commitPaths } from "./writers/git.mjs";
import { commitTimeline } from "./writers/timeline.mjs";

/** 仓库根：本文件在 scripts/verification/web/data 下，向上四层即仓库根。 */
export const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));

/** 默认种子；同一种子重跑得到同一序列，复核可按计数清单逐项比对。 */
const DEFAULT_SEED = 20261029;

/** 证据分两批落盘；中间那次扫描用于核对“缺证据”批次，不等于数据不完整。 */
const FIRST_EVIDENCE_NODES = 400;

/** 文档版本反例的目标文件；三个版本之后再用过期修订保存一次，确认冲突被拒。 */
const VERSION_DOC = "docs/plan/MPL-0001-总体计划.md";

/** 打印用法；不生成任何数据。 */
function usage() {
  process.stdout.write([
    "用法：node scripts/verification/web/data/generate.mjs --workspace <合成测试根> [--seed 20261029] [--force]",
    "说明：--workspace 必须是空目录或不含其他文件的目录；已有标记的测试目录需 --force 才重建。",
    ""
  ].join("\n"));
}

/** 收下一个取值型参数；缺值直接失败。 */
function takeValue(options, argv, index, key) {
  const raw = argv[index + 1];
  if (raw === undefined) throw new Error(`SHELL_ARGUMENT_MISSING:${argv[index]}`);
  options[key] = key === "seed" ? Number(raw) : raw;
  return index + 1;
}

/** 处理开关型参数；不是开关返回 false，交给取值分支。 */
function applySwitch(options, flag) {
  if (flag === "--help" || flag === "-h") options.help = true;
  else if (flag === "--force") options.force = true;
  else return false;
  return true;
}

/** 解析命令行；缺 --workspace 或种子非法直接失败，避免误写默认目录。 */
function parseArgs(argv) {
  const options = { seed: DEFAULT_SEED, force: false };
  const valued = { "--workspace": "workspace", "--seed": "seed" };
  for (let index = 0; index < argv.length; index += 1) {
    if (applySwitch(options, argv[index])) continue;
    const key = valued[argv[index]];
    if (!key) throw new Error(`SHELL_ARGUMENT_UNKNOWN:${argv[index]}`);
    index = takeValue(options, argv, index, key);
  }
  return checkArgs(options);
}

/** 收尾校验：帮助直接返回，其余必须有工作目录与正整数种子。 */
function checkArgs(options) {
  if (options.help) return options;
  if (!options.workspace) throw new Error("SHELL_WORKSPACE_REQUIRED");
  if (!Number.isInteger(options.seed) || options.seed <= 0) throw new Error("SHELL_SEED_INVALID");
  return options;
}

/** 文本的 sha256；与服务端保存版本时使用的基线哈希同一算法。 */
function sha256Of(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** `.c01` 任职登记：六个合成任职，最后一个已结束，覆盖在职与历史两种状态。 */
function specRoles(roles) {
  return roles.map(/** 逐条转成规范文件条目。 */ (role, index) => ({ id: role.id, role: role.name,
    agent: "合成测试执行者", model: index === 0 ? null : "未核验", startedAt: iso(dayAt(3, 9)),
    endedAt: index === roles.length - 1 ? iso(dayAt(24, 18)) : null }));
}

/** 合并两批证据的归档日索引；同一日期合并到同一数组。 */
function mergeDays(left, right) {
  const merged = new Map(left);
  for (const [day, paths] of right) merged.set(day, [...(merged.get(day) ?? []), ...paths]);
  return merged;
}

/** 扫描结果的类别计数；只数检查项，不代替页面结论。 */
function summaryOfScan(scan) {
  const count = /** 按类别数检查项。 */ (category) => scan.checks.filter(/** 只留同类检查项。 */ (check) => check.category === category).length;
  return { checks: scan.checks.length, succeeded: count("succeeded"), missing: count("missing"),
    rejected: count("rejected") };
}

/** 给计划文档追加三个版本；随后用过期修订再保存一次，确认冲突被拒并留痕。 */
function saveDocVersions(service, projectId, projectRoot) {
  const file = join(projectRoot, VERSION_DOC);
  let current = readFileSync(file, "utf8");
  for (let step = 1; step <= 3; step += 1) {
    const content = `${current}\n## 合成修订 ${step}\n\n本段由造数脚本追加，用于核对文档版本、备份与恢复。\n`;
    mustAt(service.deps, "docs.save", { projectId, path: VERSION_DOC, content, intent: "update", newPath: null,
      baseSha256: sha256Of(current) }, { expectedRevision: step - 1 });
    current = content;
  }
  const stale = callAt(service.deps, "docs.save", { projectId, path: VERSION_DOC, content: `${current}\n`,
    intent: "update", newPath: null, baseSha256: sha256Of(current) }, { expectedRevision: 2 });
  if (stale.ok || stale.error !== "CONFLICT_VERSION") throw new Error(`DOC_CONFLICT_EXPECTED:${stale.error ?? "ok"}`);
  commitPaths(projectRoot, { message: "合成数据：计划文档改版留档", dateIso: iso(dayAt(28, 21)), paths: [VERSION_DOC] });
  return { versions: 3, conflict: stale.error };
}

/** 第二个合成项目：数据量刻意很小，只用于核对项目列表、切换以及切换后的数据隔离。 */
function buildAltProject(service, paths, mainProjectId) {
  const root = join(paths.workspace, "project-alt");
  mkdirSync(join(root, "docs", "collaboration"), { recursive: true });
  const project = registerProject(service, `C02 合成测试项目 · 切换核对（${RANGE.to}）`, root);
  must(service.deps, "project.setCurrent", { projectId: project.projectId });
  const roles = seedRoles(service, project.projectId);
  const nodes = ["需求核对", "实现", "自测"].map(/** 每个主题一个影子节点。 */ (topic, index) => ({
    id: `ALT-NODE-${index + 1}`, name: `影子节点 ${index + 1} · ${topic}`,
    status: index === 0 ? "进行中" : "待开始", ownerRoleId: roles[index].id, updatedAt: iso(dayAt(29, 10, index)) }));
  writeDotC01({ project: root }, { projectId: project.projectId, projectName: project.projectName,
    createdAt: project.createdAt, roles: specRoles(roles), nodes });
  for (const [index, title] of ["影子项目约定", "影子项目工作计划"].entries()) {
    writeFileSync(join(root, "docs", "collaboration", `GOV-000${index + 2}-${title}.md`),
      `# ${title}\n\n本文件属于第二个合成测试项目，只用于核对切换后两份数据不会互相顶替。\n`, "utf8");
  }
  const index = must(service.deps, "docs.index", { projectId: project.projectId });
  must(service.deps, "project.setCurrent", { projectId: mainProjectId });
  return { name: project.projectName, root, nodes: nodes.length, docs: index.items.length };
}

/** 按依赖顺序造数：先登记与计划，再落盘节点与文档，最后装载事实、问答与通知。 */
function build(service, paths, random) {
  const project = registerProject(service, `C02 合成测试项目 · ${RANGE.from}～${RANGE.to}`, paths.project);
  const roles = seedRoles(service, project.projectId);
  const sources = seedSources(service, project.projectId, paths.project);
  const tasks = seedTasks(service, project);
  const plans = seedPlans(service, { tasks, random });
  const nodes = buildNodes(plans.flatMap(/** 取出全部阶段。 */ (plan) => plan.stages),
    roles.map(/** 只取任职编号。 */ (role) => role.id), random);
  writeDotC01(paths, { projectId: project.projectId, projectName: project.projectName,
    createdAt: project.createdAt, roles: specRoles(roles), nodes });
  const docs = writeDocs(paths, random);
  const head = writeEvidence(paths, nodes.slice(0, FIRST_EVIDENCE_NODES), random, 0);
  const firstScan = must(service.deps, "project.scan", { projectId: project.projectId });
  const tail = writeEvidence(paths, nodes.slice(FIRST_EVIDENCE_NODES), random, FIRST_EVIDENCE_NODES);
  const timeline = commitTimeline(paths.project, { docs, evidenceByDay: mergeDays(head.byDay, tail.byDay) });
  const versions = saveDocVersions(service, project.projectId, paths.project);
  const secondScan = must(service.deps, "project.scan", { projectId: project.projectId });
  const assignments = seedAssignments(service, { projectId: project.projectId, tasks, roles });
  const observations = seedObservations(service, { projectId: project.projectId, sources, tasks, random });
  const questionIds = seedQuestions(service, { projectId: project.projectId, sources, tasks,
    assignments: assignments.created });
  const notices = seedNotices(service, { projectId: project.projectId, questionIds });
  const index = must(service.deps, "docs.index", { projectId: project.projectId });
  const alt = buildAltProject(service, paths, project.projectId);
  return { project, alt, nodes, docs, timeline, versions, observations, notices, docIndexEntries: index.items.length,
    assignments: assignments.created.length, scans: { first: summaryOfScan(firstScan),
      second: summaryOfScan(secondScan) } };
}

/** 生成入口：核隔离、开库、造数、写计数清单，最后关库并打印摘要。 */
function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return usage();
  const paths = workspacePaths(options.workspace);
  resetWorkspace(paths, options.force);
  writeMarker(paths, { seed: options.seed });
  assertIsolated({ workspace: paths.workspace, data: paths.data, project: paths.project, repoRoot });
  const service = openService(paths.data, paths.workspace);
  try {
    const built = build(service, paths, createRandom(options.seed));
    const counts = collectCounts({ service, paths, seed: options.seed, generator: GENERATOR_VERSION, range: RANGE,
      projectId: built.project.projectId, nodes: built.nodes.length, docs: built.docs,
      docIndexEntries: built.docIndexEntries, observations: built.observations, alt: built.alt });
    const file = writeCounts(paths, counts);
    process.stdout.write(`${JSON.stringify({ ok: true, data: { counts: file, workspace: paths.workspace,
      projectId: built.project.projectId, scale: counts.scale, observations: counts.observations,
      tables: counts.tables, files: counts.files, git: counts.git, scans: built.scans, docVersions: built.versions,
      assignments: built.assignments, notices: built.notices, alt: built.alt,
      status: "造数完成，浏览器联调未开始" } }, null, 2)}\n`);
  } finally {
    closeService(service);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ ok: false, error: String(error && error.message ? error.message : error) })}\n`);
    process.exitCode = 1;
  }
}
