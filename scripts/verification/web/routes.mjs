/**
 * C02 本地浏览器测试壳的请求面：静态服务生产渲染层文件，`/rpc` 只按 preload 白名单
 * 的方法转交真实派发入口；Host、Origin、方法与体积逐项受控，不提供任意路径或任意方法。
 */

import { readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { injectShell, renderBridgeScript } from "./bridge-script.mjs";
import { inside, realOrResolved } from "./isolation.mjs";

/** 请求体上限：页面保存正文的服务端上限是 2MiB，留出 JSON 封装余量后固定为 4MiB。 */
const MAX_BODY_BYTES = 4 * 1024 * 1024;

/** 静态资源的扩展名白名单；不在名单内的文件一律 404，不按目录直接外露。 */
const STATIC_TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2"
};

/** 统一返回 JSON；测试壳的所有响应都不缓存，避免复核时读到旧页面。 */
function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store", "x-content-type-options": "nosniff", "content-length": Buffer.byteLength(body) });
  res.end(body);
}

/** 返回一条稳定的拒绝信息；不把内部异常原文回给页面。 */
function reject(res, status, code, detail) {
  sendJson(res, status, { ok: false, error: code, message: detail });
}

/** 只接受 Host 为 127.0.0.1:端口 的请求；其他主机名一律拒绝，防止被转发到局域网或公网。 */
function hostAllowed(ctx, req) {
  return req.headers.host === `127.0.0.1:${ctx.port}`;
}

/** 带 Origin 的请求必须与测试壳同源；缺 Origin 的导航请求按同源处理。 */
function originAllowed(ctx, req) {
  const origin = req.headers.origin;
  return origin === undefined || origin === ctx.origin;
}

/** 读取请求体：超过上限后丢弃后续分块并读完，等请求结束再报超限，避免提前断连让调用方收不到结果。 */
function readBody(req) {
  return new Promise(/** 收集分块数据并在超限或出错时结算失败。 */ (settle, fail) => {
    const chunks = [];
    let total = 0;
    let overflow = false;
    req.on("data", /** 累计本次分块；超限后只记账不缓存。 */ (chunk) => {
      if (overflow) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) { overflow = true; chunks.length = 0; return; }
      chunks.push(chunk);
    });
    req.on("end", /** 收齐后按是否超限结算。 */ () => (overflow
      ? fail(new Error("SHELL_BODY_TOO_LARGE")) : settle(Buffer.concat(chunks))));
    req.on("error", /** 传输异常按读取失败处理。 */ (error) => fail(error));
  });
}

/** 判断一个值是否是普通对象；信封、参数与数组排除都用它。 */
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 逐项校验信封：方法在白名单、参数是普通对象、修订号是整数；不合格按稳定编号拒绝。 */
function checkCallShape(ctx, call) {
  if (typeof call.method !== "string" || !ctx.methods.includes(call.method)) throw new Error("SHELL_METHOD_NOT_ALLOWED");
  if (call.params !== undefined && !isPlainObject(call.params)) throw new Error("SHELL_PARAMS_INVALID");
  if (call.expectedRevision !== undefined && !Number.isInteger(call.expectedRevision)) throw new Error("SHELL_REVISION_INVALID");
}

/** 解析一次调用信封：先判结构，再逐项校验，最后只取出允许转交的三项。 */
function parseCall(ctx, body) {
  const call = JSON.parse(body.toString("utf8"));
  if (!isPlainObject(call)) throw new Error("SHELL_CALL_INVALID");
  checkCallShape(ctx, call);
  return { method: call.method, params: call.params ?? {}, expectedRevision: call.expectedRevision };
}

/** 转交一次真实派发并记一行日志；桥抛异常按派发失败回，不改成空数据。 */
async function dispatchCall(ctx, call) {
  const started = Date.now();
  let result;
  try {
    result = await ctx.bridge[call.method](call.params, call.expectedRevision);
  } catch (error) {
    result = { ok: false, error: "SHELL_DISPATCH_FAILED", message: String(error && error.message ? error.message : error) };
  }
  ctx.log({ event: "rpc", method: call.method, ok: result && result.ok === true,
    error: result && result.error ? result.error : null, ms: Date.now() - started });
  return result;
}

/** 解析失败按超限与其余两类分别回写；两种都不转交。 */
function rejectCall(res, error) {
  const tooLarge = String(error.message) === "SHELL_BODY_TOO_LARGE";
  return reject(res, tooLarge ? 413 : 400, tooLarge ? "SHELL_BODY_TOO_LARGE" : String(error.message),
    "调用没有转交给本地服务。");
}

