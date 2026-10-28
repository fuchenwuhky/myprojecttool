/**
 * R5-01 缺口补齐返工的逐行核对：A 类六项、B 类三项、R-11 文档库，另记载 C 类四项现状。
 * 每行核对只读真实服务的返回值与渲染层文本；不写库、不写真实项目目录、不留截图。
 * 三个状态（目录不存在／不是目录／不是 Git 仓库）取自调用方预置的夹具库，路径与编号由入口脚本传入。
 */

import { createHash } from "node:crypto";
import { closeSync, openSync, readSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { capturePage, evaluate, settle, visibleText } from "../renderer-harness.mjs";
import { must } from "../service-runtime.mjs";

/** 文档索引收录的文本类型；与 docs/list.ts 的 LISTABLE 一致，用于独立数磁盘。 */
const LISTABLE = /\.(md|json|log|txt)$/i;

/** 协作约定二十类前缀，另加「其他文档」；只用于独立核对数量。 */
const PREFIXES = ["POS", "BRD", "GOV", "MPL", "STA", "RES", "DES", "ARC", "PLN", "RMP",
  "CHK", "EVD", "COD", "DEL", "ACC", "RWK", "CHG", "ISS", "DEC", "INI"];

/** 按块计算文件 SHA-256，避免整份读入大文件。 */
function sha256File(path) {
  const hash = createHash("sha256");
  const descriptor = openSync(path, "r");
  const buffer = Buffer.alloc(1 << 20);
  try {
    let read = readSync(descriptor, buffer, 0, buffer.length, null);
    while (read > 0) {
      hash.update(buffer.subarray(0, read));
      read = readSync(descriptor, buffer, 0, buffer.length, null);
    }
  } finally {
    closeSync(descriptor);
  }
  return hash.digest("hex");
}

/** 递归列出普通文件的绝对路径；目录链接与文件链接一律跳过。 */
function walkFiles(root) {
  const found = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const full = join(root, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) found.push(...walkFiles(full));
    else if (entry.isFile()) found.push(full);
  }
  return found;
}

/** 文档前缀：取文件名第一段，落在二十类内才认，否则归「其他文档」。 */
function prefixOf(path) {
  const first = basename(path).split("-")[0].toUpperCase();
  return PREFIXES.includes(first) ? first : "OTHER";
}

/** 按前缀计数；二十类加「其他文档」全部给零，缺类不省略。 */
function tally(paths) {
  const out = {};
  for (const prefix of PREFIXES.concat("OTHER")) out[prefix] = 0;
  for (const path of paths) out[prefixOf(path)] += 1;
  return out;
}

/** 页面提交摘要按七位显示，与服务完整哈希比较时取同长度前缀。 */
function shortHash(hash) {
  return String(hash || "").slice(0, 7);
}

/** 记一条逐字比较的核对：期望与实际都留原文，不一致时 pass 为 false。 */
function record(row, name, expected, actual) {
  row.checks.push({ name, expected, actual, pass: JSON.stringify(expected) === JSON.stringify(actual) });
}

/** 取关键词附近的一段原文；找不到时给空串，避免把整页文字当摘录。 */
function sliceAround(text, keyword, span) {
  const at = text.indexOf(keyword);
  return at < 0 ? "" : text.slice(at, at + keyword.length + span);
}

/** 记一条现状或样本记载：只写实测值，不判定通过。 */
function note(row, name, actual) {
  row.records.push({ name, actual });
}

/** 伪 DOM 只登记视口与弹窗容器；补一个按编号建元素的兜底，供弹窗确认按钮等使用。 */
export function installElementFallback(context) {
  evaluate(context, `window.__extraElements = {};
var __origById = document.getElementById.bind(document);
document.getElementById = function (id) {
  const found = __origById(id);
  if (found) return found;
  const made = window.__extraElements[id] || document.createElement('div');
  window.__extraElements[id] = made;
  return made;
};`);
}

/** 渲染一页并结算异步读取；返回渲染层结算后的 HTML 与可见文本。 */
async function readPage(harness, page, options = {}) {
  await capturePage(harness, page, options);
  await settle();
  await settle();
  const html = harness.container.innerHTML;
  return { html, text: visibleText(html) };
}

