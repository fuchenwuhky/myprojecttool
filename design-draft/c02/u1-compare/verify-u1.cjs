/**
 * C02/U1 复用与差异设计比较看板 CDP 自动化校验与截图脚本。
 * 驱动本机无头 Edge 校验 DOM 内容、1280/854/640 三档视口几何并生成双目录镜像截图与 U1-ui-checks.json。
 */
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const u1Root = __dirname;
const draftRoot = path.resolve(u1Root, '..');
const deliveryDir = path.resolve(draftRoot, '../../docs/work-items/2026/C02/delivery');
const outScreenDir = path.join(deliveryDir, 'screenshots');
const mirrorScreenDir = path.join(draftRoot, 'screenshots');
const edgePath = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const pageUrl = pathToFileURL(path.join(u1Root, 'index.html')).href;

/**
 * 计算指定文件路径的字节数、物理行数与 SHA-256 哈希。
 * 输入：filePath (string，绝对路径)；返回：{ bytes, lines, sha256 }。
 */
function statFileHash(filePath) {
  const buf = fs.readFileSync(filePath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const lines = buf.toString('utf8').split(/\r\n|\n/).length;
  return { bytes: buf.length, lines, sha256 };
}

/**
 * 从临时无头 Edge 进程的 stderr 中解析 DevTools WebSocket 调试地址。
 * 输入：proc (ChildProcess)；返回：Promise<string> WebSocket URL。
 */
function waitDevToolsEndpoint(proc) {
  /** 异步等待调试端口输出。 */
  function promiseExecutor(resolve, reject) {
    let logText = '';
    proc.once('error', reject);
    /** 读取 stderr 日志块并匹配 WebSocket 地址。 */
    function onData(chunk) {
      logText += chunk;
      const match = logText.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) resolve(match[1]);
    }
    proc.stderr.on('data', onData);
    /** 处理 Edge 异常早退。 */
    function onExit(code) {
      reject(new Error(`Edge exited early: ${code}`));
    }
    proc.once('exit', onExit);
  }
  return new Promise(promiseExecutor);
}

/**
 * 建立与页面 Target 的 WebSocket CDP 会话并返回命令发送器与关闭函数。
 * 输入：wsUrl (string), errors (Array)；返回：Promise<{ send, close }>。
 */
async function createCdpClient(wsUrl, errors) {
  const socket = new WebSocket(wsUrl);
  await once(socket, 'open');
  let seq = 0;
  const pending = new Map();
  /** 处理 CDP 收包消息。 */
  function handleSocketMessage(ev) {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails);
    if (!msg.id || !pending.has(msg.id)) return;
    const item = pending.get(msg.id);
    pending.delete(msg.id);
    clearTimeout(item.timer);
    msg.error ? item.reject(new Error(JSON.stringify(msg.error))) : item.resolve(msg.result);
  }
  socket.addEventListener('message', handleSocketMessage);

  /** 向 CDP 调试端点发送指定指令与参数。 */
  function send(method, params = {}) {
    /** 构造带超时处理的 CDP 请求 Promise。 */
    function sendExecutor(resolve, reject) {
      const id = ++seq;
      /** 超时丢弃待处理请求项。 */
      function onTimeout() {
        pending.delete(id);
        reject(new Error(`Timeout: ${method}`));
      }
      const timer = setTimeout(onTimeout, 15000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    }
    return new Promise(sendExecutor);
  }

  /** 关闭 CDP WebSocket 套接字。 */
  function closeSocket() {
    socket.close();
  }

  return { send, close: closeSocket };
}

/**
 * 启动临时无头 Edge 实例并连接首个页面 Target 的 CDP 会话。
 * 输入：errors (Array，收集运行期异常)；返回：Promise<{ send, shutdown }>。
 */
async function launchHeadlessEdge(errors) {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-u1-verify-'));
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--disable-extensions',
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    'about:blank'
  ];
  const proc = spawn(edgePath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const browserWs = await waitDevToolsEndpoint(proc);
  const httpOrigin = browserWs.replace('ws:', 'http:').split('/devtools')[0];
  const rawTargets = await fetch(`${httpOrigin}/json/list`);
  const targets = await rawTargets.json();
  let pageTarget = null;
  for (const t of targets) {
    if (t.type === 'page') { pageTarget = t; break; }
  }
  const client = await createCdpClient(pageTarget.webSocketDebuggerUrl, errors);
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  /** 关闭 CDP 客户端并杀灭 Edge 临时进程。 */
  function shutdown() {
    client.close();
    proc.kill();
  }
  return { send: client.send, shutdown };
}

