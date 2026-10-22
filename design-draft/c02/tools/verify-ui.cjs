const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

const root = path.resolve(__dirname, '..');
const delivery = path.resolve(root, '../../docs/work-items/2026/C02/delivery');
const report = { checks: [], layouts: [], errors: [], screenshots: [] };
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
let send;
let socket;
let browser;
let onLoad;

async function connect() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'c02-visual-check-'));
  browser = spawn(edge, ['--headless=new', '--disable-gpu', '--disable-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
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
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await once(socket, 'open');
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.method === 'Runtime.exceptionThrown') report.errors.push(data.params.exceptionDetails);
    if (data.method === 'Page.loadEventFired') onLoad?.();
    if (!data.id) return;
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    clearTimeout(request.timer);
    data.error ? request.reject(new Error(JSON.stringify(data.error))) : request.resolve(data.result);
  });
  send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => { pending.delete(requestId); reject(new Error(`CDP timeout: ${method}`)); }, 20000);
    pending.set(requestId, { resolve, reject, timer });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.bringToFront');
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

async function navigate(url) {
  const loaded = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { onLoad = null; reject(new Error(`Page load timeout: ${url}`)); }, 20000);
    onLoad = () => { clearTimeout(timer); onLoad = null; resolve(); };
  });
  await Promise.all([send('Page.navigate', { url }), loaded]);
}

async function load(page, width = 1280, query = '', height = 900) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await navigate('about:blank');
  await navigate(`http://127.0.0.1:8765/?hide_floating=true${query}#${page}`);
  await evaluate('(async()=>{await document.fonts.ready; return document.readyState;})()');
}

async function check(name, expression) {
  const result = await evaluate(expression);
  report.checks.push({ name, ...result });
  console.log(`${result.pass ? 'PASS' : 'FAIL'} ${name}: ${JSON.stringify(result)}`);
}

async function screenshot(name) {
  await new Promise(resolve => setTimeout(resolve, 220));
  const result = await send('Page.captureScreenshot', { format: 'png' });
  const filename = `V17-${name}.png`;
  fs.writeFileSync(path.join(root, 'screenshots', filename), Buffer.from(result.data, 'base64'));
  fs.writeFileSync(path.join(delivery, 'screenshots', filename), Buffer.from(result.data, 'base64'));
  report.screenshots.push(filename);
}

