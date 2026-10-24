/**
 * C02 前端完整页面结构预览自测与取证脚本 (verify-structure-preview.cjs)
 * 遵照 STA-20261024-003 / STA-20261024-006 / STA-20261024-008 / STA-20261024-010 要求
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
  const filename = `S11-${name}.png`;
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

  // 3. 换一个项目后，折线图与树列表都换成该项目自己的内容，不留上一项目残留
  await evaluate(`switchProject('proj-beta'); setNodeTreeViewMode('linegraph');`);
  await check('Switched project (proj-beta) graph & list only show proj-beta content', `(()=>{
    const graphDots = [...document.querySelectorAll('.line-node-dot')].map(e => e.id);
    const graphOk = graphDots.length === 2 && graphDots.includes('line-dot-ECOMM-001') && graphDots.includes('line-dot-ECOMM-002');
    return { pass: graphOk, graphDots };
  })()`);

  await evaluate(`setNodeTreeViewMode('list')`);
  await check('Switched project (proj-beta) tree list clean', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const listOk = vpText.includes('Sprint 01: 基础购物车架构') && vpText.includes('设计购物车数据模型与接口规范') && !vpText.includes('第二周期 (C02') && !vpText.includes('制作 9+1 页面');
    return { pass: listOk };
  })()`);

  // 4. 切回 proj-alpha，验证 STA-20261024-010 原始事实记录表头「记录」、12px 行距、去掉 72px 固定高、4px 副行间距、右侧状态与操作同行垂直居中靠右间距 8px
  await evaluate(`switchProject('proj-alpha'); navigateTo('raw-records'); document.querySelector('#viewport-container').scrollTop = 0;`);
  await check('Raw records STA-010: header is 记录, 12px row padding, no 72px height, 4px sub-gap, right status+action inline 8px', `(()=>{
    const headers = [...document.querySelectorAll('.records-table thead th')].map(th => th.textContent.trim());
    const headerOk = JSON.stringify(headers) === JSON.stringify(['发生时间', '记录', '来源', '所属任务', '操作']);
    const firstTd = getComputedStyle(document.querySelector('.records-table tbody td'));
    const padOk = firstTd.paddingTop === '12px' && firstTd.paddingBottom === '12px';
    const primRect = document.querySelector('.records-table .record-primary').getBoundingClientRect();
    const no72Height = primRect.height < 40;
    const secStyle = getComputedStyle(document.querySelector('.records-table td.record-time .record-secondary'));
    const detStyle = getComputedStyle(document.querySelector('.records-table .record-details'));
    const subGapOk = secStyle.marginTop === '4px' && detStyle.marginTop === '4px';
    const groupEl = document.querySelector('.records-table .record-action-group');
    const groupStyle = getComputedStyle(groupEl);
    const statusRect = groupEl.querySelector('.record-status-inline').getBoundingClientRect();
    const btnRect = groupEl.querySelector('button').getBoundingClientRect();
    const sameRowOk = groupStyle.display === 'flex'
      && groupStyle.alignItems === 'center'
      && groupStyle.justifyContent === 'flex-end'
      && groupStyle.columnGap === '8px'
      && Math.abs((statusRect.top + statusRect.height / 2) - (btnRect.top + btnRect.height / 2)) <= 2
      && Math.round(btnRect.left - statusRect.right) === 8;
    const assignSec = document.querySelector('.records-table .record-assignment .record-secondary');
    return {
      pass: headerOk && padOk && no72Height && subGapOk && sameRowOk && !assignSec,
      headers,
      padTop: firstTd.paddingTop,
      padBottom: firstTd.paddingBottom,
      primaryHeight: Math.round(primRect.height),
      subMarginTop: secStyle.marginTop,
      inlineGap: Math.round(btnRect.left - statusRect.right),
      sameRowOk
    };
  })()`);

  await check('Raw records: 20 items shown first + 还有 5 项 + 更早的记录 · 6 条', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    const hasMore5 = vpText.includes('还有 5 项');
    const hasEarlier6 = vpText.includes('更早的记录 · 6 条');
    return { pass: rows === 20 && hasMore5 && hasEarlier6, rows, hasMore5, hasEarlier6 };
  })()`);

  await evaluate(`setRawRecordsTab('pending')`);
  await check('Raw records pending tab keeps 待核对 and 确认归属 inline with 8px gap', `(()=>{
    const groupEl = document.querySelector('.records-table .record-action-group');
    const statusEl = groupEl?.querySelector('.record-status-inline.pending');
    const btnEl = groupEl?.querySelector('button');
    if (!statusEl || !btnEl) return { pass: false };
    const statusRect = statusEl.getBoundingClientRect();
    const btnRect = btnEl.getBoundingClientRect();
    return {
      pass: statusEl.textContent.trim() === '待核对'
        && btnEl.textContent.trim() === '确认归属'
        && Math.abs((statusRect.top + statusRect.height / 2) - (btnRect.top + btnRect.height / 2)) <= 2
        && Math.round(btnRect.left - statusRect.right) === 8,
      inlineGap: Math.round(btnRect.left - statusRect.right)
    };
  })()`);

  await evaluate(`setRawRecordsTab('all'); loadMoreListChunk('raw-current');`);
  await check('Raw records after clicking 还有 5 项 shows all 25 current records', `(()=>{
    const rows = document.querySelectorAll('.records-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    return { pass: rows === 25 && !vpText.includes('还有 5 项') && vpText.includes('更早的记录 · 6 条'), rows };
  })()`);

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

  // 6. STA-20261024-011 消息与业务问答页收干净核验与截图 + 其余变长页面默认收起状态核验
  await load('questions', 1280);
  await check('Questions view STA-011: clean layout, collapsed 背景, 保存答复 button, 8 stages on 1 row, no demo words', `(()=>{
    const vp = document.querySelector('#viewport-container');
    const vpText = vp.innerText;
    const items = document.querySelectorAll('.plans-sidebar .plan-list-item').length;
    const titleBtns = document.querySelectorAll('.page-title-row button').length;
    const noLeaveBtns = titleBtns === 0 && !vpText.includes('查看关联节点') && !vpText.includes('在工序节点图中定位') && !vpText.includes('← 返回');
    const metaLine = document.querySelector('.question-meta-line')?.textContent.trim();
    const noChannelBadge = !vpText.includes('自动回传未验证');
    const bgDetails = document.querySelector('details.question-bg-details');
    const bgSummary = bgDetails?.querySelector('summary')?.textContent.trim();
    const bgCollapsedDefault = !!bgDetails && !bgDetails.open && bgSummary === '背景' && !document.querySelector('.sp-q-box');
    const secTitles = [...document.querySelectorAll('.plans-reader-pane .detail-section-title')].map(el => el.innerText.trim());
    const primaryBtns = [...document.querySelectorAll('.plans-reader-pane .btn-primary')].map(b => b.textContent.trim());
    const chips = [...document.querySelectorAll('.sp-trajectory-bar .sp-stage-chip')];
    const chipTops = new Set(chips.map(c => Math.round(c.getBoundingClientRect().top)));
    const stagesOneRow = chips.length === 8 && chipTops.size === 1 && !vpText.includes('当前阶段：');
    const forbidden = ['演示', '设计示例', '示例内存', '非真实运行数据', '恢复正常示例'];
    const hasForbidden = forbidden.some(w => vpText.includes(w));
    return {
      pass: items === 2 && vpText.includes('已答复 · 2 条') && noLeaveBtns && metaLine === '后端施工 · dsh · 节点 C01-BE-LINK-002' && noChannelBadge && bgCollapsedDefault && JSON.stringify(secTitles) === JSON.stringify(['答复', '进展']) && JSON.stringify(primaryBtns) === JSON.stringify(['保存答复']) && stagesOneRow && !hasForbidden,
      items,
      noLeaveBtns,
      metaLine,
      bgCollapsedDefault,
      secTitles,
      primaryBtns,
      stagesOneRow,
      hasForbidden
    };
  })()`);
  await capture('01-questions-clean-1280');

  await evaluate(`(()=>{const d = document.querySelector('details.question-bg-details'); if (d) d.open = true;})()`);
  await check('Questions view STA-011: expanding 背景 shows 4 short text lines without cards', `(()=>{
    const lines = [...document.querySelectorAll('.question-bg-lines > div')].map(d => d.textContent.trim());
    const noCards = document.querySelectorAll('.sp-q-box').length === 0;
    return { pass: lines.length === 4 && noCards && lines[0].startsWith('是什么：') && lines[3].startsWith('建议方案：'), count: lines.length, noCards };
  })()`);
  await capture('02-questions-bg-expanded-1280');

  await evaluate(`(()=>{const d = document.querySelector('details.question-bg-details'); if (d) d.open = false; AppState.questionBgOpen = false; submitQuestionAnswer('Q-20261024-002');})()`);
  await check('Questions view STA-011: clicking 保存答复 marks item answered, lands on 6. 已回传, and pops no modal', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const modalOpen = !!document.querySelector('#modal-container .modal-backdrop');
    const activeChip = document.querySelector('.sp-trajectory-bar .sp-stage-chip.active')?.textContent.trim();
    const pendingItems = document.querySelectorAll('.plans-sidebar .plan-list-item').length;
    return {
      pass: !modalOpen && activeChip === '6. 已回传' && pendingItems === 1 && vpText.includes('已答复 · 3 条') && !vpText.includes('演示'),
      modalOpen,
      activeChip,
      pendingItems
    };
  })()`);
  await capture('03-questions-after-save-1280');

  await evaluate(`setScenario('empty')`);
  await check('Questions view STA-011: empty state has no 恢复正常示例 or 演示 words', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const ok = vpText.includes('当前没有待处理的问题') && vpText.includes('返回工作台') && !vpText.includes('恢复正常示例') && !vpText.includes('演示');
    setScenario('normal');
    return { pass: ok };
  })()`);

  await load('artifacts', 1280);
  await check('Artifacts view: current cycle in front & 更早的成品 · 2 项 collapsed', `(()=>{
    const rows = document.querySelectorAll('.evidence-table tbody tr').length;
    const vpText = document.querySelector('#viewport-container').innerText;
    return { pass: rows === 2 && vpText.includes('更早的成品 · 2 项'), rows };
  })()`);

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
          width: window.innerWidth,
          page: '${page}',
          bodyOverflow: document.documentElement.scrollWidth > window.innerWidth,
          viewportOverflow: vp ? vp.scrollWidth > vp.clientWidth + 1 : false
        };
      })()`);
      report.layouts.push(layout);
    }
  }

  for (const width of [1280, 854, 640]) {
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
    fs.writeFileSync(path.join(delivery, 'S11-questions-clean-checks.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, layouts: report.layouts.length, screenshots: report.screenshots.length, errors: report.errors }, null, 2));
    if (send) { try { await send('Browser.close'); } catch {} }
    socket?.close();
    if (browser && !browser.killed) browser.kill();
    server?.close();
    process.exit(report.passed ? 0 : 1);
  }
}

main();