/**
 * 在 CDP 页面上下文中执行 JS 表达式并返回结果值。
 * 输入：send (Function), expression (string)；返回：Promise<any>。
 */
async function evalInPage(send, expression) {
  const res = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  });
  if (res.exceptionDetails) {
    throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
  }
  return res.result.value;
}

/**
 * 设置视口尺寸并导航到指定 Hash 的 U1 比较视图，等待 DOM 与字体就绪。
 * 输入：send (Function), tabHash (string), width (number), height (number)；返回：Promise<void>。
 */
async function openTabAtViewport(send, tabHash, width, height) {
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false
  });
  await send('Page.navigate', { url: pageUrl });
  await evalInPage(
    send,
    `new Promise(r => {
      const done = () => {
        const btn = document.getElementById('tab-btn-${tabHash}');
        if (btn) btn.click();
        document.fonts.ready.then(() => setTimeout(r, 180));
      };
      if (document.readyState === 'complete') setTimeout(done, 60);
      else window.addEventListener('load', done, { once: true });
    })`
  );
}

/**
 * 采集当前视口的 PNG 截图并同时写入交付目录与草案镜像目录，返回文件哈希信息。
 * 输入：send (Function), name (string), width (number), height (number)；返回：Promise<object>。
 */
async function captureMirroredScreenshot(send, name, width, height) {
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const buf = Buffer.from(shot.data, 'base64');
  const outPath = path.join(outScreenDir, `${name}.png`);
  const mirrorPath = path.join(mirrorScreenDir, `${name}.png`);
  fs.writeFileSync(outPath, buf);
  fs.writeFileSync(mirrorPath, buf);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const mirrorSha = crypto.createHash('sha256').update(fs.readFileSync(mirrorPath)).digest('hex');
  return {
    name: `${name}.png`,
    width,
    height,
    bytes: buf.length,
    sha256,
    mirrorMatched: sha256 === mirrorSha
  };
}

/**
 * 读取当前活动比较视图的几何布局与关键文本断言数据。
 * 输入：send (Function), tabHash (string), width (number)；返回：Promise<object>。
 */
async function measureCurrentView(send, tabHash, width) {
  return evalInPage(
    send,
    `(() => {
      const docEl = document.documentElement;
      const cards = [...document.querySelectorAll('.u1-option-card')];
      const rects = cards.map(c => {
        const r = c.getBoundingClientRect();
        return { id: c.id, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      });
      const watermark = document.getElementById('u1-sample-banner')?.textContent?.trim() || '';
      const activeBtn = document.querySelector('.nav-item.active[role="tab"]')?.getAttribute('data-tab-btn') || '';
      const heading = document.getElementById('u1-breadcrumb-current')?.textContent?.trim() || '';
      const hasOriginalSidebar = Boolean(document.querySelector('.app-sidebar .app-brand'));
      const horizontalOverflow = docEl.scrollWidth > docEl.clientWidth + 1;
      const stacked = rects.length >= 2 ? rects[1].y > rects[0].y + 30 : true;
      return { tab: '${tabHash}', width: ${width}, activeBtn, hasOriginalSidebar, watermark, heading, horizontalOverflow, stacked, cardCount: cards.length, rects };
    })()`
  );
}

/**
 * 执行全部 U1 比较视图的 DOM 校验、三档视口几何测量与 6 张标准截图采集。
 * 输入：send (Function), report (object)；返回：Promise<void>。
 */
async function runAllU1Checks(send, report) {
  const capturePlan = [
    { tab: 'home-compare', width: 1280, height: 1080, shot: 'U1-1280-home-compare' },
    { tab: 'editor-compare', width: 1280, height: 1080, shot: 'U1-1280-editor-compare' },
    { tab: 'question-compare', width: 1280, height: 1080, shot: 'U1-1280-question-compare' },
    { tab: 'rules-matrix', width: 1280, height: 1040, shot: 'U1-1280-rules-matrix' },
    { tab: 'editor-compare', width: 854, height: 1120, shot: 'U1-854-editor-compare' },
    { tab: 'question-compare', width: 640, height: 1160, shot: 'U1-640-question-compare' }
  ];
  for (const item of capturePlan) {
    await openTabAtViewport(send, item.tab, item.width, item.height);
    const layout = await measureCurrentView(send, item.tab, item.width);
    report.layouts.push(layout);
    const shotInfo = await captureMirroredScreenshot(send, item.shot, item.width, item.height);
    report.screenshots.push(shotInfo);
    report.checks.push({
      name: `${item.shot}:no-horizontal-overflow`,
      passed: layout.horizontalOverflow === false && layout.activeBtn === item.tab
    });
    if (item.width < 1250 && layout.cardCount === 3) {
      report.checks.push({
        name: `${item.shot}:narrow-column-reflow`,
        passed: layout.stacked === true
      });
    }
  }
}