/** 读取当前弹窗可见文本并关闭弹窗。 */
function readModal(context) {
  const html = evaluate(context, "document.getElementById('modal-container').innerHTML");
  evaluate(context, "closeModal()");
  return visibleText(html);
}

/** R-01 P01：不可用目录的真实提示原文与可重复进入。 */
export async function rowProjectSelect(service, harness) {
  const row = { checks: [], records: [], notes: [] };
  const items = must(service.deps, "project.list", {}).items;
  const byName = {};
  for (const item of items) byName[item.name] = item;
  const missing = byName["返工夹具-缺目录"];
  const notDirectory = byName["返工夹具-非目录"];
  const repo = items.find(/** 找当前项目。 */ (item) => item.isCurrent);
  record(row, "缺目录 available", false, missing.directory.available);
  record(row, "缺目录 reason 原文", "目录不存在或无法访问", missing.directory.reason);
  record(row, "非目录 reason 原文", "该路径不是目录", notDirectory.directory.reason);
  record(row, "正常目录 available", true, repo.directory.available);
  record(row, "正常目录 reason", null, repo.directory.reason);
  const page = await readPage(harness, "project-select");
  record(row, "选择页出现缺目录提示原文", true, page.text.includes("目录不存在或无法访问"));
  record(row, "缺目录卡片指向检查入口", true, page.html.includes(`showUnavailableDirectoryPrompt('${missing.id}')`));
  evaluate(harness.context, `showUnavailableDirectoryPrompt(${JSON.stringify(missing.id)})`);
  const first = readModal(harness.context);
  evaluate(harness.context, `showUnavailableDirectoryPrompt(${JSON.stringify(missing.id)})`);
  const second = readModal(harness.context);
  record(row, "弹窗标题带项目名", true, first.includes(`目录不可用：${missing.name}`));
  record(row, "弹窗给出登记目录", true, first.includes(missing.directory.checkedPath));
  record(row, "弹窗给出服务检查结果原文", true, first.includes("目录不存在或无法访问"));
  record(row, "弹窗写明不改动真实磁盘且未切换", true, first.includes("不会改动真实磁盘或文件"));
  record(row, "两次进入文本一致", first, second);
  const cardAt = page.text.indexOf("目录不存在或无法访问");
  row.records.push({ name: "缺目录卡片附近文字", actual: cardAt < 0 ? "" : page.text.slice(Math.max(0, cardAt - 80), cardAt + 120) });
  return row;
}

/** B-1 P01：模板预演只出结果、不执行初始化、不创建或覆盖文件。 */
export async function rowTemplatePreview(service, harness, projectId, repoRoot) {
  const row = { checks: [], records: [], notes: [] };
  const countInitRuns = /** 数初始化执行记录。 */ () => service.deps.database.get("select count(*) c from init_run").c;
  const countDocs = /** 数真实文档文件。 */ () => walkFiles(join(repoRoot, "docs")).length;
  const beforeInit = countInitRuns();
  const beforeDocs = countDocs();
  const page = await readPage(harness, "project-select");
  record(row, "选择页有模板预演入口", true, page.text.includes("模板预演（只读）"));
  record(row, "入口写明不执行初始化", true, page.text.includes("不执行初始化"));
  await evaluate(harness.context, "showTemplatePreviewPrompt()");
  const modal = readModal(harness.context);
  record(row, "预演弹窗标注只读", true, modal.includes("（只读）"));
  record(row, "预演示出文件动作", true, /将创建|已存在，跳过|冲突，不覆盖/.test(modal));
  record(row, "预演弹窗写明没有创建或覆盖", true, modal.includes("没有执行初始化，没有创建或覆盖任何文件"));
  record(row, "预演后 init_run 条数不变", beforeInit, countInitRuns());
  record(row, "预演后真实文档文件数不变", beforeDocs, countDocs());
  const template = (must(service.deps, "templates.list", {}).items || [])[0];
  const preview = must(service.deps, "templates.preview", { projectId, templateId: template.id, variables: {} });
  record(row, "服务预演带预演哈希", true, /^[0-9a-f]{16,}$/.test(preview.previewHash || ""));
  record(row, "服务预演首份文件出现在弹窗", true, modal.includes(basename((preview.files || [])[0].path)));
  const entryAt = page.text.indexOf("模板预演（只读）");
  row.records.push({ name: "模板预演入口文字", actual: entryAt < 0 ? "" : page.text.slice(entryAt, entryAt + 160) });
  row.records.push({ name: "模板预演弹窗文字", actual: modal.slice(0, 400) });
  row.records.push({ name: "服务预演哈希与前三份文件", actual: {
    previewHash: preview.previewHash,
    files: (preview.files || []).slice(0, 3).map(/** 取动作与路径。 */ (file) => `${file.action} ${file.path}`)
  } });
  return row;
}

