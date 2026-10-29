/**
 * 测试壳正向与反向测试：启动真实测试壳进程，核对页面注入、桥方法表、真实派发可读，
 * 以及 Host、Origin、方法、路径、体积、内容类型、停止口令逐项被拒。
 */

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { freePort, makeWorkspace, rpc, send, startShell, stopShell } from "./shell-harness.mjs";

let fixture;
let shell;
let port;

before(/** 起一个真实测试壳进程，供整组用例共用。 */ async () => {
  fixture = makeWorkspace();
  port = await freePort();
  shell = await startShell(fixture.root, port);
});

after(/** 整组结束后停壳并清掉临时根。 */ async () => {
  if (shell !== undefined) await stopShell(fixture.root, shell.child);
  fixture.cleanup();
});

test("入口页返回生产页面并注入壳桥与壳标记", /** 用例：入口页返回生产页面并注入壳桥与壳标记。 */ async () => {
  const page = await send(port, { path: "/" });
  assert.equal(page.status, 200);
  assert.match(page.headers["content-type"], /text\/html/);
  assert.match(page.body, /<script src="\/web-bridge.js"><\/script>/);
  assert.match(page.body, /本地浏览器测试壳 · 合成测试数据 · 仅 127\.0\.0\.1/);
});

test("桥方法表与 preload 同源且不多给方法", /** 用例：桥方法表与 preload 同源且不多给方法。 */ async () => {
  const script = await send(port, { path: "/web-bridge.js" });
  assert.equal(script.status, 200);
  const defined = script.body.match(/"\w+": function \(params, expectedRevision\)/g) ?? [];
  assert.equal(defined.length, 70);
  assert.match(script.body, /"getStatus": function/);
  assert.match(script.body, /"workbenchSummary": function/);
  assert.equal(script.body.includes('"indexDocsDanger"'), false);
  assert.equal(script.body.includes('"openAnswerSurface"'), false);
  assert.equal(script.body.includes('"submitAnswer"'), false);
});

test("测试壳不冒充主进程答复窗口", /** 用例：答复窗口入口只能由主进程提供，测试壳按未登记方法拒绝。 */ async () => {
  const denied = await rpc(port, "openAnswerSurface", { projectId: "any-project", questionId: "any-question" });
  assert.equal(denied.status, 400);
  assert.equal(denied.body.ok, false);
  assert.equal(denied.body.error, "SHELL_METHOD_NOT_ALLOWED");
});

test("真实派发可读状态且返回本次隔离库的结构版本", /** 用例：真实派发可读状态且返回本次隔离库的结构版本。 */ async () => {
  const status = await send(port, { path: "/__shell/status" });
  assert.equal(status.status, 200);
  const shellStatus = JSON.parse(status.body);
  assert.equal(shellStatus.data.methods, 70);
  assert.equal(shellStatus.data.marker, "synthetic-test-data");
  const call = await rpc(port, "getStatus");
  assert.equal(call.status, 200);
  assert.equal(call.body.ok, true);
  assert.equal(typeof call.body.data.schemaVersion, "number");
});

test("非白名单方法按方法名拒绝", /** 用例：非白名单方法按方法名拒绝。 */ async () => {
  const denied = await rpc(port, "docs.index", {});
  assert.equal(denied.status, 400);
  assert.equal(denied.body.ok, false);
  assert.equal(denied.body.error, "SHELL_METHOD_NOT_ALLOWED");
});

test("主机名不是本机回环端口时拒绝", /** 用例：主机名不是本机回环端口时拒绝。 */ async () => {
  const denied = await send(port, { path: "/", host: "evil.example" });
  assert.equal(denied.status, 403);
  assert.equal(JSON.parse(denied.body).error, "SHELL_HOST_DENIED");
});

test("来源不是测试壳自身页面时拒绝", /** 用例：来源不是测试壳自身页面时拒绝。 */ async () => {
  const denied = await rpc(port, "getStatus", {}, { origin: `http://127.0.0.1:${port + 1}` });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.error, "SHELL_ORIGIN_DENIED");
});

test("越界静态路径与未知路径都按未找到返回", /** 用例：越界静态路径与未知路径都按未找到返回。 */ async () => {
  const traversal = await send(port, { path: "/../package.json" });
  assert.equal(traversal.status, 404);
  assert.equal(JSON.parse(traversal.body).error, "SHELL_NOT_FOUND");
  const missing = await send(port, { path: "/__shell/not-here" });
  assert.equal(missing.status, 404);
});

test("内容类型不是 JSON 时拒绝转交", /** 用例：内容类型不是 JSON 时拒绝转交。 */ async () => {
  const denied = await send(port, { method: "POST", path: "/rpc", body: "method=getStatus", contentType: "text/plain" });
  assert.equal(denied.status, 415);
  assert.equal(JSON.parse(denied.body).error, "SHELL_CONTENT_TYPE_INVALID");
});

test("正文超过上限时按体积拒绝", /** 用例：正文超过上限时按体积拒绝。 */ async () => {
  const oversized = JSON.stringify({ method: "getStatus", params: { pad: "x".repeat(4 * 1024 * 1024 + 64) } });
  const denied = await send(port, { method: "POST", path: "/rpc", body: oversized });
  assert.equal(denied.status, 413);
  assert.equal(JSON.parse(denied.body).error, "SHELL_BODY_TOO_LARGE");
});

test("请求方法与路径组合不在白名单时拒绝", /** 用例：请求方法与路径组合不在白名单时拒绝。 */ async () => {
  const denied = await send(port, { method: "GET", path: "/rpc" });
  assert.equal(denied.status, 405);
  assert.equal(JSON.parse(denied.body).error, "SHELL_METHOD_DENIED");
});

test("停止请求缺少口令时拒绝", /** 用例：停止请求缺少口令时拒绝。 */ async () => {
  const denied = await send(port, { method: "POST", path: "/__shell/stop", body: "{}" });
  assert.equal(denied.status, 403);
  assert.equal(JSON.parse(denied.body).error, "SHELL_TOKEN_DENIED");
});
