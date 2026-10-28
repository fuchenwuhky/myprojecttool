/**
 * 测试壳的测试夹具：在系统临时目录建带标记的合成测试根，按需启动真实测试壳进程，
 * 并发出可指定 Host、Origin 与正文的原始请求；临时目录在测试结束时删除。
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** 仓库根：本文件在 tests/verification 下，向上两层即仓库根。 */
export const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

/** 测试壳入口；所有测试都启动这一份真实进程，不另写替身。 */
const SERVER = join(repoRoot, "scripts", "verification", "web", "server.mjs");

/** 取一个当前空闲的回环端口；只在本机测试使用。 */
export function freePort() {
  return new Promise(/** 绑定 0 端口取实际端口后立即关闭。 */ (settle, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", /** 取到端口关掉监听。 */ () => {
      const port = probe.address().port;
      probe.close(/** 关闭后把端口交回调用方。 */ () => settle(port));
    });
  });
}

/** 建一个合成测试根：空项目目录与标记文件；marker 为假时不写标记，用于反向测试。 */
export function makeWorkspace(options = {}) {
  const root = mkdtempSync(join(tmpdir(), "c02-shell-"));
  const project = join(root, "project");
  mkdirSync(project, { recursive: true });
  if (options.marker !== false) {
    const marker = { kind: "synthetic-test-data", generator: "tests", seed: 1, projectRoot: project,
      dataDirectory: join(root, "data") };
    writeFileSync(join(root, "c02-web-test.json"), `${JSON.stringify(marker)}\n`, "utf8");
  }
  return { root, project, cleanup: /** 删除整个临时测试根。 */ () => rmSync(root, { recursive: true, force: true }) };
}

/** 等子进程退出；超时直接杀掉，避免测试挂住。 */
function waitExit(child, timeoutMs = 15000) {
  return new Promise(/** 进程已退出立即结算。 */ (settle) => {
    if (child.exitCode !== null) return settle(child.exitCode);
    const timer = setTimeout(/** 超时强杀。 */ () => child.kill(), timeoutMs);
    child.once("exit", /** 退出后清理定时器。 */ (code) => { clearTimeout(timer); settle(code); });
  });
}

/** 启动测试壳并等状态文件出现；起不来时带上进程输出，便于定位失败原因。 */
export async function startShell(workspace, port) {
  const child = spawn(process.execPath, [SERVER, "--workspace", workspace, "--port", String(port)],
    { cwd: repoRoot, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let output = "";
  child.stdout.on("data", /** 累积标准输出。 */ (chunk) => { output += chunk; });
  child.stderr.on("data", /** 累积标准错误。 */ (chunk) => { output += chunk; });
  const stateFile = join(workspace, "shell.json");
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (existsSync(stateFile)) return { child, state: JSON.parse(readFileSync(stateFile, "utf8")) };
    if (child.exitCode !== null) break;
    await new Promise(/** 短暂等待后重试。 */ (settle) => setTimeout(settle, 100));
  }
  child.kill();
  await waitExit(child);
  throw new Error(`SHELL_START_FAILED:${output}`);
}

/** 带口令停止测试壳并等进程退出；随后调用方负责清理临时目录。 */
export async function stopShell(workspace, child) {
  spawnSync(process.execPath, [SERVER, "--workspace", workspace, "--stop"],
    { cwd: repoRoot, encoding: "utf8", windowsHide: true });
  return waitExit(child);
}

/** 直接跑一次入口并等退出；用于核对启动前就被拒绝的路径。 */
export function runShell(args) {
  return spawnSync(process.execPath, [SERVER, ...args], { cwd: repoRoot, encoding: "utf8", windowsHide: true,
    timeout: 60000 });
}

/** 发一次原始请求；Host 与 Origin 可覆盖，正文按字符串发送，返回状态码与正文。 */
export function send(port, options = {}) {
  const body = options.body ?? null;
  const headers = { host: options.host ?? `127.0.0.1:${port}` };
  if (body !== null) {
    headers["content-type"] = options.contentType ?? "application/json";
    headers["content-length"] = Buffer.byteLength(body);
  }
  if (options.origin !== undefined) headers.origin = options.origin;
  for (const [name, value] of Object.entries(options.headers ?? {})) headers[name] = value;
  return new Promise(/** 收齐响应后连同状态码交给调用方。 */ (settle, fail) => {
    const req = httpRequest({ host: "127.0.0.1", port, method: options.method ?? "GET",
      path: options.path ?? "/", headers }, /** 读响应正文。 */ (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", /** 累积正文。 */ (chunk) => { text += chunk; });
      res.on("end", /** 收齐后结算。 */ () => settle({ status: res.statusCode, headers: res.headers, body: text }));
    });
    req.on("error", fail);
    req.end(body ?? undefined);
  });
}

/** 调一次桥方法并解析 JSON；返回状态码与解析结果。 */
export async function rpc(port, method, params = {}, options = {}) {
  const response = await send(port, { method: "POST", path: "/rpc", body: JSON.stringify({ method, params }),
    origin: options.origin, host: options.host, contentType: options.contentType });
  return { status: response.status, body: safeParse(response.body) };
}

/** 解析 JSON；非 JSON 返回原文，避免异常掩盖断言信息。 */
function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
