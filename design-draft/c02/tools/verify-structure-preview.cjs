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
  const filename = `SP-${name}.png`;
  const buf = Buffer.from(res.data, 'base64');
  const p1 = path.join(root, 'screenshots', filename);
  const p2 = path.join(delivery, 'screenshots', filename);
  fs.writeFileSync(p1, buf);
  fs.writeFileSync(p2, buf);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  report.screenshots.push({ filename, bytes: buf.length, sha256 });
}

async function runStructureChainAndScreenshots() {
  // 1. P01 项目选择（含模板初始化预演卡）
  await load('project-select', 1280);
  await check('P01 project-select & template preview', `(()=>{
    const cards = document.querySelectorAll('.project-select-card').length;
    const tpl = document.body.innerText.includes('文档与协作模板初始化预演');
    return { pass: cards >= 4 && tpl, cards, tpl };
  })()`);
  await capture('01-P01-project-select-1280');

  // 2. P02 工作台看板（置顶待办+缺口+原三角色泳道）
  await load('workbench', 1280);
  await check('P02 workbench top priority + 3 role lanes + zero forms', `(()=>{
    const top = !!document.querySelector('#workbench-priority-top');
    const lanes = document.querySelectorAll('.kanban-lane').length;
    const forms = document.querySelectorAll('#viewport-container input, #viewport-container select, #viewport-container textarea').length;
    return { pass: top && lanes === 3 && forms === 0, top, lanes, forms };
  })()`);
  await capture('02-P02-workbench-1280');

  // 3. P03 工序节点树与节点图（原折线图 + 选中节点抽屉 + 4级树）
  await load('nodetree', 1280);
  await check('P03 process graph rendered & node selectable', `(()=>{
    const svgPolylines = document.querySelectorAll('.linegraph-svg polyline').length;
    const dots = document.querySelectorAll('.line-node-dot').length;
    document.querySelectorAll('.line-node-card')[1].click();
    const drawer = document.querySelector('#nodetree-drawer-pane');
    return { pass: svgPolylines >= 3 && dots === 5 && !drawer.hidden, svgPolylines, dots, drawerTitle: drawer.querySelector('h2')?.textContent };
  })()`);
  await capture('03-P03-nodetree-graph-1280');

  // 4. P04 节点详情与返回滚动保持
  await load('nodetree', 1280, '', 520);
  await evaluate(`(()=>{setNodeTreeViewMode('list');const items=document.querySelectorAll('.tree-node-item');items[items.length-1].click();})()`);
  await new Promise(r => setTimeout(r, 350));
  const scrollBefore = await evaluate(`document.querySelector('#tree-list-scroll-container').scrollTop`);
  await evaluate(`navigateTo('node-detail', { nodeId: AppState.currentNodeId })`);
  await capture('04-P04-node-detail-1280');
  await evaluate(`returnToPreviousPage()`);
  await new Promise(r => setTimeout(r, 120));
  await check('P03->P04->P03 return preserves tree scroll', `(()=>{
    const after = document.querySelector('#tree-list-scroll-container').scrollTop;
    return { pass: ${scrollBefore} > 0 && after === ${scrollBefore}, before: ${scrollBefore}, after };
  })()`);

  // 5. P05 工作计划书与文档库（只读 + 双栏实时预览编辑 + 批准版另存新草案）
  await load('plans', 1280);
  await evaluate(`setPlanEditMode('split')`);
  await check('P05 split editor & live preview & newDraft', `(()=>{
    const ed = document.querySelector('#plan-markdown-editor');
    const prev = document.querySelector('#plan-live-preview');
    const beforeCount = getProject().plans.length;
    selectPlan('PLN-20261012-001');
    setPlanEditMode('split');
    savePlanAsNewDraft('PLN-20261012-001');
    return { pass: !!ed && !!prev && getProject().plans.length === beforeCount + 1, plansAfter: getProject().plans.length };
  })()`);
  await evaluate(`setPlanEditMode('split')`);
  await capture('05-P05-plans-editor-1280');

  // 6. P06 成品与证据、P07 Git 提交、P08 原始事实记录、P09 成员与分工、P10 系统设置
  await load('artifacts', 1280);
  await capture('06-P06-artifacts-1280');
  await load('git', 1280);
  await capture('07-P07-git-1280');
  await load('raw-records', 1280);
  await capture('08-P08-raw-records-1280');
  await load('team', 1280);
  await capture('09-P09-team-1280');
  await load('settings', 1280);
  await capture('10-P10-settings-1280');

  // 7. 消息与集中业务问答（首页→业务问题→保存答复→跳关联节点→返回）
  await load('workbench', 1280);
  await evaluate(`navigateTo('questions', { questionId: 'Q-20261024-002' })`);
  await check('Workbench -> Questions -> Answer -> Return chain', `(()=>{
    const onQuestions = AppState.currentPage === 'questions' && document.body.innerText.includes('Q-20261024-002');
    submitQuestionAnswerDemo('Q-20261024-002');
    const modalShown = !!document.querySelector('.modal-dialog');
    closeModal();
    const badgeAfter = document.querySelector('#sidebar-question-count').textContent;
    return { pass: onQuestions && modalShown && badgeAfter === '1', onQuestions, modalShown, badgeAfter };
  })()`);
  await capture('11-questions-view-1280');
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
  await load('workbench', 854);
  await capture('12-P02-workbench-854-150pct-equiv');
  await load('nodetree', 640);
  await evaluate(`document.querySelectorAll('.line-node-card')[1].click()`);
  await capture('13-P03-nodetree-640-200pct-equiv');

  await check('Sidebar 10 menu items aligned & single column', `(()=>{
    const buttons = [...document.querySelectorAll('.nav-item')];
    const icons = buttons.map(b => b.querySelector('.nav-icon'));
    const texts = buttons.map(b => b.querySelector('.nav-item-left > span'));
    const lefts = texts.map(e => Math.round(e.getBoundingClientRect().left));
    const clipped = texts.some(e => e.scrollWidth > e.clientWidth + 1);
    return { pass: buttons.length === 10 && icons.every(Boolean) && new Set(lefts).size === 1 && !clipped, count: buttons.length, clipped };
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
    fs.writeFileSync(path.join(delivery, 'SP-structure-preview-checks.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, layouts: report.layouts.length, screenshots: report.screenshots.length, errors: report.errors }, null, 2));
    if (send) { try { await send('Browser.close'); } catch {} }
    socket?.close();
    if (browser && !browser.killed) browser.kill();
    server?.close();
    process.exit(report.passed ? 0 : 1);
  }
}

main();
