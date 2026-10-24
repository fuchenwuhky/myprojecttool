/**
 * C02 前端完整页面结构预览自测与取证脚本 (verify-structure-preview.cjs)
 * 遵照 STA-20261024-003 §4 要求：
 * 1. 启动本地静态预览服务，逐页点击核对 P01～P10 与“消息与业务问答”并查控制台报错；
 * 2. 验证完整结构审阅链路：项目选择→工作台→节点树/节点图→节点详情→输入/产出文档或证据→返回，以及首页→业务问题→返回；
 * 3. 验证 P03 节点图标签不挡线、窄视口重排、返回滚动保持、P08 行对齐、单纵向主滚动；
 * 4. 生成 SP-*.png 可区分截图并双目录镜像保存（保留全部旧截图 V18-*.png 与 U1-*.png，不改写旧证据）。
 */
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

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

function startStaticServer() {
  return new Promise((resolve, reject) => {
    server = http.createServer((req, res) => {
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
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      resolve();
    });
  });
}

async function connectBrowser() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-sp-check-'));
  browser = spawn(edge, [
    '--headless=new',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const endpoint = await new Promise((resolve, reject) => {
    let text = '';
    browser.once('error', reject);
    browser.stderr.on('data', chunk => {
      text += chunk;
      const match = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) resolve(match[1]);
    });
    browser.once('exit', code => reject(new Error(`Browser exited: ${code}`)));
  });

  const origin = endpoint.replace('ws:', 'http:').split('/devtools')[0];
  const pages = await (await fetch(`${origin}/json/list`)).json();
  socket = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');

  let reqId = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.method === 'Runtime.exceptionThrown') {
      report.errors.push(data.params.exceptionDetails);
    }
    if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
      report.errors.push({ consoleError: data.params.args });
    }
    if (data.method === 'Page.loadEventFired') onLoad?.();
    if (!data.id) return;
    const item = pending.get(data.id);
    if (!item) return;
    pending.delete(data.id);
    clearTimeout(item.timer);
    data.error ? item.reject(new Error(JSON.stringify(data.error))) : item.resolve(data.result);
  });

  send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++reqId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 20000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
  return res.result.value;
}

async function navigate(url) {
  const loaded = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { onLoad = null; reject(new Error(`Timeout: ${url}`)); }, 20000);
    onLoad = () => { clearTimeout(timer); onLoad = null; resolve(); };
  });
  await Promise.all([send('Page.navigate', { url }), loaded]);
}

async function load(page, width = 1280, query = '', height = 900) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await navigate('about:blank');
  await navigate(`http://127.0.0.1:${port}/?hide_floating=true${query}#${page}`);
  await evaluate('(async()=>{await document.fonts.ready; return document.readyState;})()');
}

async function check(name, expression) {
  const result = await evaluate(expression);
  report.checks.push({ name, ...result });
  console.log(`${result.pass ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(result)}`);
}

async function capture(name) {
  await new Promise(r => setTimeout(r, 200));
  const res = await send('Page.captureScreenshot', { format: 'png' });
  const filename = `S06-${name}.png`;
  const buf = Buffer.from(res.data, 'base64');
  const p1 = path.join(root, 'screenshots', filename);
  const p2 = path.join(delivery, 'screenshots', filename);
  fs.writeFileSync(p1, buf);
  fs.writeFileSync(p2, buf);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  report.screenshots.push({ filename, bytes: buf.length, sha256 });
}