/** R-05 P05：节点跳转落点与版本号取真实值。 */
export async function rowPlans(service, harness, projectId) {
  const row = { checks: [], records: [], notes: [] };
  const nodes = must(service.deps, "node.tree", { projectId }).nodes || [];
  const page = await readPage(harness, "plans");
  record(row, "档案馆有节点跳转入口", true, page.text.includes("节点跳转"));
  record(row, "诊断入口显示编辑入口", true, /编辑|修订并另存/.test(page.text));
  evaluate(harness.context, "showPlanNodeJumpPrompt()");
  const jump = readModal(harness.context);
  record(row, "跳转清单列出全部真实节点编号", true,
    nodes.every(/** 每个真实节点编号都在清单里。 */ (node) => jump.includes(node.id)));
  record(row, "跳转清单写明未在库内登记关联", true, jump.includes("未在库内登记关联"));
  row.records.push({ name: "节点跳转清单文字", actual: jump.slice(0, 400) });
  const node = nodes[0];
  evaluate(harness.context, `onPlanActionClick({ target: { closest: () => ({ dataset: { planAction: 'node', nodeId: ${JSON.stringify(node.id)} } }) } })`);
  await settle();
  await settle();
  record(row, "点选节点后落到节点详情", "node-detail", evaluate(harness.context, "AppState.currentPage"));
  const detail = visibleText(harness.container.innerHTML);
  record(row, "节点详情显示该节点名称", true, detail.includes(node.name));
  row.records.push({ name: "服务首个节点编号与名称", actual: { id: node.id, name: node.name } });
  row.records.push({ name: "平台当前节点编号", actual: evaluate(harness.context, "AppState.currentNodeId") });
  row.records.push({ name: "节点详情可见文字前 160 字", actual: detail.slice(0, 160) });
  return row;
}

/** R-05 版本号：保存版本显示库内修订号，未登记版本按文件名标注或写明未登记。 */
export async function rowPlanVersions(service, harness) {
  const row = { checks: [], records: [], notes: [] };
  const docs = must(service.deps, "docs.index", { projectId: evaluate(harness.context, "AppState.currentProjectId") });
  const withVersion = docs.items.find(/** 有保存版本。 */ (item) => item.version);
  const byFile = docs.items.find(/** 文件名带 vX.Y 但没有保存版本。 */ (item) => !item.version && /-v\d+(?:\.\d+)*\.md$/i.test(item.path));
  if (withVersion) {
    record(row, "保存版本显示库内修订号", `r${withVersion.version.revision}`,
      evaluate(harness.context, `c02MapPlan(${JSON.stringify(withVersion)}).version`));
  } else row.notes.push("副本里没有保存版本样本。");
  if (byFile) {
    const marked = byFile.path.match(/-v(\d+(?:\.\d+)*)\.md$/i);
    record(row, "文件名版本按文件名显示", `文件名 v${marked[1]}`,
      evaluate(harness.context, `c02MapPlan(${JSON.stringify(byFile)}).version`));
    await readPage(harness, "plans");
    evaluate(harness.context, `selectPlan(${JSON.stringify(byFile.path)})`);
    await settle();
    await settle();
    const reader = visibleText(harness.container.innerHTML);
    record(row, "页面上出现该文档版本文字", true, reader.includes(`版本: 文件名 v${marked[1]}`));
    row.records.push({ name: "选定文档路径", actual: byFile.path });
  } else row.notes.push("副本里没有文件名带版本的样本。");
  const plain = docs.items.find(/** 既无保存版本也无文件名版本。 */ (item) => !item.version && !/-v\d+(?:\.\d+)*\.md$/i.test(item.path));
  if (plain) {
    await readPage(harness, "plans");
    evaluate(harness.context, `selectPlan(${JSON.stringify(plain.path)})`);
    await settle();
    await settle();
    record(row, "无版本样本显示未登记版本", true, visibleText(harness.container.innerHTML).includes("版本: 未登记版本"));
    row.records.push({ name: "无版本样本路径", actual: plain.path });
  } else row.notes.push("副本里没有「既无保存版本也无文件名版本」的样本。");
  return row;
}

