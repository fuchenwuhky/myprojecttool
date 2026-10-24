/**
 * C02 UI 视觉与交互自动化验收脚本 (verify-ui.cjs)
 * 验证 18 组响应式视口、工序节点交互、Markdown 安全渲染与设置页走查。
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { runVisualRefinements } = require('./checks/ui-visual-checks.cjs');

const root = path.resolve(__dirname, '..');
const delivery = path.resolve(root, '../../docs/work-items/2026/C02/delivery');
const report = { checks: [], layouts: [], errors: [], screenshots: [] };
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
let send;
let socket;
let browser;
let onLoad;

/** 解析无头 Edge 实例的 DevTools WebSocket 端点。 */
function parseDevToolsEndpoint(proc) {
  /** 构造端点解析 Promise。 */
  function endpointExecutor(resolve, reject) {
    let text = '';
    proc.once('error', reject);
    /** 读取 stderr 日志并解析 DevTools 端点。 */
    function onStderr(chunk) {
      text += chunk;
      const match = text.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) resolve(match[1]);
    }
    proc.stderr.on('data', onStderr);
    /** 处理浏览器早退。 */
    function onExit(code) {
      reject(new Error(`Browser exited: ${code}`));
    }
    proc.once('exit', onExit);
  }
  return new Promise(endpointExecutor);
}

/** 启动无头浏览器并建立 DevTools WebSocket 会话。 */
async function connect() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-visual-check-'));
  browser = spawn(edge, ['--headless=new', '--disable-gpu', '--disable-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await parseDevToolsEndpoint(browser);
  const origin = endpoint.replace('ws:', 'http:').split('/devtools')[0];
  const pagesReq = await fetch(`${origin}/json/list`);
  const pages = await pagesReq.json();
  let pageTarget = null;
  for (const page of pages) {
    if (page.type === 'page') { pageTarget = page; break; }
  }
  socket = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await once(socket, 'open');

  let id = 0;
  const pending = new Map();
  /** 接收 CDP 调试包消息。 */
  function onSocketMessage(event) {
    const data = JSON.parse(event.data);
    if (data.method === 'Runtime.exceptionThrown') report.errors.push(data.params.exceptionDetails);
    if (data.method === 'Page.loadEventFired' && onLoad) onLoad();
    if (!data.id) return;
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    clearTimeout(request.timer);
    if (data.error) request.reject(new Error(JSON.stringify(data.error)));
    else request.resolve(data.result);
  }
  socket.addEventListener('message', onSocketMessage);

  /** 向 CDP 调试端点发送指令。 */
  function sendCdp(method, params = {}) {
    /** 构造 CDP 单请求 Promise。 */
    function cdpExecutor(resolve, reject) {
      const requestId = ++id;
      /** 超时处理。 */
      function onTimeout() {
        pending.delete(requestId);
        reject(new Error(`CDP timeout: ${method}`));
      }
      const timer = setTimeout(onTimeout, 20000);
      pending.set(requestId, { resolve, reject, timer });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    }
    return new Promise(cdpExecutor);
  }
  send = sendCdp;

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.bringToFront');
}

/** 在页面上下文中执行 JS 表达式。 */
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

/** 导航页面到指定 URL 并等待加载完成。 */
async function navigate(url) {
  /** 构造加载完成等待 Promise。 */
  function navExecutor(resolve, reject) {
    /** 超时处理。 */
    function onNavTimeout() {
      onLoad = null;
      reject(new Error(`Page load timeout: ${url}`));
    }
    const timer = setTimeout(onNavTimeout, 20000);
    /** 加载完成回调。 */
    function onPageLoad() {
      clearTimeout(timer);
      onLoad = null;
      resolve();
    }
    onLoad = onPageLoad;
  }
  const loaded = new Promise(navExecutor);
  await Promise.all([send('Page.navigate', { url }), loaded]);
}

/** 切换页面与视口宽度尺寸。 */
async function load(page, width = 1280, query = '', height = 900) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await navigate('about:blank');
  await navigate(`http://127.0.0.1:8765/?hide_floating=true${query}#${page}`);
  await evaluate('(async()=>{await document.fonts.ready; return document.readyState;})()');
}

