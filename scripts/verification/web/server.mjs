/**
 * C02 本地浏览器测试壳的进程入口：只监听 127.0.0.1 的独立端口，用隔离测试库装配真实服务派发，
 * 把生产渲染层页面原样提供给浏览器；启动前逐条核对隔离边界，退出后不占用端口、不留状态文件。
 */

import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertIsolated, readMarker } from "./isolation.mjs";
import { createShellRoutes, rendererRootOf } from "./routes.mjs";
import { closeService, openService } from "../r5/service-runtime.mjs";

/** 仓库根：本文件在 scripts/verification/web 下，向上三层即仓库根。 */
export const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

/** 默认端口：避开旧预览工具的 8770，便于复核时区分新旧入口。 */
const DEFAULT_PORT = 8791;

/** 打印用法；不启动任何服务。 */
function usage() {
  process.stdout.write([
    "用法：node scripts/verification/web/server.mjs --workspace <合成测试根> [--data <库目录>] [--project <项目根>] [--port 8791]",
    "      node scripts/verification/web/server.mjs --workspace <合成测试根> --stop",
    "说明：--workspace 必须有造数脚本写出的 c02-web-test.json；只监听 127.0.0.1。",
    ""
  ].join("\n"));
}

/** 收下一个取值型参数；缺值直接失败。 */
function takeValue(options, argv, index, key) {
  const value = argv[index + 1];
  if (!value) throw new Error(`SHELL_ARGUMENT_MISSING:${argv[index]}`);
  options[key] = key === "port" ? Number(value) : value;
  return index + 1;
}

/** 处理开关型参数；不是开关返回 false，交给取值分支。 */
function applySwitch(options, flag) {
  if (flag === "--stop") options.stop = true;
  else if (flag === "--help" || flag === "-h") options.help = true;
  else return false;
  return true;
}

/** 解析命令行；缺值或未知参数直接失败，避免误开默认目录。 */
function parseArgs(argv) {
  const options = { port: DEFAULT_PORT, stop: false };
  const names = { "--workspace": "workspace", "--data": "data", "--project": "project", "--port": "port" };
  for (let index = 0; index < argv.length; index += 1) {
    if (applySwitch(options, argv[index])) continue;
    const key = names[argv[index]];
    if (!key) throw new Error(`SHELL_ARGUMENT_UNKNOWN:${argv[index]}`);
    index = takeValue(options, argv, index, key);
  }
  return checkArgs(options);
}

/** 收尾校验：帮助与停止不再要求端口，其余必须有工作目录与合法端口。 */
function checkArgs(options) {
  if (options.help || options.stop) return options;
  if (!options.workspace) throw new Error("SHELL_WORKSPACE_REQUIRED");
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) throw new Error("SHELL_PORT_INVALID");
  return options;
}

/** 追加一条 JSON 日志行；只记方法、结果与耗时，不记请求参数内容。 */
function makeLogger(file) {
  mkdirSync(join(file, ".."), { recursive: true });
  return /** 写一行带 UTC 时间的结构化日志。 */ (entry) => {
    const line = JSON.stringify({ at: new Date().toISOString(), ...entry });
    appendFileSync(file, `${line}\n`, "utf8");
    if (entry.event !== "rpc") process.stdout.write(`${line}\n`);
  };
}

/** 状态文件路径：停止命令与复核脚本都从这里读端口与口令。 */
function statePath(workspace) {
  return join(workspace, "shell.json");
}

/** 启动测试壳：核隔离、开库、装路由、监听并把状态写入工作目录。 */
async function start(options) {
  const marker = readMarker(options.workspace);
  const bounds = assertIsolated({ workspace: options.workspace, data: options.data || marker.dataDirectory,
    project: options.project || marker.projectRoot, repoRoot });
  const log = makeLogger(join(bounds.workspace, "logs", "shell.log"));
  const service = openService(bounds.data, bounds.workspace);
  const token = globalThis.crypto.randomUUID();
  const control = { shutdown: null };
  const routes = createShellRoutes({ port: options.port, bridge: service.bridge,
    rendererRoot: rendererRootOf(repoRoot), log, dataPath: bounds.data, markerKind: marker.kind,
    stopToken: token, onStop: /** 带口令的停止请求交给同一段收尾。 */ () => control.shutdown?.("stop-request") });
  const server = createServer(routes.handle);
  await new Promise(/** 绑定失败按启动失败结算，不静默换端口。 */ (settle, fail) => {
    server.once("error", fail);
    server.listen(options.port, "127.0.0.1", settle);
  });
  const state = { pid: process.pid, port: options.port, url: `http://127.0.0.1:${options.port}`,
    data: bounds.data, project: bounds.project, token, startedAt: new Date().toISOString() };
  writeFileSync(statePath(bounds.workspace), `${JSON.stringify(state, null, 2)}\n`, "utf8");
  log({ event: "started", port: options.port, data: bounds.data, project: bounds.project, methods: routes.methods.length });
  control.shutdown = /** 正常收尾：关监听、关库、删状态文件后退出。 */ (reason) => {
    log({ event: "stopping", reason });
    server.close();
    closeService(service);
    rmSync(statePath(bounds.workspace), { force: true });
    log({ event: "stopped", reason });
    process.exit(0);
  };
  return { state, shutdown: control.shutdown };
}

/** 停止已在运行的测试壳：带口令请求 /__shell/stop，由被停止的进程自己收尾。 */
async function stop(options) {
  const state = JSON.parse(readFileSync(statePath(options.workspace), "utf8"));
  const response = await fetch(`${state.url}/__shell/stop`, {
    method: "POST", headers: { "content-type": "application/json", "x-shell-token": state.token }, body: "{}"
  });
  const body = await response.json();
  process.stdout.write(`${JSON.stringify({ ok: body.ok === true, data: { port: state.port, status: response.status } })}\n`);
  return body.ok === true ? 0 : 1;
}

/** 命令行入口：正常启动后常驻，信号与停止请求都走同一段收尾。 */
async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${String(error.message)}\n`);
    process.exitCode = 2;
    return;
  }
  if (options.help) return usage();
  try {
    if (options.stop) {
      process.exitCode = await stop(options);
      return;
    }
    const running = await start(options);
    process.stdout.write(`${JSON.stringify({ ok: true, data: { port: running.state.port, url: running.state.url,
      data: running.state.data, project: running.state.project } })}\n`);
    process.on("SIGINT", /** Ctrl+C 也按正常收尾处理。 */ () => running.shutdown("SIGINT"));
    process.on("SIGTERM", /** 系统终止按正常收尾处理。 */ () => running.shutdown("SIGTERM"));
    setInterval(/** 轻量心跳，保持事件循环常驻。 */ () => undefined, 60_000);
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ ok: false, error: String(error && error.message ? error.message : error) })}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) void main();