/** B-2 P05：编辑入口按能力显示或隐藏；节点跳转保持只读可用。 */
export async function rowPlanPermission(service, harness) {
  const row = { checks: [], records: [], notes: [] };
  const page = await readPage(harness, "plans");
  record(row, "诊断入口能力清单含 edit", true,
    evaluate(harness.context, "LiveRows.rowOf(AppState.currentProjectId).capabilities.includes('edit')"));
  record(row, "诊断入口页面显示编辑入口", true, /编辑|修订并另存/.test(page.text));
  const editAt = page.html.indexOf('id="btn-plan-edit"');
  row.records.push({ name: "编辑入口按钮片段", actual: editAt < 0 ? "" : page.html.slice(editAt, editAt + 180) });
  evaluate(harness.context, "(function () { window.__caps = LiveRows.rowOf(AppState.currentProjectId).capabilities.slice();"
    + "LiveRows.rowOf(AppState.currentProjectId).capabilities = window.__caps.filter(function (c) { return c !== 'edit'; });"
    + "renderCurrentView(); })()");
  const hidden = visibleText(harness.container.innerHTML);
  record(row, "无 edit 时隐藏编辑入口", true, hidden.includes("当前入口没有编辑权限，不显示可写入口"));
  record(row, "无 edit 时节点跳转仍在", true, hidden.includes("节点跳转"));
  row.records.push({ name: "无 edit 时阅读区说明", actual: sliceAround(hidden, "当前入口没有编辑权限", 60) });
  evaluate(harness.context, "(function () { LiveRows.rowOf(AppState.currentProjectId).capabilities = window.__caps;"
    + "renderCurrentView(); })()");
  row.notes.push("已批准的两个窗口都带 edit，无 edit 的入口没有真实样本；隐藏分支是把同一份能力报表临时去掉 edit 后在沙箱内重绘，按模拟记载。");
  return row;
}

/** R-06 P06：哈希与磁盘实算一致，类型区分显示。 */
export async function rowArtifacts(service, harness, projectId, repoRoot) {
  const row = { checks: [], records: [], notes: [] };
  const page = await readPage(harness, "artifacts");
  const artifact = evaluate(harness.context, "(function () { const r = LiveRows.rowOf(AppState.currentProjectId);"
    + "return (r.artifacts || []).find(function (a) { return a.previewable && /\\.md$/i.test(a.path); }) || null; })()");
  if (!artifact) {
    row.notes.push("副本里没有可预览的 Markdown 证据，本行未取到样本。");
    return row;
  }
  const types = evaluate(harness.context, "LiveRows.rowOf(AppState.currentProjectId).artifacts.map(function (a) { return a.type; })");
  const total = evaluate(harness.context, "getProject().artifacts.length");
  const countMatch = page.text.match(/共 ?(\d+) 项/);
  record(row, "成品与证据条目数与清单一致", total, countMatch ? Number(countMatch[1]) : null);
  record(row, "证据清单类型取自服务", true, types.indexOf(artifact.type) >= 0);
  row.records.push({ name: "证据类型分布", actual: types.slice(0, 12) });
  evaluate(harness.context, `previewArtifact(${JSON.stringify(artifact.id)}, true)`);
  await settle();
  await settle();
  const html = harness.container.innerHTML;
  const shown = visibleText(html);
  const diskHash = sha256File(join(repoRoot, artifact.path));
  record(row, "证据行哈希与磁盘实算一致", diskHash, artifact.sha256);
  record(row, "页面显示完整哈希且与磁盘一致", true, shown.includes(diskHash));
  record(row, "页面类型同时给出种类与扩展名", true, shown.includes(`${artifact.typeLabel}（${artifact.typeName}）`));
  record(row, "文件大小与磁盘一致", statSync(join(repoRoot, artifact.path)).size, artifact.size);
  record(row, "类型筛选含真实扩展名", true, html.includes(`value="${artifact.type}"`));
  const typeAt = html.indexOf('onchange="handleArtifactTypeFilter');
  row.records.push({ name: "类型筛选片段", actual: typeAt < 0 ? "" : html.slice(typeAt, typeAt + 300) });
  const metaAt = shown.indexOf("类型：");
  row.records.push({ name: "证据元信息文字", actual: metaAt < 0 ? "" : shown.slice(metaAt, metaAt + 280) });
  return row;
}