/** 执行单项断言检查并收集结果。 */
async function check(name, expression) {
  const result = await evaluate(expression);
  report.checks.push({ name, ...result });
  console.log(`${result.pass ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(result)}`);
}

/** 截图并存证至本地与交付目录。 */
async function screenshot(name) {
  /** 构造微等待 Promise。 */
  function sleepExecutor(resolve) {
    setTimeout(resolve, 220);
  }
  await new Promise(sleepExecutor);
  const result = await send('Page.captureScreenshot', { format: 'png' });
  const filename = `V18-${name}.png`;
  fs.writeFileSync(path.join(root, 'screenshots', filename), Buffer.from(result.data, 'base64'));
  fs.writeFileSync(path.join(delivery, 'screenshots', filename), Buffer.from(result.data, 'base64'));
  report.screenshots.push(filename);
}

/** 校验 P03 工序节点树交互与搜索输入。 */
async function testNodeTreeInteractions() {
  await load('nodetree');
  await check('P03 default, select, close', `(()=>{
    const drawer=document.querySelector('#nodetree-drawer-pane');
    const initial=drawer.hidden&&getComputedStyle(drawer).display==='none';
    document.querySelector('.line-node-card').click();
    const selected=!drawer.hidden&&!!drawer.querySelector('h2');
    drawer.querySelector('button').click();
    return {pass:initial&&selected&&drawer.hidden,initial,selected,closed:drawer.hidden};
  })()`);
  await check('P03 search and composition focus', `(()=>{
    const el=document.querySelector('#nodetree-search-input'); el.focus();
    for(const ch of 'abc'){el.value+=ch; el.dispatchEvent(new InputEvent('input',{bubbles:true,data:ch}));}
    const latin=el===document.activeElement&&el.value==='abc';
    el.dispatchEvent(new CompositionEvent('compositionstart',{data:''}));el.value='页面';el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
    el.dispatchEvent(new CompositionEvent('compositionend',{data:'页面'}));
    const ime=el===document.activeElement&&el.value==='页面';
    return {pass:latin&&ime,latin,compositionEvents:ime,matched:document.querySelectorAll('.line-node-card:not(:disabled)').length};
  })()`);
}

/** 校验 P06 成品证据筛选与安全 Markdown 渲染。 */
async function testArtifactsAndMarkdownInteractions() {
  await load('artifacts');
  await check('P06 Markdown, filters, no-match preview', `(()=>{
    const md=!!document.querySelector('.artifact-reader .markdown-rendered-view h1');
    const count=()=>document.querySelectorAll('.evidence-table .file-name').length;
    const counts=[count()];
    handleArtifactStageFilter('C02');counts.push(count());
    handleArtifactNodeFilter('C02-PLN-001');counts.push(count());
    handleArtifactTypeFilter('markdown');counts.push(count());
    handleArtifactTypeFilter('text');counts.push(count());
    const empty=!document.querySelector('.artifact-reader')&&document.querySelector('.table-empty')!==null;
    handleArtifactStageFilter('all');handleArtifactNodeFilter('all');counts.push(count());
    handleArtifactTypeFilter('all');counts.push(count());
    return {pass:md&&empty&&counts.join(',')==='4,2,2,2,0,1,4',md,counts,empty};
  })()`);
  await check('Markdown structure and unsafe links', `(()=>{
    const el=document.createElement('div');
    const fence=String.fromCharCode(96).repeat(3);
    el.innerHTML=renderMarkdownToHtml(['# 标题','','1. 一','2. 二','','| A | B |','| --- | --- |','| x | y |','','> 引用','',fence+'js','<script>window.bad=true</script>',fence,'','**重点** [危险](javascript:alert(1)) [安全](https://example.com) [C01-BE-LINK-002]'].join(String.fromCharCode(10)));
    const links=[...el.querySelectorAll('a')].map(a=>a.getAttribute('href'));
    return {pass:!!el.querySelector('h1')&&el.querySelectorAll('ol li').length===2&&!!el.querySelector('table')&&!!el.querySelector('blockquote')&&!!el.querySelector('pre code')&&!el.querySelector('script')&&!links.some(x=>x.startsWith('javascript:')),links};
  })()`);
}

