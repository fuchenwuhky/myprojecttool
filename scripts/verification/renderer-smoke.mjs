/**
 * C02 生产渲染层文本冒烟：在 Node 沙箱按 index.html 顺序加载页面脚本，
 * 用伪桥接返回真实形状的 OperationResult，核对十个页面的空态、真实数据、未连接与读取失败，
 * 并确认渲染结果里没有示例残留。证据只有文本，不留截图。
 */

import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import vm from 'node:vm';
import { captureScanEntry, captureScanFailure, scanEntryFailures, scanEntryReport } from './smoke/scan-entry.mjs';
import { captureScoped, scopedFailures, scopedReport } from './smoke/scoped-slicing.mjs';
import { captureGitStates } from './smoke/git-states.mjs';
import { answerEntryEvidence } from './smoke/answer-entry.mjs';

const ROOT = resolve('apps/desktop/renderer/c02');

/** 页面键与各自空态标记；空态来自真实空数据，不来自示例数据。 */
const EMPTY_MARKERS = {
  'project-select': '暂无登记项目',
  workbench: '这个项目还没有任务。',
  nodetree: '工序折线图暂无数据',
  'node-detail': '暂无工序节点详情',
  plans: '档案馆暂无文档',
  artifacts: '成品与证据暂无数据',
  'raw-records': '暂无原始事实记录',
  questions: '当前没有待处理的问题',
  team: '暂无在岗成员与任职',
  settings: '还没有项目',
  git: '尚未读取本地仓库'
};

/** Git 四态中另有真实文案的两种：仓库在但无提交、目录不是仓库；各自单独核对，不合并成一条。 */
const GIT_STATE_MARKERS = { gitEmptyRepo: '暂无 Git 提交记录', gitNotRepo: '当前项目目录不是 Git 仓库' };

/** 真实数据场景下每页必须出现的服务字段值。 */
const DATA_MARKERS = {
  'project-select': '真实登记项目',
  workbench: '整理真实需求',
  nodetree: '整理真实需求',
  'node-detail': '整理真实需求',
  plans: '真实计划书',
  artifacts: 'EVD-真实-001.log',
  'raw-records': '真实采集到写入计划书',
  questions: '真实业务问题：是否批准接线？',
  team: '真实成员甲',
  settings: '角色登记',
  git: '真实提交整理接口'
};

/** 必须挂到 window 的页面渲染函数。 */
const VIEW_EXPORTS = ['renderProjectSelectView', 'renderWorkbenchView', 'renderNodeTreeView', 'renderNodeDetailView',
  'renderPlansView', 'renderArtifactsView', 'renderRawRecordsView', 'renderQuestionsView', 'renderTeamView',
  'renderSettingsView', 'renderGitView', 'renderProcessGraph'];

/** 示例数据残留关键词；任何页面的渲染结果都不应出现。 */
const DEMO_WORDS = ['镜头巡检', '电商演示', '恢复示例', 'proj-vision', 'proj-beta', 'proj-broken'];

const PAGES = Object.keys(EMPTY_MARKERS);

/** 空方法：用于不改变状态的伪 DOM 接口。 */
function noop() {}

/** 固定返回 null：用于查不到元素的伪接口。 */
function nullMethod() { return null; }

/** 固定返回空数组：用于查不到节点的伪接口。 */
function emptyMethod() { return []; }

/** 固定返回 false：用于伪元素不包含任何节点。 */
function falseMethod() { return false; }

/** 追加子元素：记录到 children 并返回该子元素。 */
function appendChildMethod(child) { this.children.push(child); return child; }

/** 全零矩形：伪元素没有真实布局。 */
function rectMethod() { return { top: 0, left: 0, width: 0, height: 0 }; }

/** 文本节点：只保存文本内容。 */
function textNode(text) { return { textContent: text }; }

/** 媒体查询恒不匹配：脚本走桌面分支。 */
function noMatch() { return { matches: false, addEventListener: noop }; }

/** 计算样式恒为空：脚本不依赖真实样式。 */
function emptyStyle() { return { getPropertyValue: /** 返回空串。 */ function emptyValue() { return ''; } }; }

