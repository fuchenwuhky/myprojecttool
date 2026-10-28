/**
 * C02 生产渲染层的 Node 沙箱：按 index.html 顺序加载真实页面脚本，
 * 用伪 DOM 驱动真实渲染函数；只读核对、性能测量与演练共用，证据一律取文本。
 */

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import vm from "node:vm";

/** 生产渲染层根目录；脚本路径相对仓库根，与 npm 脚本同工作目录。 */
const ROOT = resolve("apps/desktop/renderer/c02");

/** 十个页面键，与侧栏导航一致；节点详情与问答另带选中项。 */
export const PAGES = ["project-select", "workbench", "nodetree", "node-detail", "plans", "artifacts",
  "raw-records", "questions", "team", "settings", "git"];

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
function emptyStyle() { return { getPropertyValue: /** 返回空串。 */ function emptyValue() { return ""; } }; }

/** 取正则匹配中的脚本路径。 */
function sourceOf(match) { return match[1]; }

/** 伪元素：只提供脚本读写到的属性与方法，不连接真实 DOM。 */
function fakeElement(tag) {
  return {
    tagName: String(tag).toUpperCase(), id: "", className: "", innerHTML: "", textContent: "",
    style: {}, dataset: {}, children: [], value: "", scrollTop: 0,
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
  const body = fakeElement("body");
  return {
    createElement: fakeElement, createTextNode: textNode,
    getElementById: /** 按编号取已登记元素。 */ function byId(id) { return elements[id] || null; },
    querySelector: nullMethod, querySelectorAll: emptyMethod,
    addEventListener: noop, removeEventListener: noop, body,
    documentElement: fakeElement("html"), activeElement: null, execCommand: falseMethod
  };
}

/** 沙箱全局：window 就是全局对象；定时器立即结算，避免等待真实时间。 */
function sandboxGlobals(documentStub) {
  const globalStub = {};
  globalStub.window = globalStub;
  globalStub.document = documentStub;
  globalStub.location = { hash: "", href: "" };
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
  globalStub.navigator = { userAgent: "node" };
  globalStub.console = console;
  return globalStub;
}

/** 执行一段脚本并收集加载错误；错误只保留消息，不中断其他脚本。 */
function runScript(context, file, errors, label) {
  try {
    vm.runInContext(readFileSync(file, "utf8"), context, { filename: label || file });
  } catch (error) {
    errors.push(`${label || file}: ${error && error.message ? error.message : error}`);
  }
}

/** 按 index.html 顺序加载全部脚本；动态脚本由伪 appendChild 同步执行。 */
function loadRenderer(context, documentStub, errors) {
  documentStub.body.appendChild = /** 同步执行动态脚本。 */ function appendScript(script) {
    if (script.src) runScript(context, join(ROOT, script.src), errors, script.src);
    if (typeof script.onload === "function") script.onload();
    return script;
  };
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const sources = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(sourceOf);
  for (const src of sources) runScript(context, join(ROOT, src), errors, src);
  return sources.length;
}

/** 让排队中的异步读取与重绘结算；伪定时器在微任务里排队，这里让出宏任务。 */
export function settle() {
  return new Promise(/** 让出两轮宏任务。 */ function yieldTicks(resolveTick) { setTimeout(resolveTick, 0); });
}

/** 创建一次完整渲染环境：伪文档、沙箱、桥接与脚本加载；弹窗容器与确定按钮供点击入口取证。 */
export function createHarness(bridge) {
  const container = fakeElement("div");
  container.id = "viewport-container";
  const modal = fakeElement("div");
  modal.id = "modal-container";
  const confirmButton = fakeElement("button");
  confirmButton.id = "modal-confirm-btn";
  const documentStub = fakeDocument({ "viewport-container": container, "modal-container": modal,
    "modal-confirm-btn": confirmButton });
  const sandbox = sandboxGlobals(documentStub);
  sandbox.window.myprojecttool = bridge;
  const context = vm.createContext(sandbox);
  const errors = [];
  const scripts = loadRenderer(context, documentStub, errors);
  return { container, context, errors, scripts, modal };
}

/** 启动引导并返回最终场景（empty / offline / normal）；引导失败按异常抛出。 */
export async function boot(context) {
  await vm.runInContext("c02BootLive()", context);
  await settle();
  return vm.runInContext("AppState.scenario", context);
}

/** 设置页面与选中项并重绘；返回容器里的页面文本。 */
export async function capturePage(harness, page, options = {}) {
  const nodePart = options.nodeId ? `AppState.currentNodeId = ${JSON.stringify(options.nodeId)};` : "";
  const questionPart = options.selectedQuestionId ? `AppState.selectedQuestionId = ${JSON.stringify(options.selectedQuestionId)};` : "";
  vm.runInContext(`AppState.currentPage = ${JSON.stringify(page)};${nodePart}${questionPart}renderCurrentView();`, harness.context);
  await settle();
  return harness.container.innerHTML;
}

/** 把页面 HTML 折成可读文本：去标签、解开常见实体、压缩空白，供逐页摘录。 */
export function visibleText(html) {
  return String(html)
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** 在沙箱里求值一段表达式；用于读取页面状态或调用页面函数。 */
export function evaluate(context, expression) {
  return vm.runInContext(expression, context);
}

/** 渲染全部十个页面并按页返回 HTML；节点详情与问答带第一个真实选中项。 */
export async function captureAll(harness, selection = {}) {
  const pages = {};
  for (const page of PAGES) {
    const options = page === "node-detail" ? { nodeId: selection.nodeId }
      : page === "questions" ? { selectedQuestionId: selection.questionId } : {};
    pages[page] = await capturePage(harness, page, options);
  }
  return pages;
}
