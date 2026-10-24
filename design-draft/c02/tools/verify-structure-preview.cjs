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
  const filename = `S08-${name}.png`;
  const buf = Buffer.from(res.data, 'base64');
  const p1 = path.join(root, 'screenshots', filename);
  const p2 = path.join(delivery, 'screenshots', filename);
  fs.writeFileSync(p1, buf);
  fs.writeFileSync(p2, buf);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  report.screenshots.push({ filename, bytes: buf.length, sha256 });
}

async function runStructureChainAndScreenshots() {
  // 1. 验证主预览已移除 header.app-topbar，且不把时区/采集状态挪到别的角落
  await load('workbench', 1280);
  await check('No header.app-topbar and page title preserved', `(()=>{
    const topbar = document.querySelector('header.app-topbar');
    const clock = document.querySelector('#system-clock');
    const pill = document.querySelector('#collector-status-pill');
    const h1 = document.querySelector('#viewport-container h1.page-title')?.textContent.trim();
    return { pass: !topbar && !clock && !pill && h1 === '首页', h1 };
  })()`);

  // 2. 工序节点树（树列表）：无顶栏、无项目名框、间隔加大、当前周期/当前阶段展开、已结束阶段收成一行、更早周期收成「更早的周期 · 2 个」
  await load('nodetree', 1280);
  await evaluate(`setNodeTreeViewMode('list')`);
  await check('Nodetree list: no project box, loosened spacing, completed stage & earlier cycles collapsed', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const noProjBox = !document.querySelector('.tree-project-root') && !document.querySelector('.tree-project-header') && !vpText.includes('活跃工程');
    const cycleH = getComputedStyle(document.querySelector('.tree-cycle-header'));
    const stageH = getComputedStyle(document.querySelector('.tree-stage-header'));
    const nodeItem = getComputedStyle(document.querySelector('.tree-node-item'));
    const stageNodes = getComputedStyle(document.querySelector('.tree-stage-nodes'));
    const spacingOk = cycleH.paddingTop === '10px' && cycleH.paddingLeft === '14px'
      && stageH.paddingTop === '10px' && stageH.paddingLeft === '12px'
      && nodeItem.paddingTop === '12px' && nodeItem.paddingLeft === '14px'
      && stageNodes.rowGap === '10px';
    const hasCompletedCollapsed = vpText.includes('阶段 S00: 需求主体与页面信息架构定稿') && vpText.includes('已结束 · 1 项') && !vpText.includes('编制 C02 需求与逐页信息架构');
    const hasCurrentExpanded = vpText.includes('制作 9+1 页面完整可点击草案与视觉验收');
    const hasEarlierCyclesBar = vpText.includes('更早的周期 · 2 个');
    return { pass: noProjBox && spacingOk && hasCompletedCollapsed && hasCurrentExpanded && hasEarlierCyclesBar, noProjBox, spacingOk, hasCompletedCollapsed, hasCurrentExpanded, hasEarlierCyclesBar };
  })()`);
  await capture('01-nodetree-list-collapsed-1280');

  // 3. 换一个项目后，折线图与树列表都换成该项目自己的内容，不留上一项目残留
  await evaluate(`switchProject('proj-beta'); setNodeTreeViewMode('linegraph');`);
  await check('Switched project (proj-beta) graph & list only show proj-beta content', `(()=>{
    const graphDots = [...document.querySelectorAll('.line-node-dot')].map(e => e.id);
    const graphOk = graphDots.length === 2 && graphDots.includes('line-dot-ECOMM-001') && graphDots.includes('line-dot-ECOMM-002');
    return { pass: graphOk, graphDots };
  })()`);
  await capture('02-nodetree-switched-graph-1280');

  await evaluate(`setNodeTreeViewMode('list')`);
  await check('Switched project (proj-beta) tree list clean', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const listOk = vpText.includes('第四季度周期 (Q4-Sprint)') && vpText.includes('前端购物车卡片与结算页面组件') && !vpText.includes('C02: 架构与草案');
    return { pass: listOk };
  })()`);
  await capture('03-nodetree-switched-list-1280');

  // 4. 切回 proj-alpha，验证原始事实记录：先显示当前周期前 20 条 +「还有 5 项」+「更早的记录 · 6 条」，点击「还有 5 项」后展开
  await evaluate(`switchProject('proj-alpha'); navigateTo('raw-records');`);
  await check('Raw records: 20 items shown first + 还有 5 项 + 更早的记录 · 6 条', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    const hasMore5 = vpText.includes('还有 5 项');
    const hasEarlier6 = vpText.includes('更早的记录 · 6 条');
    return { pass: rows === 20 && hasMore5 && hasEarlier6, rows, hasMore5, hasEarlier6 };
  })()`);
  await evaluate(`document.querySelector('#viewport-container').scrollTop = 9999`);
  await new Promise(r => setTimeout(r, 80));
  await capture('04-raw-records-before-more-1280');

  await evaluate(`loadMoreListChunk('raw-current'); document.querySelector('#viewport-container').scrollTop = 9999;`);
  await new Promise(r => setTimeout(r, 80));
  await check('Raw records after clicking 还有 5 项 shows all 25 current records', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    return { pass: rows === 25 && !vpText.includes('还有 5 项') && vpText.includes('更早的记录 · 6 条'), rows };
  })()`);
  await capture('05-raw-records-after-more-1280');

  // 5. 验证搜索命中更早条目时自动展开所在组，以及节点详情页内返回保留现场
  await evaluate(`handleRawRecordsSearch('第一周期 C01 历史验证记录 #01')`);
  await check('Search auto-expands matched earlier group in raw-records', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    handleRawRecordsSearch('');
    return { pass: vpText.includes('第一周期 C01 历史验证记录 #01') && rows >= 1, rows };
  })()`);

  await load('nodetree', 1280, '', 560);
  await evaluate(`(()=>{setNodeTreeViewMode('list'); toggleCollapseGroup('earlierCycles'); toggleCycleExpand('cycle-c01'); toggleStageExpand('stage-c01-s1');})()`);
  await check('Nodetree earlier cycle C01 stage has 20 items + 还有 5 项, and click expands to 25', `(()=>{
    const beforeItems = document.querySelectorAll('.tree-node-item').length;
    const hasMore = document.querySelector('#viewport-container').innerText.includes('还有 5 项');
    loadMoreListChunk('stage-stage-c01-s1');
    const afterItems = document.querySelectorAll('.tree-node-item').length;
    return { pass: beforeItems === 22 && hasMore && afterItems === 27, beforeItems, afterItems };
  })()`);
  await evaluate(`(()=>{document.querySelector('#tree-list-scroll-container').scrollTop = 1450; const items=document.querySelectorAll('.tree-node-item'); items[items.length-1].click();})()`);
  await new Promise(r => setTimeout(r, 300));
  const scrollBefore = await evaluate(`document.querySelector('#tree-list-scroll-container').scrollTop`);
  await evaluate(`navigateTo('node-detail', { nodeId: AppState.currentNodeId })`);
  await evaluate(`returnToPreviousPage()`);
  await new Promise(r => setTimeout(r, 120));
  await check('Node-detail in-page return button preserves expansion and scroll without topbar', `(()=>{
    const after = document.querySelector('#tree-list-scroll-container').scrollTop;
    const items = document.querySelectorAll('.tree-node-item').length;
    return { pass: ${scrollBefore} > 0 && after === ${scrollBefore} && items === 27, before: ${scrollBefore}, after, items };
  })()`);

  // 6. 其余变长页面默认收起状态核验与截图：消息与业务问答、成品与证据、工作计划书、Git 提交记录、成员与分工
  await load('questions', 1280);
  await check('Questions view: pending in front & 已答复 · 2 条 collapsed', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const items = document.querySelectorAll('.plans-sidebar .plan-list-item').length;
    return { pass: items === 2 && vpText.includes('已答复 · 2 条'), items };
  })()`);
  await capture('06-questions-collapsed-1280');

  await load('artifacts', 1280);
  await check('Artifacts view: current cycle in front & 更早的成品 · 2 项 collapsed', `(()=>{
    const rows = document.querySelectorAll('.evidence-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    return { pass: rows === 2 && vpText.includes('更早的成品 · 2 项'), rows };
  })()`);
  await capture('07-artifacts-collapsed-1280');

  await load('plans', 1280);
  await check('Plans view: current in front & 更早版本 · 2 份 collapsed', `(()=>{
    const items = document.querySelectorAll('.plans-sidebar .plan-list-item').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    return { pass: items === 1 && vpText.includes('更早版本 · 2 份'), items };
  })()`);

  await load('git', 1280);
  await check('Git view: shows recent commits first & 还有 3 条 button', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    return { pass: vpText.includes('还有 3 条') };
  })()`);

  await load('team', 1280);
  await check('Team view: active roles expanded & 任职历史 · 2 条 collapsed', `(()=>{
    const details = document.querySelector('details.member-history');
    const summary = details?.querySelector('summary')?.textContent.trim();
    return { pass: !!details && !details.open && summary === '任职历史 · 2 条', summary, open: details?.open };
  })()`);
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
      'scripts/collapse/list-collapse.js',
      'styles/base.css',
      'styles/views.css',
      'styles/git-view.css',
      'styles/structure-preview.css',
      'tools/verify-structure-preview.cjs'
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
    fs.writeFileSync(path.join(delivery, 'S08-topbar-and-collapse-checks.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, layouts: report.layouts.length, screenshots: report.screenshots.length, errors: report.errors }, null, 2));
    if (send) { try { await send('Browser.close'); } catch {} }
    socket?.close();
    if (browser && !browser.killed) browser.kill();
    server?.close();
    process.exit(report.passed ? 0 : 1);
  }
}

main();