/** R-07 P07：多分支与分页可翻；非仓库与读取失败各有明确状态。 */
export async function rowGit(service, harness, projectId) {
  const row = { checks: [], records: [], notes: [] };
  const page = await readPage(harness, "git");
  const state = evaluate(harness.context, "(function () { const r = LiveRows.rowOf(AppState.currentProjectId);"
    + "return { isRepo: r.gitIsRepo, current: r.gitCurrent, branches: r.gitBranches, branch: r.gitBranch,"
    + "count: r.gitCommits.length, next: Boolean(r.gitNextCursor), error: (window.__c02SliceErrors || {}).git || '' }; })()");
  const first = must(service.deps, "git.read", { projectId, limit: 60 });
  record(row, "识别为 Git 仓库", true, state.isRepo);
  record(row, "读到多个本地分支", true, state.branches.length > 1);
  record(row, "没有读取失败", "", state.error);
  record(row, "首屏条数与服务一致", first.commits.length, state.count);
  record(row, "服务给出下一页游标", true, Boolean(first.nextCursor));
  record(row, "工具栏显示已加载与下一页", true, page.text.includes("已加载") && page.text.includes("服务端还有下一页"));
  record(row, "分支选项没有假的全部分支", false, page.text.includes("全部分支"));
  record(row, "工具栏已加载条数与行对象一致", true, page.text.includes(`已加载 ${state.count} 条`));
  const barAt = page.text.indexOf("已加载");
  row.records.push({ name: "Git 工具栏文字", actual: barAt < 0 ? "" : page.text.slice(barAt, barAt + 120) });
  evaluate(harness.context, "loadMoreGitCommits()");
  await settle();
  await settle();
  const second = must(service.deps, "git.read", { projectId, limit: 60, cursor: first.nextCursor });
  record(row, "追加第二页后条数增加", first.commits.length + second.commits.length,
    evaluate(harness.context, "LiveRows.rowOf(AppState.currentProjectId).gitCommits.length"));
  record(row, "第二页首条与服务一致", shortHash(second.commits[0].hash),
    evaluate(harness.context, `LiveRows.rowOf(AppState.currentProjectId).gitCommits[${first.commits.length}].hash`));
  const other = state.branches.find(/** 挑一个非当前分支。 */ (branch) => branch !== state.current) || null;
  if (other) {
    evaluate(harness.context, `handleGitBranchChange(${JSON.stringify(other)})`);
    await settle();
    await settle();
    const branchState = evaluate(harness.context, "(function () { const r = LiveRows.rowOf(AppState.currentProjectId);"
      + "return { branch: r.gitBranch, first: (r.gitCommits[0] || {}).hash || '' }; })()");
    const serviceOther = must(service.deps, "git.read", { projectId, branch: other, limit: 60 });
    record(row, "换分支后行内分支名", other, branchState.branch);
    record(row, "换分支后首条与服务一致", shortHash(serviceOther.commits[0].hash), branchState.first);
    record(row, "页面分支文字跟随切换", true, visibleText(harness.container.innerHTML).includes(`分支 ${other}`));
  } else row.notes.push("副本只有一个分支，未取到换分支样本。");
  return row;
}