/** 取正则匹配中的脚本路径。 */
function sourceOf(match) { return match[1]; }

/** 伪元素：只提供脚本读写到的属性与方法，不连接真实 DOM。 */
function fakeElement(tag) {
  return {
    tagName: String(tag).toUpperCase(), id: '', className: '', innerHTML: '', textContent: '',
    style: {}, dataset: {}, children: [], value: '', scrollTop: 0,
    classList: { add: noop, remove: noop, toggle: noop, contains: falseMethod },
    setAttribute: noop, getAttribute: nullMethod, removeAttribute: noop,
    appendChild: appendChildMethod, removeChild: noop, remove: noop, insertBefore: noop,
    focus: noop, blur: noop, addEventListener: noop, removeEventListener: noop, click: noop,
    querySelector: nullMethod, querySelectorAll: emptyMethod, closest: nullMethod, contains: falseMethod,
    getBoundingClientRect: rectMethod
  };
}

/** 伪文档：只登记视口与弹窗容器，其余查询一律返回空。 */
function fakeDocument(elements) {
  const body = fakeElement('body');
  return {
    createElement: fakeElement, createTextNode: textNode,
    getElementById: /** 按编号取已登记元素。 */ function byId(id) { return elements[id] || null; },
    querySelector: nullMethod, querySelectorAll: emptyMethod,
    addEventListener: noop, removeEventListener: noop, body,
    documentElement: fakeElement('html'), activeElement: null, execCommand: falseMethod
  };
}

/** 沙箱全局：window 就是全局对象（与浏览器一致），定时器立即结算，避免等待真实时间。 */
function sandboxGlobals(documentStub) {
  const globalStub = {};
  globalStub.window = globalStub;
  globalStub.document = documentStub;
  globalStub.location = { hash: '', href: '' };
  globalStub.history = { pushState: noop, replaceState: noop };
  globalStub.addEventListener = noop;
  globalStub.removeEventListener = noop;
  globalStub.setTimeout = /** 立即排队结算。 */ function later(fn) { Promise.resolve().then(fn); return 0; };
  globalStub.clearTimeout = noop;
  globalStub.setInterval = noop;
  globalStub.clearInterval = noop;
  globalStub.requestAnimationFrame = noop;
  globalStub.matchMedia = noMatch;
  globalStub.getComputedStyle = emptyStyle;
  globalStub.alert = noop;
  globalStub.confirm = falseMethod;
  globalStub.localStorage = { getItem: nullMethod, setItem: noop, removeItem: noop };
  globalStub.navigator = { userAgent: 'node' };
  globalStub.console = console;
  return globalStub;
}

/** 执行一段脚本并收集加载错误；错误只保留消息，不中断其他脚本。 */
function runScript(context, file, errors, label) {
  try {
    vm.runInContext(readFileSync(file, 'utf8'), context, { filename: label || file });
  } catch (error) {
    errors.push(`${label || file}: ${error && error.message ? error.message : error}`);
  }
}

/** 按 index.html 顺序加载全部脚本；动态脚本由伪 appendChild 同步执行。 */
function loadRenderer(context, documentStub, errors) {
  documentStub.body.appendChild = /** 同步执行动态脚本并回报加载。 */ function appendScript(script) {
    if (script.src) runScript(context, join(ROOT, script.src), errors, script.src);
    if (typeof script.onload === 'function') script.onload();
    return script;
  };
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const sources = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(sourceOf);
  for (const src of sources) runScript(context, join(ROOT, src), errors, src);
  return sources.length;
}