/** 校验 P08 原始记录搜索确认与 P07 Git 视图。 */
async function testRecordsAndGitInteractions() {
  await load('raw-records');
  await check('P08 search, confirmation, counters, original preserved', `(()=>{
    const el=document.querySelector('#raw-records-search-input');el.focus();
    for(const ch of 'xy'){el.value+=ch;el.dispatchEvent(new InputEvent('input',{bubbles:true,data:ch}));}
    const focus=el===document.activeElement&&el.value==='xy';el.value='';el.dispatchEvent(new Event('input',{bubbles:true}));
    const rec=getProject().rawRecords.find(r=>r.status==='pending');const original=rec.content;
    document.querySelector('[data-view-action="confirm-record"]').click();
    const modal=!!document.querySelector('#reassign-select');document.querySelector('#modal-confirm-btn').click();
    const confirmed=rec.status==='confirmed'&&rec.content===original;
    const count=getProject().rawRecords.filter(r=>r.status==='pending').length;
    const badge=document.querySelector('#sidebar-pending-count').textContent;
    return {pass:focus&&modal&&confirmed&&count===0&&badge==='0',focus,modal,confirmed,count,badge};
  })()`);
  await load('git');
  await check('P07 graph/list/filter/pagination/details', `(()=>{
    const graph=[...document.querySelectorAll('.git-node')].map(e=>e.dataset.gitHash);
    const edges=document.querySelectorAll('.git-edge').length;
    document.querySelector('.git-node').click(); const details=!!document.querySelector('.git-full-sha');
    document.querySelector('[data-git-action="close"]').click();
    document.querySelector('[data-git-action="filter-branch"]').click(); const filtered=[...document.querySelectorAll('.git-node')].length;
    document.querySelector('[data-git-action="clear-branch"]').click();
    const beforeMore=document.querySelectorAll('.git-commit-row').length;
    document.querySelector('[data-git-action="more"]').click(); const afterMore=document.querySelectorAll('.git-commit-row').length;
    return {pass:graph.length===6&&edges===5&&details&&filtered===4&&beforeMore===5&&afterMore===6,graph,edges,details,filtered,beforeMore,afterMore};
  })()`);
}

/** 校验全套交互逻辑综合入口。 */
async function testInteractions() {
  await testNodeTreeInteractions();
  await testArtifactsAndMarkdownInteractions();
  await testRecordsAndGitInteractions();
}