/** R-07 状态：非 Git 仓库与读取失败各给出明确标题、原因与入口。 */
export async function rowGitStates(service, harness, projectId, fixture) {
  const row = { checks: [], records: [], notes: [] };
  evaluate(harness.context, `AppState.currentProjectId = ${JSON.stringify(fixture.ids.notRepo)};`);
  await evaluate(harness.context, "LiveRows.refreshGit()");
  await capturePage(harness, "git");
  await settle();
  await settle();
  const nonRepo = visibleText(harness.container.innerHTML);
  record(row, "非仓库状态标题", true, nonRepo.includes("当前项目目录不是 Git 仓库"));
  record(row, "非仓库给出重读与设置入口", true, nonRepo.includes("重新读取") && nonRepo.includes("查看系统设置"));
  record(row, "非仓库不显示提交", 0, evaluate(harness.context, "LiveRows.rowOf(AppState.currentProjectId).gitCommits.length"));
  row.records.push({ name: "非仓库项目编号", actual: fixture.ids.notRepo });
  row.records.push({ name: "非仓库态可见文字前 160 字", actual: nonRepo.slice(0, 160) });
  evaluate(harness.context, `AppState.currentProjectId = ${JSON.stringify(projectId)};`);
  evaluate(harness.context, "(function () { const bridge = c02Bridge(); window.__readGit = bridge.readGit;"
    + "bridge.readGit = function () { return Promise.reject(new Error('本地服务未连接')); }; })()");
  await evaluate(harness.context, "LiveRows.refreshGit(LiveRows.rowOf(AppState.currentProjectId).gitBranch, null, false)");
  await capturePage(harness, "git");
  await settle();
  await settle();
  const offline = visibleText(harness.container.innerHTML);
  record(row, "读取失败状态标题", true, offline.includes("读取本地仓库失败"));
  record(row, "读取失败显示原因原文", true, offline.includes("本地服务未连接"));
  record(row, "读取失败不保留旧提交", 0, evaluate(harness.context, "LiveRows.rowOf(AppState.currentProjectId).gitCommits.length"));
  row.records.push({ name: "读取失败态可见文字前 160 字", actual: offline.slice(0, 160) });
  evaluate(harness.context, "c02Bridge().readGit = window.__readGit;");
  row.notes.push("读取失败是把同一桥接的 readGit 临时改为拒绝 Promise 后重读，按注入失败记载，没有伪造错误文案。");
  return row;
}

/** R-09 P09：四类记录分列并与库内直接计数一致。 */
export async function rowTeam(service, harness, projectId) {
  const row = { checks: [], records: [], notes: [] };
  const page = await readPage(harness, "team");
  const active = evaluate(harness.context, "(function () { const r = LiveRows.rowOf(AppState.currentProjectId);"
    + "return (r.members.activeRoles || []).map(function (m) { return { id: m.id, activity: m.activity }; }); })()");
  record(row, "在岗任职卡显示四类记录", true,
    ["开工上报", "交付记录", "观察记录", "身份核对"].every(/** 四个标签都要出现。 */ (label) => page.text.includes(label)));
  const id = active[0].id;
  const database = service.deps.database;
  const sql = {
    startReports: database.get("select count(*) c from start_report where assignment_id = ?", [id]).c,
    deliveries: database.get("select count(*) c from delivery where assignment_id = ?", [id]).c,
    observations: database.get("select count(*) c from observation o join run_binding rb on rb.id = o.binding_id where rb.assignment_id = ?", [id]).c,
    identityChecks: database.get("select count(*) c from identity_check where assignment_id = ?", [id]).c
  };
  record(row, "四类统计与库内直接计数一致", sql,
    { startReports: active[0].activity.startReports, deliveries: active[0].activity.deliveries,
      observations: active[0].activity.observations, identityChecks: active[0].activity.identityChecks });
  const numbers = [...page.html.matchAll(/<dt>(开工上报|交付记录|观察记录|身份核对)<\/dt><dd>(\d+)<\/dd>/g)]
    .map(/** 取页面数字。 */ (match) => Number(match[2])).slice(0, 4);
  record(row, "页面首卡四类数字", [sql.startReports, sql.deliveries, sql.observations, sql.identityChecks], numbers);
  const cardAt = page.text.indexOf("开工上报");
  row.records.push({ name: "成员卡四类分列片段", actual: cardAt < 0 ? "" : page.text.slice(Math.max(0, cardAt - 80), cardAt + 300) });
  return row;
}

