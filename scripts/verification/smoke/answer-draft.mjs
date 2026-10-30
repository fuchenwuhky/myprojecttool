/**
 * 答复窗口失败与冲突后的草稿保留冒烟：在伪 DOM 里按 index.html 顺序加载答复窗口脚本，
 * 用伪桥制造超限、服务失败与旧修订冲突，核对表单与已填内容是否还在、已存答复与本地草稿是否分开。
 * 只读文本，不连接真实服务，也不写任何库。
 */
import { readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import vm from "node:vm";

const ROOT = resolve("apps/desktop/renderer/answer");

/** 主进程下发的上限；用例与页面取同一组数字，避免各写一套。 */
const LIMITS = { contentBytes: 16384, scope: 300, action: 100, basis: 2000 };

/** 301 个 BMP 中文字，用于复现「适用范围超限」被拒的反例。 */
const LONG_SCOPE = "范".repeat(301);

/** 伪元素：只提供页面脚本读写到的属性与方法，不做布局也不解析样式。 */
class FakeElement {
  /** 建一个指定标签的伪元素，文本与子节点先清空。 */
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.id = "";
    this.className = "";
    this.value = "";
    this.hidden = false;
    this.disabled = false;
    this.type = "";
    this.rows = 0;
    this.placeholder = "";
    this.dataset = {};
    this.children = [];
    this.listeners = {};
    this.focused = false;
    this.text = "";
  }

  /** 自身文本加全部子节点文本，供断言读取页面原文。 */
  get textContent() {
    return this.text + this.children.map(/** 逐个子节点取文本。 */ (child) => child.textContent).join("");
  }

  /** 写文本并清掉子节点，与浏览器 textContent 赋值一致。 */
  set textContent(value) {
    this.text = String(value);
    this.children = [];
  }

  /** 追加若干子节点。 */
  append(...nodes) { this.children.push(...nodes); }

  /** 用新节点整体替换子节点。 */
  replaceChildren(...nodes) { this.children = [...nodes]; }

  /** 追加一个子节点并返回它。 */
  appendChild(node) { this.children.push(node); return node; }

  /** 移除一个子节点。 */
  removeChild(node) { this.children = this.children.filter(/** 只留不是该节点的。 */ (child) => child !== node); }

  /** 页面移除自身节点时不做布局处理。 */
  remove() {}

  /** 登记一个事件处理函数。 */
  addEventListener(type, handler) { (this.listeners[type] ||= []).push(handler); }

  /** 注销事件处理函数时不做处理。 */
  removeEventListener() {}

  /** 触发点击。 */
  click() { dispatch(this, "click"); }

  /** 记录获得焦点，供用例核对错误是否定位到具体字段。 */
  focus() { this.focused = true; }

  /** 失焦不做处理。 */
  blur() {}

  /** 设置属性时不做处理，页面只用到 dataset。 */
  setAttribute() {}

  /** 读属性一律返回 null。 */
  getAttribute() { return null; }

  /** 删属性时不做处理。 */
  removeAttribute() {}

  /** 页面没有查询子元素的需求。 */
  querySelector() { return null; }

  /** 页面没有批量查询子元素的需求。 */
  querySelectorAll() { return []; }

  /** 页面没有向上查找的需求。 */
  closest() { return null; }

  /** 页面没有包含关系判断的需求。 */
  contains() { return false; }

  /** 伪元素没有真实布局。 */
  getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
}

/** 伪文档：按 index.html 里的编号登记元素，其余查询返回空。 */
class FakeDocument {
  /** 建伪文档，元素按编号放在一张表里。 */
  constructor(elements) {
    this.elements = elements;
    this.body = new FakeElement("body");
    this.activeElement = null;
  }

  /** 建元素。 */
  createElement(tag) { return new FakeElement(tag); }

  /** 按编号取元素；未登记返回 null。 */
  getElementById(id) { return this.elements[id] || null; }

  /** 页面没有按选择器查询的需求。 */
  querySelector() { return null; }

  /** 页面没有批量查询的需求。 */
  querySelectorAll() { return []; }

  /** 事件登记不做处理：页面只在 window 上绑定固定按钮。 */
  addEventListener() {}

  /** 事件注销不做处理。 */
  removeEventListener() {}
}

