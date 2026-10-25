/**
 * C02 前端完整页面结构预览自测与取证脚本 (verify-structure-preview.cjs)
 * 遵照 STA-20261024-003 / STA-20261024-006 / STA-20261024-008 / STA-20261024-010 / STA-20261024-014 要求
 */
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { runPlanEditorChecks } = require('./checks/plan-editor-checks.cjs');
const { runStructureChainChecks } = require('./checks/structure-chain-checks.cjs');

const root = path.resolve(__dirname, '..');
const delivery = path.resolve(root, '../../docs/work-items/2026/C02/delivery');
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const report = { checks: [], layouts: [], errors: [], screenshots: [], sources: {} };

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png'
};

let server;
let port = 0;
let browser;
let socket;
let send;
let onLoad;

/** 响应本地静态文件 HTTP 请求。 */
function handleHttpRequest(req, res) {
  const cleanPath = decodeURIComponent((req.url || '/').split('?')[0]);
  const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const fullPath = path.resolve(root, rel);
  if (!fullPath.startsWith(root) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fullPath)] || 'application/octet-stream' });
  res.end(fs.readFileSync(fullPath));
}

/** 启动本地轻量静态 HTTP 服务器。 */
function startStaticServer() {
  /** 构造服务器启动 Promise。 */
  function serverExecutor(resolve, reject) {
    server = http.createServer(handleHttpRequest);
    server.once('error', reject);
    /** 绑定端口并完成初始化。 */
    function onListening() {
      port = server.address().port;
      resolve();
    }
    server.listen(0, '127.0.0.1', onListening);
  }
  return new Promise(serverExecutor);
}

/** 从无头浏览器 stderr 输出中解析 CDP WebSocket 调试端点。 */
function waitDevToolsEndpoint(proc) {
  /** 构造调试端点解析 Promise。 */
  function wsExecutor(resolve, reject) {
    let log = '';
    /** 读取 stderr 日志块匹配 WebSocket 地址。 */
    function onStderrData(chunk) {
      log += chunk.toString('utf8');
      const m = log.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[a-f0-9-]+)/);
      if (m) resolve(m[1]);
    }
    proc.stderr.on('data', onStderrData);
    proc.once('error', reject);
    /** 处理无头浏览器异常早退。 */
    function onBrowserExit(code) {
      if (code !== 0) reject(new Error(`Browser exit: ${code}`));
    }
    proc.once('exit', onBrowserExit);
  }
  return new Promise(wsExecutor);
}

/** 启动无头 Edge 并建立 WebSocket 通信连接。 */
async function connectBrowser() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-sp-check-'));
  browser = spawn(edge, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const wsUrl = await waitDevToolsEndpoint(browser);
  socket = new WebSocket(wsUrl);
  await once(socket, 'open');

  let idSeq = 0;
  const pending = new Map();
  /** 处理 CDP 收包消息。 */
  function handleBrowserMessage(ev) {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Page.loadEventFired' && onLoad) {
      const cb = onLoad;
      onLoad = null;
      cb();
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  }
  socket.addEventListener('message', handleBrowserMessage);

  /** 向 CDP 发送指令。 */
  function sendCdpCommand(method, params = {}) {
    /** 构造 CDP 单次请求 Promise。 */
    function cdpExecutor(resolve, reject) {
      const id = ++idSeq;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    }
    return new Promise(cdpExecutor);
  }
  send = sendCdpCommand;

  const targets = (await send('Target.getTargets')).targetInfos;
  const pageTarget = targets.find(/** 匹配页面目标 */ t => t.type === 'page');
  const pageWsUrl = `ws://127.0.0.1:${new URL(wsUrl).port}/devtools/page/${pageTarget.targetId}`;

  socket.close();
  socket = new WebSocket(pageWsUrl);
  await once(socket, 'open');
  socket.addEventListener('message', handleBrowserMessage);

  await send('Page.enable');
  await send('Runtime.enable');
}