/** R-09 权限：「结束与替换」入口按 edit 显示或隐藏。 */
export async function rowTeamPermission(service, harness) {
  const row = { checks: [], records: [], notes: [] };
  const page = await readPage(harness, "team");
  record(row, "诊断入口显示结束此任职", true, page.text.includes("结束此任职"));
  evaluate(harness.context, "(function () { window.__caps = LiveRows.rowOf(AppState.currentProjectId).capabilities.slice();"
    + "LiveRows.rowOf(AppState.currentProjectId).capabilities = window.__caps.filter(function (c) { return c !== 'edit'; });"
    + "renderCurrentView(); })()");
  const hidden = visibleText(harness.container.innerHTML);
  record(row, "无 edit 时不显示结束入口", false, hidden.includes("结束此任职"));
  record(row, "无 edit 时写明不显示可写入口", true, hidden.includes("当前入口没有结束或替换任职的权限，不显示可写入口"));
  row.records.push({ name: "无 edit 时的成员页说明", actual: sliceAround(hidden, "当前入口没有结束或替换任职的权限", 40) });
  evaluate(harness.context, "(function () { LiveRows.rowOf(AppState.currentProjectId).capabilities = window.__caps;"
    + "renderCurrentView(); })()");
  row.notes.push("无 edit 入口没有真实样本；隐藏分支以同一能力报表临时去掉 edit 后重绘，按模拟记载。");
  return row;
}

/** R-10 P10：许可、撤回、格式、扫描账本与逐工具能力五块各自独立。 */
export async function rowSettings(service, harness, projectId) {
  const row = { checks: [], records: [], notes: [] };
  const countBatches = /** 数扫描批次。 */ () => service.deps.database.get("select count(*) c from scan_batch").c;
  const beforeBatches = countBatches();
  const page = await readPage(harness, "settings");
  for (const title of ["来源与许可", "启用与撤回", "工具格式", "逐工具能力", "扫描账本"]) {
    record(row, `区块「${title}」独立显示`, true, page.text.includes(title));
  }
  const sources = must(service.deps, "source.read", { projectId }).sources || [];
  record(row, "来源数与服务一致", sources.length,
    evaluate(harness.context, "LiveRows.rowOf(AppState.currentProjectId).sources.length"));
  if (sources.length > 0) {
    const label = evaluate(harness.context, `c02SourceName(${JSON.stringify(sources[0])})`);
    record(row, "来源在四块各出现一次", 4, page.html.split(label).length - 1);
  }
  const batch = (must(service.deps, "scan.list", { projectId }).batches || [])[0];
  record(row, "扫描账本显示最近批次编号", true, page.text.includes(batch.id));
  record(row, "账本计数与批次一致", true,
    page.text.includes(`发现 ${batch.discovered}`) && page.text.includes(`拒绝 ${batch.rejected}`)
    && page.text.includes(`缺失 ${batch.missing}`));
  record(row, "打开设置没有触发新扫描批次", beforeBatches, countBatches());
  record(row, "目录检查改为先扫描再读取", true, page.text.includes("重新扫描并读取")
    && !page.text.includes("不触发真实扫描"));
  const blockAt = page.text.indexOf("来源与许可");
  row.records.push({ name: "设置页五块文字", actual: blockAt < 0 ? "" : page.text.slice(blockAt, blockAt + 420) });
  return row;
}