/** 向伪元素派发一个事件，同步调用已登记的处理函数。 */
function dispatch(element, type) {
  const event = { type, target: element, preventDefault: /** 伪事件不处理默认行为。 */ () => {} };
  for (const handler of element.listeners[type] || []) handler(event);
}

/** 记一条未通过项；condition 为假时把编号收进清单。 */
function check(list, condition, code) {
  if (!condition) list.push(code);
}

/** 取 index.html 里出现的全部元素编号，按页面实际骨架建伪元素。 */
function pageIds() {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  return [...html.matchAll(/id="([^"]+)"/g)].map(/** 取编号本身。 */ (match) => match[1]);
}

/** 按 index.html 顺序在沙箱里执行页面脚本，返回脚本条数与加载错误。 */
function loadPage(context, errors) {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const sources = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(/** 取脚本路径。 */ (match) => match[1]);
  for (const source of sources) {
    try {
      vm.runInContext(readFileSync(join(ROOT, source), "utf8"), context, { filename: source });
    } catch (error) {
      errors.push(`${source}: ${error && error.message ? error.message : error}`);
    }
  }
  return sources.length;
}

/** 让排队中的异步读取与重绘结算：一轮宏任务即可排空微任务队列。 */
function settle() {
  return new Promise(/** 等一轮宏任务。 */ (done) => { setTimeout(done, 0); });
}

/** 建出页面环境：伪文档、沙箱与伪桥；脚本自带的启动流程随即开始读取。 */
async function openSurface(bridge) {
  const elements = {};
  for (const id of pageIds()) {
    const element = new FakeElement("div");
    element.id = id;
    elements[id] = element;
  }
  const documentStub = new FakeDocument(elements);
  const sandbox = { document: documentStub, TextEncoder, console, setTimeout, clearTimeout,
    addEventListener: /** 页面只在 window 上绑定固定按钮，用例不重复登记。 */ () => {},
    removeEventListener: /** 用例不注销页面事件。 */ () => {} };
  sandbox.window = sandbox;
  sandbox.close = /** 关闭窗口在用例里只记录，不结束进程。 */ () => { sandbox.closed = true; };
  sandbox.myprojecttoolAnswer = bridge;
  const context = vm.createContext(sandbox);
  const errors = [];
  const scripts = loadPage(context, errors);
  await settle();
  await settle();
  return { document: documentStub, context, errors, scripts, sandbox };
}

/** 深度优先找第一个满足条件的节点。 */
function find(node, predicate) {
  if (!node) return null;
  if (predicate(node)) return node;
  for (const child of node.children || []) {
    const hit = find(child, predicate);
    if (hit) return hit;
  }
  return null;
}

/** 收集所有满足条件的节点。 */
function findAll(node, predicate, found = []) {
  if (!node) return found;
  if (predicate(node)) found.push(node);
  for (const child of node.children || []) findAll(child, predicate, found);
  return found;
}

/** 按 dataset 标记找表单控件；表单不存在时返回 null。 */
function fieldOf(documentStub, name) {
  return find(documentStub.getElementById("detail-body"), /** 找指定字段控件。 */ (node) => node.dataset.answerField === name);
}

/** 按文字找按钮；先看详情状态卡，再看详情正文，避免命中页头的「重新读取」。 */
function buttonOf(documentStub, text) {
  const state = documentStub.getElementById("detail-state");
  return find(state, /** 状态卡里的按钮。 */ (node) => node.tagName === "BUTTON" && node.textContent.includes(text))
    || find(documentStub.getElementById("detail-body"), /** 正文里的按钮。 */ (node) => node.tagName === "BUTTON" && node.textContent.includes(text));
}

/** 在控件里填入文字并触发输入与变更事件，模拟用户实际输入。 */
function type(control, value) {
  control.value = value;
  dispatch(control, "input");
  dispatch(control, "change");
}

/** 详情区原文；详情正文隐藏时返回空串，用来看页面是不是把表单藏掉了。 */
function bodyText(documentStub) {
  const body = documentStub.getElementById("detail-body");
  return body && body.hidden !== true ? body.textContent : "";
}

/** 统一成功结果形状。 */
function ok(data) { return { ok: true, data }; }