async function testInteractions() {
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
    document.querySelector('[data-git-action="list"]').click();
    const list=[...document.querySelectorAll('.git-time-list [data-git-hash]')].map(e=>e.dataset.gitHash);
    document.querySelector('[data-git-action="more"]').click();
    const loaded=document.querySelectorAll('.git-time-list li').length;
    handleGitBranchChange('backend/C01');const branch=getGitViewData();
    const filtered=branch.visible.every(c=>c.branch==='backend/C01');
    return {pass:edges>0&&details&&JSON.stringify(graph)===JSON.stringify(list)&&loaded>list.length&&filtered,edges,details,same:JSON.stringify(graph)===JSON.stringify(list),loaded,filtered};
  })()`);
  await load('team',1280,'&scenario=no_permission');
  await check('Readonly team and records', `(()=>{
    const team=[...document.querySelectorAll('[data-view-action="end-member"]')].every(b=>b.disabled);
    navigateTo('raw-records');const before=JSON.stringify(getProject().rawRecords);confirmRecordAssignment('REC-20261021-01');markRecordAsPending('REC-20261021-01');
    const records=[...document.querySelectorAll('[data-view-action="confirm-record"],[data-view-action="reassign-record"],[data-view-action="mark-pending"]')].every(b=>b.disabled);
    return {pass:team&&records&&before===JSON.stringify(getProject().rawRecords),team,records};
  })()`);
  await load('nodetree');
  await check('Project switching resets selections', `(()=>{
    document.querySelector('.line-node-card').click();AppState.gitSelectedHash='demo';AppState.rawRecordsSearch='demo';switchProject('proj-beta');navigateTo('nodetree');
    const reset=AppState.nodeTreeSelectedId===null&&AppState.gitSelectedHash===null&&AppState.rawRecordsSearch==='';
    return {pass:reset&&document.querySelectorAll('.line-node-card').length===getProject().nodes.length,reset,project:getProject().id};
  })()`);
}

async function testLayouts() {
  for (const width of [1600,1280,854,640]) {
    for (const page of ['workbench','nodetree','artifacts','git','raw-records','team']) {
      await load(page,width);
      const layout=await evaluate(`(()=>{
        const vp=document.querySelector('#viewport-container');
        const graph=document.querySelector('.linegraph-container');
        const table=document.querySelector('.records-table-wrap,.evidence-table-wrap');
        const cards=[...document.querySelectorAll('.lane-node-list .node-card:first-child')];
        const fields=['.node-card-header','.node-card-title','.node-card-meta'];
        return {width:innerWidth,page:${JSON.stringify(page)},bodyOverflow:document.documentElement.scrollWidth>innerWidth,viewportOverflow:vp.scrollWidth>vp.clientWidth+1,
          graph:graph?{width:graph.clientWidth,scroll:graph.scrollWidth}:null,table:table?{width:table.clientWidth,scroll:table.scrollWidth}:null,
          cardRows:cards.map(c=>fields.map(f=>Math.round(c.querySelector(f).getBoundingClientRect().top))),
          title:document.querySelector('.page-title')?.textContent||null};
      })()`);
      report.layouts.push(layout);
      if (layout.bodyOverflow||layout.viewportOverflow) report.errors.push({layoutOverflow:layout});
      if(width===1280||width===640)await screenshot(`${width}-${page}`);
      if(page==='nodetree'){
        await evaluate(`document.querySelectorAll('.line-node-card')[1].click()`);
        await check(`P03 selected reachable ${width}`,`(()=>{const d=document.querySelector('#nodetree-drawer-pane'),v=document.querySelector('#viewport-container');return {pass:!d.hidden&&v.scrollWidth<=v.clientWidth+1,width:innerWidth,drawerWidth:d.clientWidth};})()`);
        if(width===1280)await screenshot('1280-nodetree-selected');
      }
    }
  }
}

async function testEmptyAndReturn() {
  for (const page of ['project-select','workbench','nodetree','node-detail','plans','artifacts','git','raw-records','team','settings']) {
    await load(page,1280,'&scenario=empty');
    await check(`Empty ${page}`,`(()=>{const text=document.querySelector('#viewport-container').innerText;return {pass:!!text.trim(),text:text.slice(0,220)};})()`);
  }
  await load('nodetree',1280,'',500);
  await evaluate(`(()=>{setNodeTreeViewMode('list');const items=document.querySelectorAll('.tree-node-item');items[items.length-1].click();})()`);
  await new Promise(resolve=>setTimeout(resolve,400));
  const before=await evaluate(`document.querySelector('#tree-list-scroll-container').scrollTop`);
  await evaluate(`navigateTo('node-detail',{nodeId:AppState.currentNodeId});returnToPreviousPage();`);
  await new Promise(resolve=>setTimeout(resolve,100));
  await check('Tree inner scroll return',`(()=>{
    const after=document.querySelector('#tree-list-scroll-container').scrollTop;
    return {pass:${before}>0&&after===${before},before:${before},after};
  })()`);
}

async function testRecordsAndFiles() {
  await load('raw-records');
  await check('P08 required choice, reassignment, pending round-trip',`(()=>{
    const rec=getProject().rawRecords.find(r=>r.status==='pending'),original=rec.content;
    document.querySelector('[data-view-action="confirm-record"]').click();
    const select=document.querySelector('#reassign-select');select.value='';document.querySelector('#modal-confirm-btn').click();
    const invalid=!!document.querySelector('#reassign-select')&&rec.status==='pending';
    select.value='C02-PLN-001';document.querySelector('#modal-confirm-btn').click();
    const confirmed=rec.status==='confirmed'&&rec.associatedNode==='C02-PLN-001';
    markRecordAsPending(rec.id);setRawRecordsTab('pending');
    return {pass:invalid&&confirmed&&rec.content===original&&document.querySelectorAll('.records-table tbody tr').length===1,invalid,confirmed,pending:rec.status};
  })()`);
  await screenshot('1280-records-pending');
  await load('artifacts');
  await check('P06 text and binary previews',`(()=>{
    previewArtifact('ART-003');const text=document.querySelector('.artifact-text')?.textContent===getProject().artifacts[2].previewContent;
    previewArtifact('ART-004');const binary=!!document.querySelector('.artifact-unavailable');
    document.querySelector('.artifact-unavailable button').click();const modal=!!document.querySelector('.modal-dialog');closeModal();
    return {pass:text&&binary&&modal,text,binary,modal};
  })()`);
  await load('plans');
  await check('P05 formatted plans and internal links',`(()=>{
    const plans=getProject().plans,results=plans.map(p=>{selectPlan(p.id);const el=document.querySelector('.markdown-rendered-view');return !!el&&!!el.querySelector('h1,h2,h3');});
    selectPlan(plans.find(p=>p.contentMarkdown.includes('[C02-'))?.id||plans[0].id);
    const link=document.querySelector('.markdown-node-link');
    if(link)link.click();return {pass:results.every(Boolean)&&AppState.currentPage==='node-detail',plans:results.length,linked:AppState.currentPage==='node-detail'};
  })()`);
  await load('artifacts');
  await evaluate("document.querySelector('.artifact-reader').scrollIntoView({block:'start'})");
  await screenshot('1280-markdown-preview');
}

async function testTeamAndProject() {
  await load('team');
  await check('P09 register, end and archive appointment',`(()=>{
    const proj=getProject(),count=proj.members.activeRoles.length,history=proj.members.history.length;
    showNewAppointmentModal();document.querySelector('#new-role-assignee').value='视觉核对示例成员';
    document.querySelector('#modal-confirm-btn').click();const added=proj.members.activeRoles.at(-1);
    const registered=proj.members.activeRoles.length===count+1&&document.querySelector('.team-container').textContent.includes(added.assignee);
    document.querySelector('[data-id="'+added.id+'"]').click();document.querySelector('#modal-confirm-btn').click();
    return {pass:registered&&added.status==='offline'&&proj.members.history.length===history+1,registered,ended:added.status,history:proj.members.history.length};
  })()`);
  await load('project-select');
  await check('P01 folder selection and registration',`(()=>{
    const count=Object.keys(MOCK_PROJECTS).length;showRegisterProjectModal();
    document.querySelector('[onclick="simulateOpenFolder()"]').click();
    document.querySelector('[onclick^="selectDemoFolder"]').click();
    const filled=document.querySelector('#new-proj-path').value==='D:/projects/sample-demo-tool'&&document.querySelector('#new-proj-name').value==='sample-demo-tool';
    document.querySelector('#modal-confirm-btn').click();const registered=Object.keys(MOCK_PROJECTS).length===count+1;
    navigateTo('project-select');const listed=document.querySelector('#viewport-container').textContent.includes('sample-demo-tool');
    navigateTo('nodetree');const oneNode=document.querySelectorAll('.line-node-card').length===1;
    return {pass:filled&&registered&&listed&&oneNode,filled,registered,listed,oneNode};
  })()`);
  await check('P01 unreadable folder preserves project',`(()=>{
    const before=AppState.currentProjectId;switchProject('proj-broken');
    const pass=before===AppState.currentProjectId&&!!document.querySelector('.notice-error');closeModal();return {pass};
  })()`);
  for(const project of ['proj-beta','proj-chinese-space']) {
    await load('project-select',1280,'&project='+project);
    await check('All pages project '+project,`(()=>{
      const pages=Object.keys(PAGE_TITLES),results=pages.map(page=>{navigateTo(page);return {page,rendered:!!document.querySelector('#viewport-container').textContent.trim()};});
      return {pass:results.every(r=>r.rendered),results};
    })()`);
  }
}

async function testGitAndScenarios() {
  await load('git');
  await check('P07 real clipboard and unavailable fallback',`(async()=>{
    document.querySelector('.git-node').click();await copyGitSelectedSha();
    const copied=document.querySelector('#git-copy-status').textContent==='已复制完整 SHA';
    const original=navigator.clipboard.writeText.bind(navigator.clipboard);
    navigator.clipboard.writeText=async()=>{throw new Error('test unavailable');};await copyGitSelectedSha();
    const fallback=document.querySelector('#git-copy-status').textContent.includes('手动复制');navigator.clipboard.writeText=original;
    return {pass:copied&&fallback,copied,fallback};
  })()`);
  await load('git');
  await evaluate("document.querySelector('[data-git-action=\"list\"]').click()");
  await screenshot('1280-git-list');
  await load('git',1280,'&scenario=empty');
  await check('P07 empty restoration synchronizes scenario',`(()=>{
    document.querySelector('[data-git-action="restore"]').click();
    return {pass:AppState.scenario==='normal'&&document.querySelector('.scenario-select').value==='normal'&&document.querySelectorAll('.git-node').length>0};
  })()`);
  await load('git',1280,'&project=proj-beta');
  await check('P07 unknown parents never invent edges',`(()=>{
    return {pass:document.querySelectorAll('.git-edge').length===0&&document.querySelector('.git-relation-notice').textContent.includes('未提供')};
  })()`);
  for(const scenario of ['offline','invalid_dir','identity_mismatch','no_permission']) {
    await load(scenario==='identity_mismatch'?'team':'settings',1280,'&scenario='+scenario);
    await check('Warning scenario '+scenario,`(()=>{const text=document.body.innerText;return {pass:${JSON.stringify(scenario)}==='offline'?text.includes('离线'):${JSON.stringify(scenario)}==='invalid_dir'?text.includes('不合规')||text.includes('待核对'):${JSON.stringify(scenario)}==='identity_mismatch'?text.includes('身份'):text.includes('只读'),text:text.slice(0,180)};})()`);
  }
  await navigate(require('node:url').pathToFileURL(path.join(root,'index.html')).href);
  await check('Direct file startup and six pages',`(()=>{
    const initial=AppState.currentPage==='project-select';
    const pages=['workbench','nodetree','artifacts','git','raw-records','team'];
    const checks=pages.map(page=>{navigateTo(page);return !!document.querySelector('#viewport-container').textContent.trim();});
    return {pass:initial&&checks.every(Boolean),initial,pages:checks.length};
  })()`);
}

async function main() {
  try {
    const crypto=require('node:crypto');
    report.sources={};report.createdAt=new Date().toISOString();
    for(const file of ['index.html','scripts/app.js','scripts/content-view.js','scripts/git-view.js','scripts/markdown.js','scripts/mock-data.js','styles/base.css','styles/views.css','styles/git-view.css','tools/verify-ui.cjs']) {
      report.sources[file]=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex');
    }
    await connect();
    await testInteractions();
    await testLayouts();
    await testEmptyAndReturn();
    await testRecordsAndFiles();
    await testTeamAndProject();
    await testGitAndScenarios();
    report.passed=report.checks.every(c=>c.pass)&&report.errors.length===0;
  } catch(error) { report.errors.push(String(error.stack||error));report.passed=false; }
  finally {
    fs.writeFileSync(path.join(delivery,'V17-ui-checks.json'),JSON.stringify(report,null,2));
    console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,layouts:report.layouts.length,errors:report.errors},null,2));
    if(send) { try{await send('Browser.close');}catch{} }
    socket?.close();
    if(browser&&!browser.killed)browser.kill();
    process.exitCode=report.passed?0:1;
  }
}
main();
