/**
 * 真实浏览器联调的最小 CDP 客户端：启动本机 Chrome／Edge 的无头实例（独立用户目录、回环调试端口），
 * 连到页面目标后提供求值、等待、截图与事件采集；不装任何第三方依赖，也不连外部网络。
 */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** 可用的浏览器路径；环境变量优先，便于复核时换用本机其他 Chromium 内核浏览器。 */
const CANDIDATES = [
  process.env.C02_BROWSER_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
];

/** 取第一个存在的浏览器；都没有时报稳定编号，不静默跳过联调。 */
export function findBrowser() {
  const found = CANDIDATES.filter(/** 只看非空路径。 */ (item) => typeof item === "string" && item.length > 0)
    .find(/** 第一个存在的可执行文件。 */ (item) => existsSync(item));
  if (!found) throw new Error("BROWSER_NOT_FOUND");
  return found;
}

/** 等调试端口：优先从启动日志读，其次读 DevToolsActivePort；文件正被写入时继续等。 */
async function waitDevToolsPort(userDataDir, readLog, timeoutMs) {
  const file = join(userDataDir, "DevToolsActivePort");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const announced = readLog().match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (announced) return { port: Number(announced[1]) };
    if (existsSync(file)) {
      try {
        const [port] = readFileSync(file, "utf8").split("\n");
        if (port) return { port: Number(port) };
      } catch {
        // 浏览器正在写这个文件，下一次循环再读。
      }
    }
    await new Promise(/** 短暂等待后重试。 */ (settle) => setTimeout(settle, 100));
  }
  throw new Error("BROWSER_DEBUG_PORT_TIMEOUT");
}

/** 取版本号；联调报告要写实际浏览器版本，不引用历史型号。 */
async function readVersion(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/version`);
  const info = await response.json();
  return { product: info.Browser, protocol: info["Protocol-Version"] };
}

/** 取页面目标的 WebSocket 地址；只连本机回环调试端口，页面目标稍晚出现时继续等。 */
async function readPageSocket(port, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await response.json();
    const page = targets.find(/** 只要普通页面目标。 */ (item) => item.type === "page");
    if (page) return page.webSocketDebuggerUrl;
    await new Promise(/** 短暂等待后重试。 */ (settle) => setTimeout(settle, 200));
  }
  throw new Error("BROWSER_PAGE_TARGET_MISSING");
}

/** 删除临时用户目录；浏览器尚未完全退出时重试，删不掉也不掩盖真正的失败原因。 */
function removeQuietly(dir) {
  try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch {
    // 临时目录留给系统清理；这里只保证不把原始错误替换成删除失败。
  }
}

/** 启动浏览器并等到调试端口可用；返回进程、版本与临时用户目录，供调用方收尾。 */
export async function launchBrowser(options = {}) {
  const executable = findBrowser();
  const userDataDir = mkdtempSync(join(tmpdir(), "c02-cdp-"));
  const args = ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${userDataDir}`,
    `--window-size=${options.width ?? 1280},${options.height ?? 900}`, "--no-first-run",
    "--no-default-browser-check", "--disable-extensions", "--disable-gpu", "--disable-sync",
    "--disable-background-networking", "--disable-component-update", "--no-proxy-server", "about:blank"];
  const proc = spawn(executable, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let log = "";
  proc.stdout.on("data", /** 累积输出便于失败定位。 */ (chunk) => { log += chunk; });
  proc.stderr.on("data", /** 累积输出便于失败定位。 */ (chunk) => { log += chunk; });
  try {
    const { port } = await waitDevToolsPort(userDataDir, /** 取当前启动日志。 */ () => log, 30_000);
    const version = await readVersion(port);
    const pageSocket = await readPageSocket(port);
    return { executable, proc, port, version, pageSocket, userDataDir,
      close: /** 关闭进程并删临时用户目录。 */ () => { proc.kill(); removeQuietly(userDataDir); } };
  } catch (error) {
    proc.kill();
    removeQuietly(userDataDir);
    throw new Error(`${String(error.message)}:${log.slice(0, 800)}`);
  }
}

/** 一次 CDP 会话；事件按方法名分发给订阅者，调用按编号配对。 */
export class Cdp {
  /** 连接页面目标；连不上直接失败，不重试掩盖现场。 */
  static open(url) {
    return new Promise(/** 打开后交给调用方持有。 */ (settle, fail) => {
      const socket = new WebSocket(url);
      socket.addEventListener("error", /** 连接失败。 */ () => fail(new Error("CDP_CONNECT_FAILED")));
      socket.addEventListener("open", /** 连接成功后包装成会话。 */ () => settle(new Cdp(socket)));
    });
  }