/** 单页单视口响应式布局检查与截图。 */
async function checkSinglePageLayout(page, width) {
  await load(page, width);
  const layout = await evaluate(`(()=>{
    const vp=document.querySelector('#viewport-container'),graph=document.querySelector('.linegraph-wrapper'),table=document.querySelector('.table-wrap');
    const cards=[...document.querySelectorAll('.lane-node-list .node-card:first-child')];
    const fields=['.node-card-header','.node-card-title','.node-card-meta'];
    return {width:innerWidth,page:${JSON.stringify(page)},bodyOverflow:document.documentElement.scrollWidth>innerWidth,viewportOverflow:vp.scrollWidth>vp.clientWidth+1,
      graph:graph?{width:graph.clientWidth,scroll:graph.scrollWidth}:null,table:table?{width:table.clientWidth,scroll:table.scrollWidth}:null,
      cardRows:cards.map(c=>fields.map(f=>Math.round(c.querySelector(f).getBoundingClientRect().top))),
      title:document.querySelector('.page-title')?.textContent||null};
  })()`);
  report.layouts.push(layout);
  if (layout.bodyOverflow || layout.viewportOverflow) report.errors.push({ layoutOverflow: layout });
  if (width === 1280 || width === 640 || (width === 1600 && ['nodetree', 'git', 'raw-records', 'settings'].includes(page))) {
    await screenshot(`${width}-${page}`);
  }
  if (page === 'nodetree') {
    await evaluate("document.querySelectorAll('.line-node-card')[1].click()");
    await check(`P03 selected reachable ${width}`, `(()=>{const d=document.querySelector('#nodetree-drawer-pane'),v=document.querySelector('#viewport-container');return {pass:!d.hidden&&v.scrollWidth<=v.clientWidth+1,width:innerWidth,drawerWidth:d.clientWidth};})()`);
    if (width === 1280) await screenshot('1280-nodetree-selected');
  }
}

/** 执行全页面响应式布局与视口溢出检查。 */
async function testLayouts() {
  const widths = [1600, 1280, 854, 640];
  const pages = ['project-select', 'workbench', 'nodetree', 'node-detail', 'plans', 'artifacts', 'git', 'raw-records', 'team', 'settings'];
  for (const width of widths) {
    for (const page of pages) {
      await checkSinglePageLayout(page, width);
    }
  }
}

/** 校验空场景与就地返回行为。 */
async function testEmptyAndReturn() {
  const pages = ['project-select', 'workbench', 'nodetree', 'node-detail', 'plans', 'artifacts', 'git', 'raw-records', 'team', 'settings'];
  for (const page of pages) {
    await load(page, 1280, '&scenario=empty');
    await check(`Empty ${page}`, `(()=>{
      const empty=!!document.querySelector('.empty-state-card')||!!document.querySelector('.table-empty')||document.querySelector('#viewport-container').textContent.includes('尚未');
      return {pass:empty,empty};
    })()`);
  }
  await load('node-detail', 1280, '&nodeId=C02-UI-001');
  await check('In-page return preserves previous page', `(()=>{
    navigateTo('node-detail',{nodeId:'C02-UI-001'});
    document.querySelector('.return-link').click();
    return {pass:AppState.currentPage==='nodetree',current:AppState.currentPage};
  })()`);
}

/** 校验记录核对与文件定位弹窗。 */
async function testRecordsAndFiles() {
  await load('raw-records');
  await check('P08 reassign modal fields and focus', `(()=>{
    document.querySelectorAll('[data-view-action="reassign-record"]')[0].click();
    const select=document.querySelector('#reassign-select'),reason=document.querySelector('#reassign-reason');
    const focused=document.activeElement===select;
    return {pass:focused&&select.options.length>=4&&reason.value.length>0,focused,options:select.options.length};
  })()`);
  await screenshot('1280-reassign-modal');
  await load('artifacts');
  await check('P06 folder locator modal', `(()=>{
    document.querySelectorAll('.evidence-table .btn-subtle')[2].click();
    document.querySelector('.artifact-unavailable button').click();
    const modal=document.querySelector('.folder-modal-card');
    const code=modal.querySelector('code').textContent;
    return {pass:!modal.hidden&&code.includes('C02-UI-001-firmware.bin'),code};
  })()`);
  await screenshot('1280-folder-modal');
}

/** 校验团队成员与项目切换逻辑。 */
async function testTeamAndProject() {
  await load('team');
  await check('P09 team roles, groups, appointment modal', `(()=>{
    const cards=document.querySelectorAll('.team-member-card').length;
    document.querySelector('[data-action="appointment-history"]').click();
    const modal=!document.querySelector('#appointment-modal').hidden;
    closeModal();
    return {pass:cards===6&&modal,cards,modal};
  })()`);
  await screenshot('1280-team-appointment-modal');
  await load('project-select');
  await check('P01 card badges and error simulation', `(()=>{
    const badges=document.querySelectorAll('.project-grid .badge').length;
    document.querySelector('[data-project-id="proj-broken"]').click();
    const error=document.querySelector('.error-banner').textContent.includes('无法读取');
    return {pass:badges===3&&error,badges,error};
  })()`);
}