/** 当天日期（本地时区），保证记录、提交与文档落在页面默认时间范围内。 */
function localToday(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** 统一成功结果形状。 */
function ok(data) { return { ok: true, data }; }

/** 统一分页结果形状。 */
function page(items) { return { ok: true, data: { items, nextCursor: null } }; }

/** 扫描账本夹具：一个项目结构批次与两条逐项结果，字段与 scan.list 读模型一致。 */
function scanLedgerFixture(today) {
  const batch = { id: 'batch-real-1', projectId: 'proj-real-1', sourceId: null, agent: 'project',
    rootDir: 'D:/work/real-project', status: 'partial', reason: null, startedAt: `${today}T07:50:00Z`,
    finishedAt: `${today}T07:51:00Z`, discovered: 2, supported: 2, succeeded: 1, duplicates: 0, updated: 0,
    rejected: 0, failed: 0, missing: 1, lastSuccessAt: `${today}T07:51:00Z` };
  const entries = [
    { id: 'entry-1', batchId: batch.id, itemRef: 'docs', label: 'docs 目录', category: 'succeeded', reason: null,
      format: null, occurredAt: null, recordedAt: `${today}T07:51:00Z`, observationId: null },
    { id: 'entry-2', batchId: batch.id, itemRef: '.c01/roles.json', label: '角色登记', category: 'missing',
      reason: '缺少文件', format: null, occurredAt: null, recordedAt: `${today}T07:51:00Z`, observationId: null }
  ];
  return { batch, entries };
}

/** 本轮新桥面的只读夹具：文档索引、扫描账本、来源、任职四类、能力清单与模板预演，形状与服务读模型一致。 */
function bridgeReadExtensions(today) {
  const { batch, entries } = scanLedgerFixture(today);
  return {
    indexDocs: /** 全量文档索引：条目与分类合计，形状同 docs.index。 */ async () => ok({ items: [{
      path: 'docs/PLN-20261020-001-真实计划-v1.0.md', title: '真实计划书', bytes: 2048,
      updatedAt: `${today}T08:00:00Z`, sha256: 'a'.repeat(64), category: 'PLN', version: null }],
      totals: { PLN: 1 } }),
    scanList: /** 扫描账本：不带批次号给批次清单，带批次号给该批次逐项结果。 */ async (params = {}) => (params.batchId
      ? ok({ batchId: params.batchId, batch, batches: [], items: entries, nextCursor: null })
      : ok({ batchId: null, batch: null, batches: [batch], items: [], nextCursor: null })),
    readSources: /** 来源与许可：一条已登记来源，四项能力均未验证。 */ async () => ok({ sources: [{
      id: 'source-dsh', projectId: 'proj-real-1', toolName: 'dsh', toolVersion: '未提供', format: 'unknown',
      license: '未取得许可文本', licenseStatus: 'unknown', entryKind: '宿主插件', connectionState: 'unverified',
      capabilities: { eventIdentity: 'unverified', stageRecognition: 'unverified', backfill: 'unverified',
        fieldSummary: 'unverified' }, allowedRoot: null, lastVerifiedAt: null, enabled: true,
      createdAt: `${today}T07:00:00Z`, revision: 1, discoveryExpiresAt: null, lastSuccessAt: null }],
      discovery: { windowExpiresAt: null, candidates: [] } }),
    assignmentActivity: /** 任职四类条数：开工一条，交付、核对与观察为零。 */ async () => ok({ items: [{
      assignmentId: 'assign-real-1', startReports: 1, deliveries: 0, identityChecks: 0, observations: 0,
      lastActivityAt: `${today}T08:00:00Z` }] }),
    getCapabilities: /** 当前入口能力清单：只用于入口可见性，不构成授权。 */ async () => ok({
      entry: 'diagnostic-window', capabilities: ['read', 'edit', 'init', 'source', 'attribute'] }),
    previewTemplate: /** 模板只读预演：一份待创建文件、无告警与预演哈希。 */ async () => ok({ templateId: 'standard',
      version: '1.0.0', preparedAt: `${today}T08:00:00Z`, files: [{ path: '.c01/project.json', bytes: 10,
        sha256: 'd'.repeat(64), action: 'create', reason: null }], warnings: [], previewHash: 'e'.repeat(64) })
  };
}

/** 真实形状的伪本地服务；测试数据全部来自这份返回值，不依赖示例项目。 */
function buildBridge(overrides = {}) {
  const today = localToday();
  const base = {
    listProjects: /** 项目登记列表。 */ async () => ok({ items: [{ id: 'proj-real-1', name: '真实登记项目', rootPath: 'D:/work/real-project', createdAt: `${today}T08:00:00Z`, isCurrent: true }] }),
    setCurrentProject: /** 切换当前项目。 */ async () => ok({ projectId: 'proj-real-1' }),
    nodeTree: /** 工序节点。 */ async () => ok({ nodes: [
      { id: 'node-1', name: '整理真实需求', ownerRoleId: 'role-pm', status: 'in_progress', updatedAt: `${today}T08:10:00Z` },
      { id: 'node-2', name: '实现真实接口', ownerRoleId: 'role-be', status: 'pending', updatedAt: `${today}T08:20:00Z` }
    ] }),
    listRoles: /** 角色列表。 */ async () => page([{ id: 'role-pm', name: '产品' }, { id: 'role-be', name: '后端' }]),
    listAssignments: /** 任职列表。 */ async () => page([{ id: 'assign-real-1', roleId: 'role-pm', taskId: 'node-1', scope: '需求整理',
      startsAt: `${today}T08:00:00Z`, endedAt: null, endsAt: null, actor: { displayName: '真实成员甲', model: '模型未取得可核验标识' } }]),
    listObservations: /** 采集记录。 */ async () => page([{ id: 'obs-real-1', kind: 'file.write', summary: '真实采集到写入计划书',
      sourceId: 'dsh', sessionRef: 'sess-real', occurredAt: `${today}T09:00:00Z`, receivedAt: `${today}T09:00:01Z`,
      pendingReview: true, attributedTaskId: 'node-1' }]),
    workbenchSummary: /** 看板聚合。 */ async () => ok({ pending: 1 }),
    listPlanDocs: /** 文档索引。 */ async () => page([{ path: 'docs/PLN-20261020-001-真实计划-v1.0.md', title: '真实计划书',
      bytes: 2048, updatedAt: `${today}T08:00:00Z`, version: { revision: 1, status: 'draft' } }]),
    readDoc: /** 文档正文。 */ async () => ok({ content: '# 真实计划书正文', sha256: 'b'.repeat(64), status: 'draft', editable: true, bytes: 2048 }),
    listEvidence: /** 证据文件。 */ async () => page([{ path: 'evidence/EVD-真实-001.log', bytes: 512, sha256: 'c'.repeat(64), updatedAt: `${today}T09:00:00Z` }]),
    listDeliveryFiles: /** 交付物。 */ async () => page([{ path: 'deliveries/COD-真实-001.md', bytes: 1024, updatedAt: `${today}T09:10:00Z` }]),
    readGit: /** Git 提交：分支清单、当前分支与下一页游标同真实读取形状。 */ async () => ok({ isRepo: true, current: 'main',
      branches: ['main'], nextCursor: null,
      commits: [{ hash: '1234567890abcdef', author: '真实作者', committedAt: `${today}T10:00:00Z`, subject: '真实提交整理接口' }] }),
    listQuestions: /** 问答列表：一条待处理、一条已答复。 */ async () => page([
      { id: 'q-real-1', status: 'open', question: '真实业务问题：是否批准接线？', action: '批准接线', impact: '阻塞真实数据显示',
        suggestion: '批准', sourceId: 'dsh', nodeId: 'node-1', taskId: 'task-1', createdAt: `${today}T08:30:00Z`, objectVersion: 'v1', revision: 1 },
      { id: 'q-real-2', status: 'answered', question: '真实已答复问题', action: '确认验收', impact: '无',
        suggestion: '确认', sourceId: 'dsh', nodeId: 'node-2', taskId: 'task-2', createdAt: `${today}T08:40:00Z`, objectVersion: 'v2', revision: 1 }
    ]),
    readQuestion: /** 问答详情与答复。 */ async () => ok({ question: { status: 'answered' },
      decision: { content: '真实答复正文', action: 'approve', effective: true }, receipts: [{ id: 'receipt-1' }] })
  };
  return Object.assign(base, bridgeReadExtensions(today), bridgeMiscFixtures(today), overrides);
}

/** 写入包装、项目快照与服务状态三项夹具；页面只用它们做入口与状态提示，不用于判定内容。 */
function bridgeMiscFixtures(today) {
  return {
    scanProject: /** 目录扫描写入包装：逐项结果与账本条目同形，页面不再直接读它。 */ async () => ok({
      issues: ['.c01/roles.json: 缺少角色登记'], checks: [
        { category: 'succeeded', itemRef: 'docs', label: 'docs 目录' },
        { category: 'missing', itemRef: '.c01/roles.json', label: '角色登记', reason: '缺少文件' }] }),
    readProject: /** 项目快照。 */ async () => ok({ cycles: [{ label: '2026 第 43 周' }] }),
    openAnswerSurface: /** 主进程答复窗口入口：冒烟环境没有窗口，按未打开如实回报。 */ async () => ({ opened: false,
      reason: '冒烟环境没有主进程窗口' }),
    onAnswerSaved: /** 主进程答复保存事件：冒烟环境没有事件，返回空的取消订阅函数。 */ () => /** 取消一次并不存在的订阅。 */ () => {},
    getStatus: /** 服务状态。 */ async () => ok({ receivedAt: `${today}T11:00:00Z`, servicePid: 4321 })
  };
}

/** 让排队中的异步读取与重绘在伪定时器下结算。 */
function settle() {
  return new Promise(/** 让出两轮宏任务。 */ (resolveTick) => { setTimeout(resolveTick, 0); });
}

/** 创建一次完整渲染环境：伪文档、沙箱、桥接与脚本加载；可补登记页面要按编号取的元素。 */
function createHarness(bridge, extraElements = {}) {
  const container = fakeElement('div');
  container.id = 'viewport-container';
  const modal = fakeElement('div');
  modal.id = 'modal-container';
  const confirmButton = fakeElement('button');
  confirmButton.id = 'modal-confirm-btn';
  const elements = Object.assign({ 'viewport-container': container, 'modal-container': modal,
    'modal-confirm-btn': confirmButton }, extraElements);
  const documentStub = fakeDocument(elements);
  const sandbox = sandboxGlobals(documentStub);
  sandbox.window.myprojecttool = bridge;
  const context = vm.createContext(sandbox);
  const errors = [];
  const scripts = loadRenderer(context, documentStub, errors);
  return { container, context, errors, scripts, modal, elements };
}

/** 在沙箱里执行一段脚本并返回其返回值；用于直接调用真实页面入口函数。 */
function runInSandbox(context, expression) {
  return vm.runInContext(expression, context);
}

/** 启动引导并返回最终场景（empty / offline / normal）。 */
async function boot(context) {
  await vm.runInContext('c02BootLive()', context);
  await settle();
  return vm.runInContext('AppState.scenario', context);
}

/** 渲染单个页面并返回容器文本；可带节点或问答选中项。 */
async function capturePage(harness, page, options = {}) {
  const nodePart = options.nodeId ? `AppState.currentNodeId = ${JSON.stringify(options.nodeId)};` : '';
  const questionPart = options.selectedQuestionId ? `AppState.selectedQuestionId = ${JSON.stringify(options.selectedQuestionId)};` : '';
  vm.runInContext(`AppState.currentPage = ${JSON.stringify(page)};${nodePart}${questionPart}renderCurrentView();`, harness.context);
  await settle();
  return harness.container.innerHTML;
}

/** 逐页渲染并收集文本；节点详情带上真实节点编号。 */
async function captureAll(harness) {
  const pages = {};
  for (const page of PAGES) {
    pages[page] = await capturePage(harness, page, page === 'node-detail' ? { nodeId: 'node-1' } : {});
  }
  return pages;
}

/** 检查页面渲染函数是否都已挂到 window。 */
function exportCheck(context) {
  const map = {};
  for (const name of VIEW_EXPORTS) {
    map[name] = vm.runInContext(`typeof window.${name} === 'function'`, context);
  }
  return map;
}

/** 单个场景逐页扫描示例关键词，返回命中清单。 */
function sceneDemoHits(sceneName, scene) {
  const hits = [];
  for (const [pageName, html] of Object.entries(scene.pages || {})) {
    for (const word of DEMO_WORDS) {
      if (typeof html === 'string' && html.includes(word)) hits.push(`${sceneName}:${pageName}:${word}`);
    }
  }
  return hits;
}

/** 收集渲染文本里的示例残留关键词。 */
function demoHits(scenarios) {
  const hits = [];
  for (const [sceneName, scene] of Object.entries(scenarios)) {
    hits.push(...sceneDemoHits(sceneName, scene));
  }
  return hits;
}

/** 逐页核对空态、真实数据与未连接提示。 */
function pageFailures(scenarios) {
  const failures = [];
  for (const page of PAGES) {
    if (!scenarios.empty.pages[page].includes(EMPTY_MARKERS[page])) failures.push(`empty:${page}`);
    if (!scenarios.normal.pages[page].includes(DATA_MARKERS[page])) failures.push(`normal:${page}`);
    if (!scenarios.offline.pages[page].includes('本地服务未连接')) failures.push(`offline:${page}`);
  }
  return failures;
}

/** 核对正文、答复与问答读取失败三项附加断言。 */
function assertionFailures(scenarios) {
  const failures = [];
  if (!scenarios.normal.pages.plans.includes('真实计划书正文')) failures.push('normal:plansBody');
  if (!scenarios.normal.pages.questionsAnswered.includes('真实答复正文')) failures.push('normal:questionsAnswer');
  if (!scenarios.questionsFailed.pages.questions.includes('没能读到问答列表')) failures.push('questionsFailed:marker');
  if (scenarios.questionsFailed.pages.questions.includes('当前没有待处理的问题')) failures.push('questionsFailed:isEmpty');
  if (!scenarios.normal.pages.settings.includes('重新扫描并读取')) failures.push('normal:settingsScanButton');
  if (scenarios.normal.pages.settings.includes('不触发真实扫描')) failures.push('normal:settingsRetiredClaim');
  return failures;
}

/** 读取中提示的页面原文；分片读取用例用它判断页面是读取中还是空态。 */
const LOADING_MARKER = '正在读取本地项目数据';

/** 分片读取用例要核对的三种页面文字：空态标记、真实数据标记与读取中提示。 */
const SCOPED_MARKERS = { empty: EMPTY_MARKERS, data: DATA_MARKERS, loading: LOADING_MARKER };

/** 跑分片读取用例：文档索引挂住时看工作台与档案馆各自画什么。 */
function scopedSlicing() {
  return captureScoped({ createHarness, buildBridge, boot, capturePage });
}

/** 核对空、正常与未连接三种场景的启动判定。 */
function scenarioFailures(scenarios) {
  const failures = [];
  for (const name of ['empty', 'normal', 'offline']) {
    if (scenarios[name].scenario !== name) failures.push(`scenario:${name}`);
  }
  return failures;
}

/** 记录每种 Git 状态核对到的原文与命中结果；输出里可直接看到这两态确实跑过。 */
function gitStateReport(scenarios) {
  const report = {};
  for (const [name, marker] of Object.entries(GIT_STATE_MARKERS)) {
    report[name] = { marker, hit: scenarios[name].pages.git.includes(marker) };
  }
  return report;
}

/** 核对 Git 四态里「仓库存在但无提交」与「目录不是仓库」两种真实文案。 */
function gitStateFailures(report) {
  const failures = [];
  for (const [name, state] of Object.entries(report)) {
    if (!state.hit) failures.push(`${name}:marker`);
  }
  return failures;
}

/** 汇总逐项断言，返回未通过项名称。 */
function collectFailures(scenarios, scoped) {
  const report = gitStateReport(scenarios);
  return pageFailures(scenarios).concat(assertionFailures(scenarios), gitStateFailures(report),
    scenarioFailures(scenarios), scopedFailures(scoped, SCOPED_MARKERS));
}

/** 跑设置页扫描入口两条路径并汇总：成功后账本入账、缺表时照录失败原文。 */
async function scanEntryEvidence(tools) {
  const entry = await captureScanEntry(tools);
  const failure = await captureScanFailure(tools);
  const report = scanEntryReport(entry, failure);
  return { report, failures: scanEntryFailures(report), errors: entry.errors.concat(failure.errors) };
}

/** 造空、真实、未连接与问答读取失败四组场景；返回场景与各自运行环境。 */
async function captureScenarios(tools) {
  const empty = createHarness(buildBridge({ listProjects: /** 没有登记项目。 */ async () => tools.ok({ items: [] }) }));
  const scenarios = { empty: { scenario: await tools.boot(empty.context), pages: await captureAll(empty) } };

  const live = createHarness(buildBridge());
  const liveScenario = await tools.boot(live.context);
  const normalPages = await captureAll(live);
  normalPages.questionsAnswered = await tools.capturePage(live, 'questions', { selectedQuestionId: 'q-real-2' });
  scenarios.normal = { scenario: liveScenario, pages: normalPages };

  const offline = createHarness(buildBridge({ listProjects: /** 服务不可达。 */ async () => ({ ok: false, error: 'SERVICE_UNAVAILABLE', message: '服务未启动' }) }));
  scenarios.offline = { scenario: await tools.boot(offline.context), pages: await captureAll(offline) };

  const failed = createHarness(buildBridge({ listQuestions: /** 问答读取失败。 */ async () => ({ ok: false, error: 'INTERNAL', message: '问答表读取失败' }) }));
  scenarios.questionsFailed = { scenario: await tools.boot(failed.context), pages: { questions: await tools.capturePage(failed, 'questions') } };
  return { scenarios, empty, live, offline, failed };
}

/** 主流程：四组场景依次跑完并输出文本结论。 */
async function main() {
  const tools = { createHarness, buildBridge, boot, capturePage, settle, run: runInSandbox, ok,
    scanLedgerFixture, today: localToday() };
  const run = await captureScenarios(tools);
  const scenarios = run.scenarios;
  const gitStates = await captureGitStates(tools);
  Object.assign(scenarios, { gitEmptyRepo: gitStates.gitEmptyRepo, gitNotRepo: gitStates.gitNotRepo });

  const scoped = await scopedSlicing();
  const scan = await scanEntryEvidence(tools);
  const answerEntry = await answerEntryEvidence(tools);

  const exportsMap = exportCheck(run.live.context);
  const badExports = VIEW_EXPORTS.filter(/** 找未导出函数。 */ (name) => !exportsMap[name]);
  const hits = demoHits(scenarios);
  const failures = collectFailures(scenarios, scoped).concat(scan.failures, answerEntry.failures,
    hits.map(/** 标记示例残留。 */ (hit) => `demo:${hit}`));
  const loadErrors = run.empty.errors.concat(run.live.errors, run.offline.errors, run.failed.errors,
    gitStates.errors, scoped.errors, scan.errors, answerEntry.errors);
  writeResult({
    scripts: [run.empty.scripts, run.live.scripts, run.offline.scripts, run.failed.scripts],
    loadErrors,
    exports: exportsMap,
    badExports,
    scenarios: {
      empty: { scenario: scenarios.empty.scenario, markers: EMPTY_MARKERS },
      normal: { scenario: scenarios.normal.scenario, markers: DATA_MARKERS },
      offline: scenarios.offline.scenario,
      questionsFailed: scenarios.questionsFailed.scenario
    },
    stateMarkers: gitStateReport(scenarios),
    scoped: scopedReport(scoped, SCOPED_MARKERS),
    scanEntry: scan.report,
    answerEntry: answerEntry.report,
    demoHits: hits,
    failures
  });
}

/** 输出文本结论并设置退出码：三项都为空才算通过。 */
function writeResult(result) {
  const ok = result.loadErrors.length === 0 && result.badExports.length === 0 && result.failures.length === 0;
  process.stdout.write(`${JSON.stringify({ ...result, ok })}\n`);
  process.exitCode = ok ? 0 : 1;
}

await main();