/** R-11 文档库：分类覆盖磁盘真实分类，数量与磁盘一致。 */
export async function rowDocs(service, harness, projectId, repoRoot) {
  const row = { checks: [], records: [], notes: [] };
  const index = must(service.deps, "docs.index", { projectId });
  const diskFiles = walkFiles(join(repoRoot, "docs")).filter(/** 只数可索引文本。 */ (path) => LISTABLE.test(path));
  const disk = tally(diskFiles);
  const indexed = tally(index.items.map(/** 只取路径。 */ (item) => item.path));
  record(row, "索引条数与磁盘文件数一致", diskFiles.length, index.items.length);
  record(row, "逐类数量与磁盘一致", disk, indexed);
  const page = await readPage(harness, "plans");
  const rendered = {};
  for (const match of page.html.matchAll(/archive-cat-prefix">([A-Z]+)<\/span>\s*<span class="archive-cat-name">[^<]*<\/span>\s*<\/div>\s*<span class="archive-cat-count">(\d+) 份/g)) {
    rendered[match[1]] = Number(match[2]);
  }
  record(row, "档案馆逐类数量与磁盘一致", disk, rendered);
  record(row, "长期文档与按日期两段分开", true, page.text.includes("长期文档") && page.text.includes("按日期"));
  row.records.push({ name: "磁盘逐类文档数", actual: disk });
  const at = page.html.indexOf("archive-cat-prefix");
  row.records.push({ name: "档案馆分类片段", actual: at < 0 ? page.text.slice(0, 160) : page.html.slice(Math.max(0, at - 40), at + 220) });
  return row;
}

/** 路径样本：含空格与中文的目录下，服务按真实路径读到文档并实算哈希；不切换当前项目。 */
export function rowPathSamples(service, projectId, docAbsolute) {
  const row = { checks: [], records: [], notes: [] };
  const project = (must(service.deps, "project.list", {}).items || []).find(/** 找该夹具项目。 */ (item) => item.id === projectId);
  const root = project ? project.rootPath : "";
  record(row, "项目根同时含空格与中文", true, /\s/.test(root) && /[\u4e00-\u9fa5]/.test(root));
  record(row, "含空格目录判定为可用", true, Boolean(project && project.directory.available));
  const index = must(service.deps, "docs.index", { projectId });
  const item = (index.items || [])[0] || {};
  record(row, "索引读到该文档", "docs/PLN-0001-路径样本-v1.2.md", item.path);
  record(row, "索引哈希与磁盘实算一致", sha256File(docAbsolute), item.sha256);
  record(row, "索引只读到这一份文档", 1, (index.items || []).length);
  row.records.push({ name: "含空格与中文的项目根", actual: root });
  row.records.push({ name: "该目录分类计数", actual: index.totals });
  row.notes.push("含空格路径只做服务级只读读取：切换当前项目会写指针与审计，超出本轮「不做写」，故不切页。");
  return row;
}

/** C 类四项：本轮回工不改实现，只记载现状与样本缺口。 */
export async function rowGaps(service, harness, projectId) {
  const row = { checks: [], records: [], notes: [] };
  const database = service.deps.database;
  const tree = await readPage(harness, "nodetree");
  const nodes = must(service.deps, "node.tree", { projectId }).nodes || [];
  note(row, "P03 节点条数", nodes.length);
  note(row, "P03 带角色的节点条数", nodes.filter(/** 只数已登记归属角色的节点。 */ (node) => node.ownerRoleId).length);
  note(row, "P03 页面出现「全部角色」下拉", /全部角色/.test(tree.text));
  note(row, "P03 折叠态页面含「节点」字样", /节点/.test(tree.text));
  note(row, "P03 折叠态页面含「阶段」字样", /阶段/.test(tree.text));
  note(row, "P08 当前项目发生时间为空的观察条数", database.get("select count(*) c from observation where project_id = ? and (occurred_at is null or occurred_at = '')", [projectId]).c);
  note(row, "P08 全库发生时间为空的观察条数", database.get("select count(*) c from observation where occurred_at is null or occurred_at = ''").c);
  note(row, "R-12 当前项目问答决定记录条数", database.get("select count(*) c from question_decision where project_id = ?", [projectId]).c);
  note(row, "R-12 全库问答决定记录条数", database.get("select count(*) c from question_decision").c);
  note(row, "R-13 当前项目签名记录条数", database.get("select count(*) c from agent_signature where project_id = ?", [projectId]).c);
  const questions = await readPage(harness, "questions");
  note(row, "问答页出现签名读取面", /签名/.test(questions.text));
  row.notes.push("C 类四项按 DEC-20261028-003 只记证据缺口，不改实现；下列数值为副本库实测。");
  return row;
}