/** 一条待答复问题的服务形状；各用例按编号复用。 */
function questionFixture(id) {
  return { id, status: "open", question: "真实业务问题：是否按隔离样本答复？", action: "确认是否继续",
    impact: "阻塞下一步", suggestion: "确认", sourceId: "synthetic-source", nodeId: "node-1", taskId: "task-1",
    createdAt: "2026-10-30T02:00:00.000Z", objectVersion: "obj-1", revision: 1 };
}

/** 建伪答复桥：上下文、列表、详情由用例给，提交结果也由用例给并逐次记录。 */
function makeBridge(state) {
  const calls = { submit: [] };
  const bridge = {
    getContext: /** 返回主进程写入的项目与上限。 */ async () => ok({ projectId: "proj-iso-1",
      projectName: "隔离项目", questionId: state.question.id, limits: LIMITS }),
    listQuestions: /** 待答复列表只有本用例这一条。 */ async () => ok({
      items: [{ ...state.current(), question: state.question.question, action: state.question.action }],
      nextCursor: null }),
    readQuestion: /** 详情按用例当前状态返回。 */ async () => ok({
      question: state.current(), decision: state.decision || null, receipts: [] }),
    submitAnswer: /** 记录送参再交给用例决定结果。 */ async (params) => {
      calls.submit.push(params);
      return state.submit(params);
    }
  };
  return { bridge, calls };
}

/** 建一个可改状态的用例：current 给当前问题快照，decision 给已存答复。 */
function makeState(question, submit) {
  const state = { question, decision: null, revision: 1, status: "open", submit };
  state.current = /** 按当前状态给问题快照。 */ () => ({ ...question, revision: state.revision, status: state.status });
  return state;
}

/** 表单四段全部填好；用于只改一个字段的边界用例。 */
function fillAll(documentStub, values = {}) {
  const filled = { content: "答复草稿正文", scope: "本问题相关子项", action: "确认是否继续", basis: "依据原文",
    ...values };
  for (const [name, value] of Object.entries(filled)) {
    const control = fieldOf(documentStub, name);
    if (control) type(control, value);
  }
}

/** 点提交按钮并等结果重绘完成。 */
async function submit(documentStub) {
  const button = buttonOf(documentStub, "提交答复");
  if (button) dispatch(button, "click");
  await settle();
  await settle();
}

/** D1：适用范围 301 字提交，核对拒绝后表单、字段值与可改字段说明是否都还在。 */
async function runD1() {
  const state = makeState(questionFixture("q-d1"), /** 服务对超限一律拒绝。 */ async () => ({
    ok: false, error: "INVALID_INPUT", message: "请求参数不合法" }));
  const { bridge, calls } = makeBridge(state);
  const surface = await openSurface(bridge);
  fillAll(surface.document, { content: "我的答复正文", scope: LONG_SCOPE, basis: "我的依据" });
  await submit(surface.document);
  const page = bodyText(surface.document);
  const scope = fieldOf(surface.document, "scope");
  const report = { submitCalls: calls.submit.length, bodyVisible: page.length > 0,
    scopeLength: scope ? scope.value.length : null, contentKept: fieldOf(surface.document, "content")?.value ?? null,
    basisKept: fieldOf(surface.document, "basis")?.value ?? null, page };
  const failures = [];
  check(failures, report.submitCalls === 0, "d1:blockedBeforeSend");
  check(failures, report.bodyVisible, "d1:formVisible");
  check(failures, report.scopeLength === LONG_SCOPE.length, "d1:scopeKept");
  check(failures, report.contentKept === "我的答复正文", "d1:contentKept");
  check(failures, report.basisKept === "我的依据", "d1:basisKept");
  check(failures, page.includes("适用范围"), "d1:fieldNamed");
  check(failures, page.includes(String(LIMITS.scope)), "d1:limitShown");
  return { report, failures, errors: surface.errors };
}