/** 转交一次真实派发调用并回写结果；耗时与成功与否写入测试壳日志，不记录参数内容。 */
async function handleRpc(ctx, req, res) {
  if (!originAllowed(ctx, req)) return reject(res, 403, "SHELL_ORIGIN_DENIED", "只接受来自测试壳自身页面的调用。");
  const type = String(req.headers["content-type"] || "");
  if (!type.toLowerCase().startsWith("application/json")) return reject(res, 415, "SHELL_CONTENT_TYPE_INVALID", "请求体必须是 JSON。");
  let call;
  try {
    call = parseCall(ctx, await readBody(req));
  } catch (error) {
    return rejectCall(res, error);
  }
  return sendJson(res, 200, await dispatchCall(ctx, call));
}

/** 把请求路径解析为渲染层目录内的真实文件；越界、缺文件或扩展名不在名单内都按未找到处理。 */
function staticTarget(ctx, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const target = resolve(ctx.rendererRoot, normalize(relative));
  if (!inside(ctx.rendererRoot, target)) return null;
  const type = STATIC_TYPES[extname(target).toLowerCase()];
  if (!type) return null;
  try {
    if (!statSync(target).isFile()) return null;
  } catch {
    return null;
  }
  return { target, type };
}

/** 返回静态文件；入口页注入壳桥与壳标记，其余文件按原字节返回。 */
function handleStatic(ctx, req, res, pathname) {
  const found = staticTarget(ctx, pathname);
  if (!found) return reject(res, 404, "SHELL_NOT_FOUND", "测试壳不提供这个地址。");
  const raw = readFileSync(found.target);
  const body = found.type.startsWith("text/html") ? Buffer.from(injectShell(raw.toString("utf8"), ctx.port), "utf8") : raw;
  res.writeHead(200, { "content-type": found.type, "cache-control": "no-store",
    "x-content-type-options": "nosniff", "content-length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
}

/** 测试壳状态：只报端口、版本与数据目录身份，不暴露库内数据。 */
function handleStatus(ctx, res) {
  sendJson(res, 200, { ok: true, data: { shell: "c02-local-browser", port: ctx.port, url: ctx.origin,
    data: ctx.dataPath, marker: ctx.markerKind, methods: ctx.methods.length } });
}

/** 停止请求：口令只写在状态文件里，页面拿不到；通过后交给同一段收尾。 */
function handleStop(ctx, req, res) {
  if (req.headers["x-shell-token"] !== ctx.stopToken) return reject(res, 403, "SHELL_TOKEN_DENIED", "停止请求缺少正确口令。");
  sendJson(res, 200, { ok: true, data: { stopping: true } });
  setImmediate(/** 先把响应写回，再收尾进程。 */ () => ctx.onStop());
}

/** 只读分流：桥脚本、状态与静态文件；不触发任何写操作。 */
function handleRead(ctx, req, res, pathname) {
  if (pathname === "/web-bridge.js") {
    const body = Buffer.from(renderBridgeScript(ctx.methods), "utf8");
    res.writeHead(200, { "content-type": STATIC_TYPES[".js"], "cache-control": "no-store",
      "x-content-type-options": "nosniff", "content-length": body.length });
    return res.end(req.method === "HEAD" ? undefined : body);
  }
  if (pathname === "/__shell/status") return handleStatus(ctx, res);
  return handleStatic(ctx, req, res, pathname);
}

/** 请求总入口：先核 Host，再按「写入口必须 POST、其余只读」分流；不在白名单的组合一律 405。 */
function handle(ctx, req, res) {
  if (!hostAllowed(ctx, req)) return reject(res, 403, "SHELL_HOST_DENIED", "只接受 127.0.0.1 上的测试壳请求。");
  const pathname = new URL(req.url || "/", ctx.origin).pathname;
  if (pathname === "/rpc" || pathname === "/__shell/stop") {
    if (req.method !== "POST") return reject(res, 405, "SHELL_METHOD_DENIED", "这两个地址只接受 POST。");
    if (pathname === "/rpc") { void handleRpc(ctx, req, res); return undefined; }
    return handleStop(ctx, req, res);
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return reject(res, 405, "SHELL_METHOD_DENIED", "测试壳只接受 GET、HEAD 与 POST /rpc。");
  }
  return handleRead(ctx, req, res, pathname);
}

/** 组装请求处理面；白名单直接取真实桥接对象的方法名，与 preload 保持同一份来源。 */
export function createShellRoutes(options) {
  const ctx = { port: options.port, origin: `http://127.0.0.1:${options.port}`,
    bridge: options.bridge, methods: Object.freeze(Object.keys(options.bridge)),
    rendererRoot: realOrResolved(options.rendererRoot), log: options.log,
    dataPath: options.dataPath, markerKind: options.markerKind,
    stopToken: options.stopToken, onStop: options.onStop };
  return { handle: /** 转交一次请求。 */ (req, res) => handle(ctx, req, res), methods: ctx.methods };
}

/** 渲染层目录定位；测试壳只服务这一个目录，不接受调用方另指路径。 */
export function rendererRootOf(repoRoot) {
  return join(repoRoot, "apps", "desktop", "renderer", "c02");
}