  /** 包住一条已连上的调试会话；响应按编号回填，事件交给订阅者。 */
  constructor(socket) {
    this.socket = socket;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    socket.addEventListener("message", /** 分发响应与事件。 */ (event) => this.#onMessage(event.data));
  }

  /** 拆一条 CDP 消息：带编号的交给等待方，其余按方法名分发。 */
  #onMessage(raw) {
    const message = JSON.parse(typeof raw === "string" ? raw : Buffer.from(raw).toString("utf8"));
    if (message.id) {
      const entry = this.pending.get(message.id);
      if (!entry) return;
      this.pending.delete(message.id);
      if (message.error) entry.fail(new Error(`${entry.method}:${message.error.message}`));
      else entry.settle(message.result);
      return;
    }
    for (const handler of this.handlers.get(message.method) ?? []) handler(message.params);
  }

  /** 发一条 CDP 命令并等结果；超时给出稳定编号。 */
  send(method, params = {}, timeoutMs = 60_000) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise(/** 超时或出错都从挂起表移除。 */ (settle, fail) => {
      const timer = setTimeout(/** 超时结算。 */ () => {
        this.pending.delete(id);
        fail(new Error(`CDP_TIMEOUT:${method}`));
      }, timeoutMs);
      this.pending.set(id, { settle: /** 成功时清定时器。 */ (value) => { clearTimeout(timer); settle(value); },
        fail: /** 失败时清定时器。 */ (error) => { clearTimeout(timer); fail(error); }, method });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  /** 订阅一类事件；同一事件可多方订阅。 */
  on(method, handler) {
    const list = this.handlers.get(method) ?? [];
    list.push(handler);
    this.handlers.set(method, list);
  }

  /** 关闭会话。 */
  close() {
    this.socket.close();
  }
}

/** 在页面里求值并取回 JSON 值；页面异常原样抛出，不吞成 undefined。 */
export async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true,
    userGesture: true });
  if (result.exceptionDetails) {
    const text = result.exceptionDetails.exception?.description ?? result.exceptionDetails.text;
    throw new Error(`PAGE_EXCEPTION:${String(text).split("\n")[0]}`);
  }
  return result.result.value;
}

/** 轮询一个页面表达式直到为真；超时抛稳定编号并带上最后的取值。 */
export async function waitFor(cdp, expression, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await evaluate(cdp, expression);
    if (last === true || (typeof last === "number" && last > 0)) return last;
    await new Promise(/** 短暂等待后重试。 */ (settle) => setTimeout(settle, 100));
  }
  throw new Error(`PAGE_WAIT_TIMEOUT:${expression}`);
}

/** 截图并写成 PNG；只写调用方给的路径，不覆盖其他文件。 */
export async function screenshot(cdp, file) {
  const shot = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
  writeFileSync(file, Buffer.from(shot.data, "base64"));
  return file;
}

/** 设置固定视口，便于逐页比较排版；只影响本会话的渲染。 */
export function setViewport(cdp, width, height) {
  return cdp.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
}

/** 采集控制台、页面异常、网络失败与 HTTP 错误；只记方法名、地址与状态，不记正文。 */
export function collectDiagnostics(cdp) {
  const errors = [];
  const requests = [];
  cdp.on("Runtime.consoleAPICalled", /** 只留 error 级控制台。 */ (params) => {
    if (params.type === "error") errors.push({ kind: "console", text: params.args.map(
      /** 取参数文字。 */ (arg) => String(arg.value ?? arg.description ?? "")).join(" ").slice(0, 300) });
  });
  cdp.on("Runtime.exceptionThrown", /** 页面未捕获异常。 */ (params) => {
    errors.push({ kind: "exception", text: String(params.exceptionDetails?.exception?.description
      ?? params.exceptionDetails?.text ?? "").split("\n")[0].slice(0, 300) });
  });
  cdp.on("Log.entryAdded", /** 浏览器日志里的错误级条目。 */ (params) => {
    if (params.entry.level === "error") errors.push({ kind: `log:${params.entry.source}`,
      text: String(params.entry.text).slice(0, 300) });
  });
  cdp.on("Network.loadingFailed", /** 网络层失败；取消类单独标注。 */ (params) => {
    errors.push({ kind: params.canceled ? "network-canceled" : "network-failed",
      text: `${params.type} ${params.errorText}`.slice(0, 300) });
  });
  cdp.on("Network.responseReceived", /** 记录每条回环请求的状态码。 */ (params) => {
    requests.push({ url: params.response.url, status: params.response.status, type: params.type });
    if (params.response.status >= 400) errors.push({ kind: "http", text: `${params.response.status} ${params.response.url}`.slice(0, 300) });
  });
  return { errors, requests };
}

/** 打开页面级调试开关；缺一项都会让报告缺少对应证据。 */
export async function enableDiagnostics(cdp) {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Network.enable");
}