/** D1b：服务侧普通失败（用例无法预判的那类），核对表单与草稿仍可修改、错误原文照录。 */
async function runServiceFailure() {
  const state = makeState(questionFixture("q-d1b"), /** 服务暂时不可用。 */ async () => ({
    ok: false, error: "SERVICE_UNAVAILABLE", message: "服务未启动" }));
  const { bridge, calls } = makeBridge(state);
  const surface = await openSurface(bridge);
  fillAll(surface.document, { content: "失败前的草稿", basis: "失败前的依据" });
  await submit(surface.document);
  const page = bodyText(surface.document);
  const report = { submitCalls: calls.submit.length, bodyVisible: page.length > 0,
    contentKept: fieldOf(surface.document, "content")?.value ?? null,
    basisKept: fieldOf(surface.document, "basis")?.value ?? null, page };
  const failures = [];
  if (report.submitCalls !== 1) failures.push("failure:sent");
  if (!report.bodyVisible) failures.push("failure:formVisible");
  if (report.contentKept !== "失败前的草稿") failures.push("failure:contentKept");
  if (report.basisKept !== "失败前的依据") failures.push("failure:basisKept");
  if (!page.includes("SERVICE_UNAVAILABLE")) failures.push("failure:codeShown");
  return { report, failures, errors: surface.errors };
}

/** D2：页面持旧修订且有草稿时被受控竞争提交抢先，核对拒绝后重读是否保留草稿并区分已存答复。 */
async function runD2() {
  const state = makeState(questionFixture("q-d2"), /** 第一次提交按冲突拒绝。 */ async () => ({
    ok: false, error: "CONFLICT_VERSION", message: "修订不是当前修订" }));
  const { bridge, calls } = makeBridge(state);
  const surface = await openSurface(bridge);
  fillAll(surface.document, { content: "我的本地草稿", scope: "影响范围甲", basis: "本地依据乙" });
  await submit(surface.document);
  const conflictPage = bodyText(surface.document);
  state.revision = 2;
  state.status = "answered";
  state.decision = { content: "竞争答复：已由另一入口先行答复", scope: "影响范围甲", action: "确认是否继续",
    basis: "竞争依据", decidedBy: "main-process", createdAt: "2026-10-30T02:05:00.000Z", effective: true };
  const retry = buttonOf(surface.document, "重新读取") || buttonOf(surface.document, "读取当前答复");
  if (retry) dispatch(retry, "click");
  await settle();
  await settle();
  const page = bodyText(surface.document);
  const report = { submitCalls: calls.submit.length, conflictPage, retryFound: retry !== null,
    bodyVisible: page.length > 0, page,
    draftContentKept: fieldOf(surface.document, "content")?.value ?? null,
    draftScopeKept: fieldOf(surface.document, "scope")?.value ?? null };
  const failures = [];
  check(failures, report.retryFound, "d2:retryFound");
  check(failures, report.submitCalls === 1, "d2:noAutoResubmit");
  check(failures, conflictPage.includes("冲突"), "d2:conflictShown");
  check(failures, report.bodyVisible, "d2:bodyVisible");
  check(failures, page.includes("我的本地草稿"), "d2:draftKept");
  check(failures, page.includes("本地草稿"), "d2:draftLabel");
  check(failures, page.includes("竞争答复"), "d2:persistedShown");
  check(failures, page.includes("第 1 版"), "d2:draftRevision");
  return { report, failures, errors: surface.errors };
}

/** D2b：服务失败后按「重新读取」，核对草稿回填时字节计数按正文重算，不残留初值 0。 */
async function runDraftRestoreCounter() {
  const state = makeState(questionFixture("q-d2b"), /** 提交按服务失败返回。 */ async () => ({
    ok: false, error: "SERVICE_UNAVAILABLE", message: "服务未启动" }));
  const { bridge } = makeBridge(state);
  const surface = await openSurface(bridge);
  fillAll(surface.document, { content: "恢复草稿正文", scope: "影响范围甲" });
  await submit(surface.document);
  const reload = surface.document.getElementById("refresh-button");
  if (reload && reload.listeners.click) dispatch(reload, "click");
  await settle();
  await settle();
  const page = bodyText(surface.document);
  const matched = page.match(/\d+ \/ 16384 字节/);
  const report = { reloadFound: reload !== null, contentKept: fieldOf(surface.document, "content")?.value ?? null,
    counter: matched ? matched[0] : null, page };
  const failures = [];
  check(failures, report.reloadFound, "d2b:reloadFound");
  check(failures, report.contentKept === "恢复草稿正文", "d2b:draftRestored");
  check(failures, report.counter === "18 / 16384 字节", "d2b:counterRecomputed");
  check(failures, report.counter !== "0 / 16384 字节", "d2b:counterNotZero");
  return { report, failures, errors: surface.errors };
}

