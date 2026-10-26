/**
 * R5 第一件事：只读核对十个页面。
 * 用真实服务打开真实库副本，按生产 preload 的同一份桥接驱动真实渲染脚本，
 * 逐页输出文本与状态（真实项目 / 空态 / 未连接）；不写真实库，不留截图。
 */

import { resolve } from "node:path";
import { createHarness, boot, captureAll, capturePage, visibleText, evaluate } from "./renderer-harness.mjs";
import { openService, call, closeService } from "./service-runtime.mjs";

/** 每页的空态文字；与 renderer-smoke 的判定口径一致。 */
const EMPTY_MARKERS = {
  "project-select": "暂无登记项目", workbench: "这个项目还没有任务。", nodetree: "工序折线图暂无数据",
  "node-detail": "暂无工序节点详情", plans: "档案馆暂无文档", artifacts: "成品与证据暂无数据",
  "raw-records": "暂无原始事实记录", questions: "当前没有待处理的问题", team: "暂无在岗成员与任职",
  settings: "还没有项目", git: "暂无 Git 提交记录"
};

/** 示例残留关键词；页面文本出现即判为退回示例数据。 */
const DEMO_WORDS = ["镜头巡检", "电商演示", "恢复示例", "proj-vision", "proj-beta", "proj-broken"];

/** 未连接提示；任一项命中即按未连接记录。 */
const OFFLINE_MARKER = "本地服务未连接";

/** 取命令行里的数据目录参数；缺参数直接失败，避免误开真实库。 */
function dataArgument() {
  const index = process.argv.indexOf("--data");
  if (index < 0 || !process.argv[index + 1]) throw new Error("MISSING_DATA_DIRECTORY");
  return resolve(process.argv[index + 1]);
}

/** 取可选的项目参数；用于在同一副本里核对第二个项目，缺省按库里的当前项目。 */
function projectArgument() {
  const index = process.argv.indexOf("--project");
  return index < 0 ? null : process.argv[index + 1];
}

/** 读项目登记列表；读取失败按空列表记录，不当成有项目。 */
function projectItems(deps) {
  const result = call(deps, "project.list", {});
  return result.ok ? result.data.items : [];
}

/** 没有项目时的选择结果。 */
function emptySelection(projects) {
  return { projects, currentId: null, nodeCount: 0, nodeId: undefined, questionId: undefined };
}

/** 取分页结果里第一条的编号；读取失败或空列表返回 undefined。 */
function firstId(result, key) {
  if (!result.ok) return undefined;
  const items = result.data[key] ?? [];
  return items.length > 0 ? items[0].id : undefined;
}

/** 有当前项目时读节点与问答的首个编号。 */
function selectionOf(deps, projects, current) {
  const nodes = call(deps, "node.tree", { projectId: current.id });
  const questions = call(deps, "question.list", { projectId: current.id, limit: 100 });
  const nodeList = nodes.ok ? nodes.data.nodes ?? [] : [];
  return { projects, currentId: current.id, nodeCount: nodeList.length,
    nodeId: firstId(nodes, "nodes"), questionId: firstId(questions, "items") };
}

/** 读取项目、节点与问答的首个真实编号；没有数据时返回空选择。 */
function readSelection(deps) {
  const projects = projectItems(deps);
  const current = projects.find(/** 优先当前项目，其次第一个。 */ (item) => item.isCurrent) ?? projects[0] ?? null;
  return current === null ? emptySelection(projects) : selectionOf(deps, projects, current);
}

/** 判断一页的状态：未连接优先，其次空态，其余按读到真实数据。 */
function classify(text) {
  if (text.includes(OFFLINE_MARKER)) return "未连接";
  const hit = Object.entries(EMPTY_MARKERS).find(/** 找该页空态文字。 */ ([, marker]) => text.includes(marker));
  if (hit) return "空态";
  return "真实数据";
}

/** 收集一页里出现的真实项目名与示例残留，便于逐页写清读到的是哪一个项目。 */
function pageFacts(text, projects) {
  return {
    projectsInText: projects.filter(/** 项目名出现在页面文本里。 */ (item) => text.includes(item.name)).map((/** 只留名称。 */ (item) => item.name)),
    demoHits: DEMO_WORDS.filter(/** 示例关键词命中。 */ (word) => text.includes(word))
  };
}

/** 逐页生成核对记录：状态、命中项目、空态文字、文本摘录与示例残留。 */
function summarize(pages, projects) {
  const out = {};
  for (const [page, html] of Object.entries(pages)) {
    const text = visibleText(html);
    out[page] = { state: classify(text), ...pageFacts(text, projects),
      emptyMarker: EMPTY_MARKERS[page], chars: text.length, sample: text.slice(0, 700) };
  }
  return out;
}

/** 主流程：打开副本库、引导真实渲染层、逐页取文本并输出结论。 */
async function main() {
  const dataDirectory = dataArgument();
  const projectId = projectArgument();
  const started = new Date().toISOString();
  const service = openService(dataDirectory, resolve(dataDirectory, ".."));
  try {
    if (projectId !== null) {
      const switched = call(service.deps, "project.setCurrent", { projectId }, service.context);
      if (!switched.ok) throw new Error(`project.setCurrent:${switched.error}`);
    }
    const selection = readSelection(service.deps);
    const harness = createHarness(service.bridge);
    const scenario = await boot(harness.context);
    const pages = await captureAll(harness, { nodeId: selection.nodeId, questionId: selection.questionId });
    evaluate(harness.context, "AppState.rawRecordsScope = 'all';");
    pages["raw-records-all"] = await capturePage(harness, "raw-records");
    evaluate(harness.context, "AppState.gitTimeScope = 'month';");
    pages["git-month"] = await capturePage(harness, "git");
    const report = summarize(pages, selection.projects);
    const demoTotal = Object.values(report).reduce(/** 汇总示例命中。 */ (sum, page) => sum + page.demoHits.length, 0);
    process.stdout.write(`${JSON.stringify({
      startedAt: started, finishedAt: new Date().toISOString(), dataDirectory, projectId,
      schemaVersion: service.deps.database.pragma("user_version", true),
      scenario, scripts: harness.scripts, loadErrors: harness.errors,
      projects: selection.projects.map(/** 只留核对需要的字段。 */ (item) => ({ id: item.id, name: item.name, isCurrent: item.isCurrent })),
      currentId: selection.currentId, nodeCount: selection.nodeCount, nodeId: selection.nodeId ?? null,
      questionId: selection.questionId ?? null, pages: report, demoTotal,
      ok: harness.errors.length === 0 && demoTotal === 0 && scenario !== "offline"
    }, null, 2)}\n`);
  } finally {
    closeService(service);
  }
}

await main();