/** 导航页面至指定 URL。 */
async function navigate(url) {
  /** 构造加载完成等待 Promise。 */
  function navExecutor(resolve, reject) {
    /** 超时处理。 */
    function onTimeout() {
      onLoad = null;
      reject(new Error(`Timeout: ${url}`));
    }
    const timer = setTimeout(onTimeout, 20000);
    /** 加载完成回调。 */
    function onPageLoaded() {
      clearTimeout(timer);
      onLoad = null;
      resolve();
    }
    onLoad = onPageLoaded;
  }
  const loaded = new Promise(navExecutor);
  await Promise.all([send('Page.navigate', { url }), loaded]);
}

/** 导航至指定页面与视口宽度。 */
async function load(page, width = 1280, extraQuery = '', height = 820) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await navigate('about:blank');
  await navigate(`http://127.0.0.1:${port}/?hide_floating=true${extraQuery}#${page}`);
  await evaluate('(async()=>{await document.fonts.ready; return document.readyState;})()');
}

/** 在页面环境中执行 JS 表达式。 */
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
  }
  return res.result.value;
}

/** 执行断言并记录核验结果。 */
async function check(name, expr) {
  const value = await evaluate(expr);
  const pass = Boolean(value && value.pass);
  report.checks.push({ name, pass, detail: value });
  if (!pass) report.errors.push(`Check failed: ${name} -> ${JSON.stringify(value)}`);
}

/** 截图并存证至 delivery 与本地目录。 */
async function capture(name, isRootPath = false) {
  const filename = name.endsWith('.png') ? name : `${name}.png`;
  const p1 = path.join(delivery, filename);
  const p2 = isRootPath ? path.join(root, filename) : path.join(root, 'screenshots', filename);
  const res = await send('Page.captureScreenshot', { format: 'png' });
  const buf = Buffer.from(res.data, 'base64');
  fs.writeFileSync(p1, buf);
  fs.writeFileSync(p2, buf);
  try { fs.writeFileSync(path.join(delivery, 'screenshots', filename), buf); } catch {}
  try { fs.writeFileSync(path.join(root, 'screenshots', filename), buf); } catch {}
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  report.screenshots.push({ filename, bytes: buf.length, sha256 });
}

/** 执行 18 组不同视口与页面的溢出走查。 */
async function runViewportOverflowChecks() {
  const widths = [1280, 854, 640];
  const pages = ['workbench', 'nodetree', 'plans', 'raw-records', 'questions', 'settings'];
  for (const width of widths) {
    for (const page of pages) {
      await load(page, width);
      const layout = await evaluate(`(()=>{
        const vp = document.querySelector('#viewport-container');
        return {
          width: window.innerWidth,
          page: '${page}',
          bodyOverflow: document.documentElement.scrollWidth > window.innerWidth,
          viewportOverflow: vp ? vp.scrollWidth > vp.clientWidth + 1 : false
        };
      })()`);
      report.layouts.push(layout);
    }
  }
}

/** 执行工序节点图连线与卡片无交叉重叠检查。 */
async function runGraphGeometryChecks() {
  const widths = [1280, 854, 640];
  for (const width of widths) {
    await load('nodetree', width);
    await check(`P03 label non-overlap at ${width}px`, `(()=>{
      const cards = [...document.querySelectorAll('.line-node-card')], rects = cards.map(c => c.getBoundingClientRect());
      const svg = document.querySelector('.linegraph-svg'), matrix = svg.getScreenCTM();
      let crossings = 0, overlaps = 0;
      for (const line of svg.querySelectorAll('polyline')) {
        for (let i = 1; i < line.points.numberOfItems; i++) {
          const a = line.points.getItem(i - 1).matrixTransform(matrix), b = line.points.getItem(i).matrixTransform(matrix);
          for (let t = 0; t <= 1000; t++) {
            const x = a.x + (b.x - a.x) * t / 1000, y = a.y + (b.y - a.y) * t / 1000;
            if (rects.some(r => x > r.left - 2 && x < r.right + 2 && y > r.top - 2 && y < r.bottom + 2)) crossings++;
          }
        }
      }
      rects.forEach((a, i) => rects.slice(i + 1).forEach(b => {
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlaps++;
      }));
      return { pass: crossings === 0 && overlaps === 0, crossings, overlaps };
    })()`);
  }
}