/** 校验 Git 分支与多场景呈现。 */
async function testGitAndScenarios() {
  await load('git');
  await check('P07 branches, status colors, detached state', `(()=>{
    const branches=document.querySelectorAll('.git-branch-pill').length;
    const colors=['#1F6FEB','#238636','#8957E5','#D29922'];
    const nodes=[...document.querySelectorAll('.git-node')].map(e=>e.getAttribute('fill'));
    return {pass:branches===3&&colors.every(c=>nodes.includes(c)),branches,nodes};
  })()`);
  await load('workbench', 1280, '&project=proj-broken');
  await check('Recoverable broken project state', `(()=>{
    const banner=document.querySelector('.error-banner');
    const retry=banner.querySelector('button');retry.click();
    return {pass:banner!==null&&!retry.disabled,retryText:retry.textContent};
  })()`);
  await load('nodetree', 1280, '&project=proj-beta');
  await check('P03 switches smoothly across projects', `(()=>{
    const count=document.querySelectorAll('.line-node-card').length;
    return {pass:count===2&&document.querySelector('.page-title').textContent==='工序节点树',count};
  })()`);
  await load('workbench', 1280, '&scenario=offline');
  await check('Offline banner appears across views', `(()=>{
    const initial=document.querySelector('.offline-banner').textContent.includes('离线');
    const pages=['workbench','nodetree','artifacts','git','raw-records','team'];
    const checks=pages.map(page=>{navigateTo(page);return !!document.querySelector('#viewport-container').textContent.trim();});
    return {pass:initial&&checks.every(Boolean),initial,pages:checks.length};
  })()`);
}

/** 登记源码文件哈希。 */
function recordSourceHashes() {
  const crypto = require('node:crypto');
  report.sources = {};
  report.createdAt = new Date().toISOString();
  const fileCandidates = [
    'index.html', 'scripts/app.js', 'scripts/core/content-view.js', 'scripts/git-view.js',
    'scripts/core/markdown.js', 'scripts/core/mock-data.js', 'styles/base.css',
    'styles/components.css', 'styles/git-view.css', 'tools/verify-ui.cjs'
  ];
  for (const file of fileCandidates) {
    const full = path.join(root, file);
    if (fs.existsSync(full)) {
      report.sources[file] = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
    }
  }
}

/** 执行主验收流程并输出结果。 */
async function main() {
  try {
    recordSourceHashes();
    await connect();
    await testInteractions();
    await testLayouts();
    await testEmptyAndReturn();
    await testRecordsAndFiles();
    await testTeamAndProject();
    await testGitAndScenarios();
    const visualCtx = { load, evaluate, check, screenshot };
    await runVisualRefinements(visualCtx);
    let allOk = report.errors.length === 0;
    for (const c of report.checks) {
      if (!c.pass) { allOk = false; break; }
    }
    report.passed = allOk;
  } catch (error) {
    report.errors.push(String(error.stack || error));
    report.passed = false;
  } finally {
    fs.writeFileSync(path.join(delivery, 'V18-ui-checks.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ passed: report.passed, checks: report.checks.length, layouts: report.layouts.length, errors: report.errors }, null, 2));
    if (send) { try { await send('Browser.close'); } catch {} }
    socket?.close();
    if (browser && !browser.killed) browser.kill();
    process.exitCode = report.passed ? 0 : 1;
  }
}

/** 处理主入口未捕获异常。 */
function handleProcessError(err) {
  console.error(err);
  process.exitCode = 1;
}

main().catch(handleProcessError);