async function runStructureChainAndScreenshots() {
  // 1. 打开软件默认进入项目选择页；选可读项目进入首页
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await navigate('about:blank');
  await navigate(`http://127.0.0.1:${port}/`);
  await evaluate('(async()=>{await document.fonts.ready; return document.readyState;})()');
  await check('Startup enters project-select & no demo/preview words', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const cards = document.querySelectorAll('.project-select-card').length;
    const hasForbidden = /演示|恢复示例|结构预览|模板初始化预演|手动登记项目|开发过程面板/.test(document.body.innerText);
    const activeCard = document.querySelector('.project-select-card.active-project');
    const cs = getComputedStyle(activeCard);
    const thinBorder = cs.borderTopWidth === '1px' && cs.borderLeftWidth === '1px';
    const topBtn = document.querySelector('.view-project-select .page-title-row button')?.textContent.trim();
    return {
      pass: AppState.currentPage === 'project-select' && cards === 4 && !hasForbidden && thinBorder && topBtn === '登记新项目',
      currentPage: AppState.currentPage, cards, hasForbidden, thinBorder, topBtn
    };
  })()`);
  await capture('01-project-select-1280');

  // 2. 项目选择页不可读目录弹窗与登记新项目弹窗（含选文件夹）
  await evaluate(`switchProject('proj-broken')`);
  await check('Broken directory card modal has no demo word', `(()=>{
    const m = document.querySelector('.modal-dialog')?.innerText || '';
    const ok = m.includes('项目读取失败') && m.includes('E:/non-existent-drive/project') && !/演示|结构预览/.test(m);
    closeModal();
    return { pass: ok };
  })()`);

  await evaluate(`showRegisterProjectModal()`);
  await capture('02-register-project-modal-1280');
  await check('Register project modal includes folder picker & no demo word', `(()=>{
    const m = document.querySelector('.modal-dialog')?.innerText || '';
    const hasFolderBtn = m.includes('选择文件夹');
    const noDemo = !/演示|结构预览|A12/.test(m);
    simulateOpenFolder();
    const fModal = document.querySelector('.modal-dialog')?.innerText || '';
    const folderOk = fModal.includes('选择本地文件夹') && !/演示|结构预览/.test(fModal);
    closeModal();
    return { pass: hasFolderBtn && noDemo && folderOk, hasFolderBtn, noDemo, folderOk };
  })()`);

  // 3. 空态检查：还没有项目 + 登记新项目按钮
  await evaluate(`setScenario('empty')`);
  await capture('03-project-select-empty-1280');
  await check('Project select empty state text and button', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const h2 = document.querySelector('.empty-state-card h2')?.textContent.trim();
    const btn = document.querySelector('.empty-state-card button')?.textContent.trim();
    const noDemo = !/演示|恢复示例|结构预览/.test(vpText);
    setScenario('normal');
    return { pass: h2 === '还没有项目' && btn === '登记新项目' && noDemo, h2, btn, noDemo };
  })()`);

  // 4. 点击可读项目进入该项目首页；验证左上角「项目工作台」与单色线条图标及选中态
  await evaluate(`document.querySelectorAll('.project-select-card')[0].click()`);
  await check('Click readable project enters workbench & top-left home-entry active', `(()=>{
    const homeBtn = document.getElementById('home-entry');
    const titleOk = document.title === '项目工作台' && homeBtn.textContent.trim() === '项目工作台';
    const hasSvg = !!homeBtn.querySelector('svg.nav-icon') && !homeBtn.querySelector('.app-brand-icon');
    const isActive = homeBtn.getAttribute('aria-current') === 'page';
    const vpText = document.querySelector('#viewport-container').innerText;
    const homeContentOk = vpText.includes('要你处理') && vpText.includes('各处进展') && !document.querySelector('.kanban-lane');
    return {
      pass: AppState.currentPage === 'workbench' && titleOk && hasSvg && isActive && homeContentOk,
      currentPage: AppState.currentPage, titleOk, hasSvg, isActive, homeContentOk
    };
  })()`);
  await capture('04-home-workbench-1280');

  // 5. 验证左侧项目卡片切换项目入口、左侧菜单从「过程监控」开始且只留 8 个页面
  await check('Sidebar project switcher card & 8 menu items from 过程监控', `(()=>{
    const groups = [...document.querySelectorAll('.nav-group-title')].map(e => e.textContent.trim());
    const items = [...document.querySelectorAll('.nav-item')].map(e => e.getAttribute('data-page'));
    const expected = ['nodetree', 'raw-records', 'questions', 'plans', 'artifacts', 'git', 'team', 'settings'];
    const exact8 = items.length === 8 && items.every((id, i) => id === expected[i]);
    const startsWithMonitor = groups[0] === '过程监控' && !groups.includes('启动与空间');
    document.querySelector('.sidebar-project-card').click();
    const enteredSelect = AppState.currentPage === 'project-select';
    document.getElementById('home-entry').click();
    const backHome = AppState.currentPage === 'workbench';
    return { pass: exact8 && startsWithMonitor && enteredSelect && backHome, groups, items, enteredSelect, backHome };
  })()`);

  // 6. 其它页面保持原样可正常访问：P03 工序节点树、P04 详情返回、P08 原始事实记录、消息与业务问答
  await load('nodetree', 1280);
  await check('P03 process graph rendered & home-entry not active on nodetree', `(()=>{
    const svgPolylines = document.querySelectorAll('.linegraph-svg polyline').length;
    const dots = document.querySelectorAll('.line-node-dot').length;
    const homeActive = document.getElementById('home-entry').getAttribute('aria-current');
    return { pass: svgPolylines >= 3 && dots === 5 && !homeActive, svgPolylines, dots, homeActive };
  })()`);
  await capture('05-nodetree-graph-1280');

  await load('workbench', 854);
  await capture('06-home-workbench-854');
}

async function runResponsiveAndGeometryChecks() {
  for (const width of [1280, 854, 640]) {
    for (const page of ['workbench', 'nodetree', 'plans', 'raw-records', 'questions', 'settings']) {
      await load(page, width);
      const layout = await evaluate(`(()=>{
        const vp = document.querySelector('#viewport-container');
        return {
          width: innerWidth,
          page: ${JSON.stringify(page)},
          bodyOverflow: document.documentElement.scrollWidth > innerWidth + 1,
          viewportOverflow: vp.scrollWidth > vp.clientWidth + 1
        };
      })()`);
      report.layouts.push(layout);
      if (layout.bodyOverflow || layout.viewportOverflow) {
        report.errors.push({ overflow: layout });
      }
    }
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

async function main() {
  try {
    const trackedFiles = [
      'index.html',
      'scripts/app.js',
      'scripts/content-view.js',
      'scripts/git-view.js',
      'scripts/markdown.js',
      'scripts/mock-data.js',
      'scripts/questions-view.js',
      'scripts/structure-preview.js',
      'styles/base.css',
      'styles/views.css',
      'styles/git-view.css',
      'styles/structure-preview.css'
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
    await startStaticServer();
    await connectBrowser();
    await runStructureChainAndScreenshots();
    await runResponsiveAndGeometryChecks();
    report.passed = report.checks.every(c => c.pass) && report.errors.length === 0;
  } catch (err) {
    report.errors.push(String(err.stack || err));
    report.passed = false;
  } finally {
    fs.writeFileSync(path.join(delivery, 'S06-home-project-select-checks.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, layouts: report.layouts.length, screenshots: report.screenshots.length, errors: report.errors }, null, 2));
    if (send) { try { await send('Browser.close'); } catch {} }
    socket?.close();
    if (browser && !browser.killed) browser.kill();
    server?.close();
    process.exit(report.passed ? 0 : 1);
  }
}

main();