/**
 * 校验 U1 关键文案（设计示例标识、推荐方向、原文保真、人工承接与零写表单红线）是否存在于实际 DOM。
 * 输入：send (Function), report (object)；返回：Promise<void>。
 */
async function runTextAssertions(send, report) {
  await openTabAtViewport(send, 'home-compare', 1280, 1080);
  const homeText = await evalInPage(send, 'document.body.innerText');
  report.checks.push({
    name: 'U1-04A:home-priority-and-no-write-form',
    passed: homeText.includes('设计示例') && homeText.includes('方向 H-A') && homeText.includes('违反 AC-076')
  });
  await openTabAtViewport(send, 'editor-compare', 1280, 1080);
  const editorText = await evalInPage(send, 'document.body.innerText');
  report.checks.push({
    name: 'U1-05:editor-md-source-preview-and-conflict',
    passed: editorText.includes('@uiw/react-md-editor@4.1.3') && editorText.includes('CONFLICT_VERSION') && editorText.includes('newDraft')
  });
  await openTabAtViewport(send, 'question-compare', 1280, 1080);
  const qText = await evalInPage(send, 'document.body.innerText');
  report.checks.push({
    name: 'U1-04C:question-segmented-receipt-and-manual-fallback',
    passed: qText.includes('Q-20261024-002') && qText.includes('通路未就绪') && qText.includes('已回传(待ACK)')
  });
  await openTabAtViewport(send, 'rules-matrix', 1280, 1040);
  const rulesText = await evalInPage(send, 'document.body.innerText');
  report.checks.push({
    name: 'U1-03-06:state-dict-and-tool-capability-matrix',
    passed: rulesText.includes('独立验收通过') && rulesText.includes('2MiB') && rulesText.includes('下一阶段 (C03) / 当前未支持') && rulesText.includes('Google Antigravity')
  });
}

/**
 * 主入口：准备目录、执行 CDP 校验与截图、记录源文件哈希并输出 U1-ui-checks.json。
 * 输入：无；返回：Promise<void>。
 */
async function main() {
  fs.mkdirSync(outScreenDir, { recursive: true });
  fs.mkdirSync(mirrorScreenDir, { recursive: true });
  const sourceFiles = [
    'index.html',
    'u1-compare.css',
    'u1-compare-data.js',
    'u1-compare.js',
    'verify-u1.cjs'
  ];
  const sources = {};
  for (const name of sourceFiles) {
    sources[`design-draft/c02/u1-compare/${name}`] = statFileHash(path.join(u1Root, name));
  }
  let allUnder500 = sourceFiles.length <= 5;
  if (allUnder500) {
    for (const s of Object.values(sources)) {
      if (s.lines > 500) { allUnder500 = false; break; }
    }
  }
  const report = {
    stage: 'C02-UI-U1',
    collectedAt: new Date().toISOString(),
    nodeVersion: process.version,
    sources,
    checks: [
      {
        name: 'GOV-8.1:u1-compare-files-under-500-lines',
        passed: allUnder500
      }
    ],
    layouts: [],
    screenshots: [],
    errors: [],
    passed: false
  };
  const { send, shutdown } = await launchHeadlessEdge(report.errors);
  try {
    await runAllU1Checks(send, report);
    await runTextAssertions(send, report);
  } finally {
    shutdown();
  }
  let checksAllOk = report.errors.length === 0;
  if (checksAllOk) {
    for (const c of report.checks) {
      if (!c.passed) { checksAllOk = false; break; }
    }
  }
  report.passed = checksAllOk;
  const reportPath = path.join(deliveryDir, 'U1-ui-checks.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`U1 verification passed=${report.passed}, checks=${report.checks.length}, screenshots=${report.screenshots.length}`);
  process.exit(report.passed ? 0 : 1);
}

/** 捕获主流程异常并退出。 */
function handleMainError(err) {
  console.error(err);
  process.exitCode = 1;
}

main().catch(handleMainError);