/** D3 逐项边界：每个用例只改一个字段，核对超限是否在发送前被拦、合法边界是否照常提交。 */
const BOUNDARY_CASES = [
  { name: "scopeOver", field: "scope", value: "范".repeat(301), blocked: true, marker: "适用范围", limit: 300 },
  { name: "actionOver", field: "action", value: "确".repeat(101), blocked: true, marker: "待决定动作", limit: 100 },
  { name: "basisOver", field: "basis", value: "据".repeat(2001), blocked: true, marker: "依据", limit: 2000 },
  { name: "contentOver", field: "content", value: "a".repeat(16385), blocked: true, marker: "答复正文", limit: 16384 },
  { name: "basisEmpty", field: "basis", value: "", blocked: true, marker: "依据", limit: null },
  { name: "scopeExact", field: "scope", value: "范".repeat(300), blocked: false, marker: "", limit: null }
];

/** 跑一条边界用例：填好后提交，核对是否被拦与页面给出的字段说明。 */
async function runBoundary(item) {
  const state = makeState(questionFixture(`q-b-${item.name}`), /** 边界内一律保存成功。 */ async () => ok({
    question: { ...questionFixture(`q-b-${item.name}`), status: "answered", revision: 2 },
    decision: { content: "答复草稿正文", effective: true }, receipt: null }));
  const { bridge, calls } = makeBridge(state);
  const surface = await openSurface(bridge);
  fillAll(surface.document, { [item.field]: item.value });
  await submit(surface.document);
  const page = bodyText(surface.document);
  const report = { submitCalls: calls.submit.length, page };
  const failures = [];
  if (item.blocked) {
    if (report.submitCalls !== 0) failures.push(`boundary:${item.name}:blocked`);
    if (!page.includes(item.marker)) failures.push(`boundary:${item.name}:fieldNamed`);
    if (item.limit !== null && !page.includes(String(item.limit))) failures.push(`boundary:${item.name}:limitShown`);
    if (page.length === 0) failures.push(`boundary:${item.name}:bodyVisible`);
  } else if (report.submitCalls !== 1) {
    failures.push(`boundary:${item.name}:sent`);
  }
  return { report, failures, errors: surface.errors };
}

/** 依次跑 D1、服务失败、D2、D2b 与六条边界用例，汇总报告与未通过项。 */
export async function answerDraftEvidence() {
  const d1 = await runD1();
  const failure = await runServiceFailure();
  const d2 = await runD2();
  const d2b = await runDraftRestoreCounter();
  const boundaries = [];
  for (const item of BOUNDARY_CASES) boundaries.push(await runBoundary(item));
  const report = {
    d1: { submitCalls: d1.report.submitCalls, bodyVisible: d1.report.bodyVisible,
      scopeLength: d1.report.scopeLength, contentKept: d1.report.contentKept, basisKept: d1.report.basisKept,
      page: d1.report.page.slice(0, 400) },
    serviceFailure: { submitCalls: failure.report.submitCalls, bodyVisible: failure.report.bodyVisible,
      contentKept: failure.report.contentKept, basisKept: failure.report.basisKept,
      page: failure.report.page.slice(0, 400) },
    d2: { submitCalls: d2.report.submitCalls, retryFound: d2.report.retryFound, draftKept: d2.report.page.includes("我的本地草稿"),
      persistedShown: d2.report.page.includes("竞争答复"), bodyVisible: d2.report.bodyVisible,
      conflictPage: d2.report.conflictPage.slice(0, 300), page: d2.report.page.slice(0, 600) },
    d2b: { reloadFound: d2b.report.reloadFound, contentKept: d2b.report.contentKept,
      counter: d2b.report.counter, page: d2b.report.page.slice(0, 400) },
    boundaries: boundaries.map(/** 每条只留判定要用的数。 */ (entry, index) => ({
      name: BOUNDARY_CASES[index].name, submitCalls: entry.report.submitCalls,
      page: entry.report.page.slice(0, 200) }))
  };
  const failures = d1.failures.concat(failure.failures, d2.failures, d2b.failures,
    boundaries.flatMap(/** 合并边界用例的未通过项。 */ (entry) => entry.failures));
  const errors = [d1, failure, d2, d2b].concat(boundaries)
    .flatMap(/** 合并各用例的脚本加载错误。 */ (entry) => entry.errors);
  return { report, failures, errors };
}
