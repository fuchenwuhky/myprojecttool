/**
 * C02 渲染层文本冒烟：在 Node 沙箱里加载页面脚本，检查空数据与真实形状数据两种渲染，不留截图。
 */

import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import vm from 'node:vm';

const ROOT = resolve('apps/desktop/renderer/c02');
const EMPTY_PAGES = ['renderProjectSelectView', 'renderWorkbenchView', 'renderNodeTreeView', 'renderNodeDetailView',
  'renderPlansView', 'renderArtifactsView', 'renderRawRecordsView', 'renderTeamView', 'renderSettingsView', 'renderGitView'];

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
    style: {}, dataset: {}, children: [], value: '',
    classList: { add: noop, remove: noop, toggle: noop, contains: falseMethod },
    setAttribute: noop, getAttribute: nullMethod, removeAttribute: noop,
    appendChild: appendChildMethod, removeChild: noop, remove: noop, insertBefore: noop,
    focus: noop, blur: noop, addEventListener: noop, removeEventListener: noop, click: noop,
    querySelector: nullMethod, querySelectorAll: emptyMethod, closest: nullMethod, contains: falseMethod,
    getBoundingClientRect: rectMethod
  };
}

/** 伪文档：按 id/选择器一律返回空，页面走空态分支。 */
function fakeDocument() {
  const body = fakeElement('body');
  return {
    createElement: fakeElement, createTextNode: textNode,
    getElementById: nullMethod, querySelector: nullMethod, querySelectorAll: emptyMethod,
    addEventListener: noop, removeEventListener: noop, body,
    documentElement: fakeElement('html'), activeElement: null, execCommand: falseMethod
  };
}

/** 沙箱全局：包含脚本使用的最小浏览器接口，定时器不真正排队。 */
function sandboxGlobals(documentStub) {
  const windowStub = {
    document: documentStub, location: { hash: '', href: '' }, history: { pushState: noop, replaceState: noop },
    addEventListener: noop, removeEventListener: noop, setTimeout: noop, clearTimeout: noop,
    setInterval: noop, clearInterval: noop, requestAnimationFrame: noop,
    matchMedia: noMatch, getComputedStyle: emptyStyle, alert: noop, confirm: falseMethod,
    localStorage: { getItem: nullMethod, setItem: noop, removeItem: noop },
    navigator: { userAgent: 'node' }, console
  };
  windowStub.window = windowStub;
  return {
    window: windowStub, document: documentStub, console, location: windowStub.location, history: windowStub.history,
    setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop, requestAnimationFrame: noop,
    localStorage: windowStub.localStorage, navigator: windowStub.navigator, alert: noop,
    confirm: falseMethod, getComputedStyle: emptyStyle, matchMedia: noMatch
  };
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

/** 空数据渲染：十个页面都应返回空态文本且不抛错。 */
function renderEmpty(context) {
  const result = {};
  for (const name of EMPTY_PAGES) {
    try {
      const html = vm.runInContext(`${name}()`, context);
      result[name] = typeof html === 'string' && html.length > 0 ? 'ok' : 'EMPTY_OR_NON_STRING';
    } catch (error) {
      result[name] = `ERROR ${error && error.message ? error.message : error}`;
    }
  }
  return result;
}

/** 真实形状数据：用服务字段映射后写入项目存储，页面应读到这些值。 */
function storeSampleProject(context) {
  vm.runInContext(`
    var project = { id: 'p1', name: '样例项目', rootPath: 'D:/x', createdAt: '2026-10-24T08:00:00Z', isCurrent: true };
    var scan = { root: 'D:/x', issues: ['.c01/roles.json: 缺少 roles'], nodeCount: 2 };
    c02PutProject(c02ToProjectRow(project, { compliance: { p1: scan } }), true);
    c02StoreCurrentId();
    AppState.currentProjectId = 'p1';
    var row = C02_PROJECTS.p1;
    row.nodes = c02DraftNodes([
      { id: 'n1', name: '整理需求', ownerRoleId: 'r1', updatedAt: '2026-10-24T08:10:00Z' },
      { id: 'n2', name: '实现接口', ownerRoleId: 'r2', updatedAt: '2026-10-24T08:20:00Z' }
    ], { r1: '产品', r2: '后端' });
    row.currentStage = '阶段一';
    row.rawRecords = c02DraftRecords([
      { id: 'o1', kind: 'file.write', summary: '写入计划书', sourceId: 'dsh', sessionRef: 's1',
        occurredAt: '2026-10-24T09:00:00Z', receivedAt: '2026-10-24T09:00:01Z', pendingReview: true },
      { id: 'o2', kind: 'tool.call', summary: '运行测试', sourceId: 'dsh', sessionRef: 's2',
        occurredAt: '2026-10-24T09:10:00Z', receivedAt: '2026-10-24T09:10:01Z', pendingReview: false }
    ]);
    row.gitCommits = c02DraftCommits({ isRepo: true, current: 'main', branches: ['main'],
      commits: [{ hash: 'abcdef1234', author: '甲', committedAt: '2026-10-24T09:20:00Z', subject: '增加接口' }] });
  `, context);
}

/** 用样例项目渲染四个页面，核对展示的是服务字段而不是占位文字。 */
function renderWithData(context) {
  storeSampleProject(context);
  const records = vm.runInContext('renderRawRecordsView()', context);
  const workbench = vm.runInContext('renderWorkbenchView()', context);
  const git = vm.runInContext('renderGitView()', context);
  const settings = vm.runInContext('renderSettingsView()', context);
  return {
    recordSummary: records.includes('写入计划书'),
    recordPending: records.includes('待核对归属 (1)'),
    recordUnlinked: records.includes('尚未确认归属'),
    recordTotal: records.includes('全部记录 (2)'),
    workbenchNode: workbench.includes('实现接口'),
    workbenchRole: workbench.includes('后端'),
    gitCommit: git.includes('增加接口'),
    scanNotice: settings.includes('1 项待核对'),
    collectorUnknown: settings.includes('未提供采集状态')
  };
}

/** 收集状态不为 ok 的名称，供退出码判断。 */
function failuresOf(map, expected) {
  const names = [];
  for (const [name, value] of Object.entries(map)) if (value !== expected) names.push(name);
  return names;
}

const errors = [];
const documentStub = fakeDocument();
const context = vm.createContext(sandboxGlobals(documentStub));
const scripts = loadRenderer(context, documentStub, errors);
await new Promise(/** 让引导中排队的动态脚本先执行。 */ function settle(resolve) { setImmediate(resolve); });
const pages = renderEmpty(context);
const data = renderWithData(context);
const pageFailures = failuresOf(pages, 'ok');
const dataFailures = failuresOf(data, true);
const ok = errors.length === 0 && pageFailures.length === 0 && dataFailures.length === 0;
process.stdout.write(`${JSON.stringify({ scripts, errors, pages, data, pageFailures, dataFailures, ok })}\n`);
process.exitCode = ok ? 0 : 1;