/** 执行侧栏 8 项导航菜单对齐与单列布局检查。 */
async function runSidebarMenuChecks() {
  await check('Sidebar 8 menu items aligned & single column + home-entry monochrome icon', `(()=>{
    const buttons = [...document.querySelectorAll('.nav-item')];
    const icons = buttons.map(b => b.querySelector('.nav-icon'));
    const texts = buttons.map(b => b.querySelector('.nav-item-left > span'));
    const lefts = texts.map(e => Math.round(e.getBoundingClientRect().left));
    const clipped = texts.some(e => e.scrollWidth > e.clientWidth + 1);
    const homeIcon = document.querySelector('#home-entry svg.nav-icon');
    return { pass: buttons.length === 8 && !!homeIcon && icons.every(Boolean) && new Set(lefts).size === 1 && !clipped, count: buttons.length, clipped };
  })()`);
}

/** 读取并登记所有受检源码文件的哈希与行数。 */
function recordTrackedSources() {
  const trackedFiles = [
    'index.html',
    'scripts/app.js',
    'scripts/core/mock-data.js',
    'scripts/core/markdown.js',
    'scripts/core/markdown-serializer.js',
    'scripts/core/content-view.js',
    'scripts/core/modals.js',
    'scripts/views/workbench-view.js',
    'scripts/views/nodetree-view.js',
    'scripts/views/nodedetail-view.js',
    'scripts/views/records-artifacts-view.js',
    'scripts/views/team-settings-view.js',
    'scripts/git-view.js',
    'scripts/questions-view.js',
    'scripts/plans/archive-data.js',
    'scripts/plans/plan-editor.js',
    'scripts/structure-preview.js',
    'scripts/collapse/collapse-data.js',
    'scripts/collapse/list-collapse.js',
    'scripts/collapse/records-collapse.js',
    'scripts/collapse/time-scope-widget.js',
    'scripts/collapse/calendar-widget.js',
    'scripts/data/proj-vision.js',
    'styles/base.css',
    'styles/components.css',
    'styles/views/workbench.css',
    'styles/views/nodetree.css',
    'styles/views/records-artifacts.css',
    'styles/git-view.css',
    'styles/structure-preview.css',
    'tools/verify-structure-preview.cjs',
    'tools/checks/plan-editor-checks.cjs',
    'tools/checks/structure-chain-checks.cjs'
  ];
  for (const f of trackedFiles) {
    const full = path.join(root, f);
    const buf = fs.readFileSync(full);
    report.sources[f] = {
      bytes: buf.length,
      lines: buf.toString('utf8').split(/\r?\n/).length,
      sha256: crypto.createHash('sha256').update(buf).digest('hex')
    };
  }
}

/** 完整预览自测主入口流程。 */
async function main() {
  try {
    recordTrackedSources();
    await startStaticServer();
    await connectBrowser();
    const ctx = { load, evaluate, check, capture };
    await runStructureChainChecks(ctx);
    await runPlanEditorChecks(ctx);
    await runViewportOverflowChecks();
    await runGraphGeometryChecks();
    await runSidebarMenuChecks();
    let allChecksPass = report.errors.length === 0;
    for (const c of report.checks) {
      if (!c.pass) { allChecksPass = false; break; }
    }
    report.passed = allChecksPass;
  } catch (err) {
    report.errors.push(String(err.stack || err));
    report.passed = false;
  } finally {
    fs.writeFileSync(path.join(delivery, 'S12-plans-wysiwyg-checks.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, layouts: report.layouts.length, screenshots: report.screenshots.length, errors: report.errors }, null, 2));
    if (send) { try { await send('Browser.close'); } catch {} }
    socket?.close();
    if (browser && !browser.killed) browser.kill();
    server?.close();
    process.exit(report.passed ? 0 : 1);
  }
}

main();
