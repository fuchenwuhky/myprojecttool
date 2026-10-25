'use strict';

/**
 * UI 视觉与几何精调专项自动化核验 (tools/checks/ui-visual-checks.cjs)
 * 校验工序图标签几何无重叠、原始记录各列行高基线对齐与设置页展开。
 */

/**
 * 校验工序图标签几何无重叠与透明背景。
 * @param {object} ctx - 测试上下文
 * @param {number} width - 视口宽度
 */
async function testGraphLabelGeometry(ctx, width) {
  const { load, evaluate, check } = ctx;
  await load('nodetree', width);
  for (const selected of [false, true]) {
    if (selected) await evaluate("document.querySelector('.line-node-card').click()");
    await check(`P03 label geometry ${width} selected=${selected}`, `(()=>{
      const cards=[...document.querySelectorAll('.line-node-card')],rects=cards.map(c=>c.getBoundingClientRect());
      const svg=document.querySelector('.linegraph-svg'),matrix=svg.getScreenCTM();let crossings=0,overlaps=0;
      for(const line of svg.querySelectorAll('polyline'))for(let i=1;i<line.points.numberOfItems;i++){
        const a=line.points.getItem(i-1).matrixTransform(matrix),b=line.points.getItem(i).matrixTransform(matrix);
        for(let t=0;t<=1000;t++){const x=a.x+(b.x-a.x)*t/1000,y=a.y+(b.y-a.y)*t/1000;if(rects.some(r=>x>r.left-2&&x<r.right+2&&y>r.top-2&&y<r.bottom+2))crossings++;}
      }
      rects.forEach((a,i)=>rects.slice(i+1).forEach(b=>{if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)overlaps++;}));
      const fonts=cards.map(c=>getComputedStyle(c.firstElementChild).fontSize),transparent=cards.every(c=>getComputedStyle(c).backgroundColor==='rgba(0, 0, 0, 0)');
      return {pass:crossings===0&&overlaps===0&&transparent&&fonts.every(f=>f==='13px'),crossings,overlaps,transparent,fonts};
    })()`);
  }
}

/**
 * 校验 P08 原始记录各列行高基线对齐。
 * @param {object} ctx - 测试上下文
 * @param {number} width - 视口宽度
 */
async function testRecordsSharedRows(ctx, width) {
  const { load, check } = ctx;
  await load('raw-records', width);
  await check(`P08 shared primary and secondary rows ${width}`, `(()=>{
    const rows=[...document.querySelectorAll('[data-record-id]')].map(r=>{
      const primary=[...r.querySelectorAll('.record-primary')].map(e=>e.getBoundingClientRect().top);
      const secondary=[...r.querySelectorAll('.record-secondary,.record-details>summary')].map(e=>e.getBoundingClientRect().top);
      const fonts=[...r.cells].map(e=>getComputedStyle(e).fontSize);
      return {primary,secondary,fonts};
    });
    const pass=rows.every(r=>Math.max(...r.primary)-Math.min(...r.primary)<1&&Math.max(...r.secondary)-Math.min(...r.secondary)<1&&new Set(r.fonts).size===1);
    document.querySelector('.record-details>summary').click();const expanded=document.querySelector('.record-details').open;
    const allColumns=[...document.querySelectorAll('.records-table th')].map(e=>e.getBoundingClientRect().left);
    setRawRecordsTab('pending');const pendingColumns=[...document.querySelectorAll('.records-table th')].map(e=>e.getBoundingClientRect().left);
    const stableColumns=JSON.stringify(allColumns)===JSON.stringify(pendingColumns);
    return {pass:pass&&expanded&&stableColumns,pass,expanded,stableColumns};
  })()`);
}

/**
 * 校验各视口滚轮穿透与侧栏菜单对齐。
 * @param {object} ctx - 测试上下文
 * @param {number} width - 视口宽度
 */
async function testMenuAndScrollRefinements(ctx, width) {
  const { load, evaluate, check } = ctx;
  await load('git', width);
  await evaluate("(()=>{const v=document.querySelector('#viewport-container');v.scrollTop=80;})()");
  await check(`P07 wheel over graph ${width}`, `(()=>{
    const v=document.querySelector('#viewport-container'),g=document.querySelector('.git-graph-scroll');
    return {pass:v.scrollTop>0&&g.scrollTop===0,outer:v.scrollTop,inner:g.scrollTop};
  })()`);
  await check(`Menu icons and columns ${width}`, `(()=>{
    const buttons=[...document.querySelectorAll('.nav-item')],icons=buttons.map(b=>b.querySelector('.nav-icon'));
    const texts=buttons.map(b=>b.querySelector('.nav-item-left>span'));
    const lefts=texts.map(e=>e.getBoundingClientRect().left),iconLefts=icons.map(e=>e.getBoundingClientRect().left);
    const clipped=texts.some(e=>e.scrollWidth>e.clientWidth+1),heights=buttons.map(b=>b.getBoundingClientRect().height);
    const nav=document.querySelector('.nav-scrollable');
    return {pass:icons.length===9&&icons.every(Boolean)&&new Set(lefts).size===1&&new Set(iconLefts).size===1&&!clipped&&heights.every(h=>h>=44),lefts,iconLefts,clipped,heights,menuScroll:nav.scrollHeight>nav.clientHeight};
  })()`);
}

/**
 * 校验设置页与全局视觉微调项。
 * @param {object} ctx - 测试上下文
 */
async function testSettingsRefinements(ctx) {
  const { load, evaluate, check, screenshot } = ctx;
  await load('settings');
  await check('P10 groups, details, directory warning and demo scan', `(()=>{
    const vpText = document.querySelector('#viewport-container').innerText;
    const forbidden = ['结构预览', '设计示例', '连接详情', '全部目录', '演示'];
    const hasForbidden = forbidden.some(w => vpText.includes(w));
    const groups = [...document.querySelectorAll('.settings-section h2')].map(e => e.textContent.trim());
    const paths = document.querySelectorAll('.directory-list li').length;
    const pendingRow = document.querySelector('.directory-list li .text-link');
    document.querySelector('[onclick="simulateRescanDirectory()"]').click();
    const modalText = document.querySelector('.modal-dialog').textContent;
    const scanOk = modalText.includes('静态扫描') && !modalText.includes('模拟') && !modalText.includes('演示');
    closeModal();
    const pass = groups.length === 3 && !hasForbidden && paths === 8 && !!pendingRow && scanOk;
    return { pass, groups, hasForbidden, paths, scanOk };
  })()`);
  await screenshot('1280-settings-expanded');
  await check('P10 warning action goes to records', `(()=>{document.querySelector('.directory-list li .text-link').click();return {pass:AppState.currentPage==='raw-records'};})()`);
  for (const query of ['&project=proj-beta', '&scenario=offline', '&scenario=no_permission']) {
    await load('settings', 1280, query);
    await check('P10 state ' + query, `(()=>{
      const readonly=AppState.scenario==='no_permission',button=document.querySelector('[onclick="simulateRescanDirectory()"]');
      const connected=document.querySelector('#settings-connection').textContent;
      return {pass:readonly?button.disabled:connected.includes('离线'),connected,disabled:button.disabled};
    })()`);
  }
  await load('raw-records');
  await evaluate("document.querySelector('.record-details>summary').click()");
  await screenshot('1280-record-original');
  await check('No repeated page introductions; sample label preserved', `(()=>{
    const pages=['project-select','raw-records','team','settings','git'];let introductions=0;
    pages.forEach(page=>{navigateTo(page);introductions+=document.querySelectorAll('.page-desc').length;});
    return {pass:introductions===0&&document.querySelector('.sample-data-tag').textContent.includes('示例数据'),introductions};
  })()`);
}

/**
 * 校验全套视觉精调检查入口。
 * @param {object} ctx - 测试上下文
 */
async function runVisualRefinements(ctx) {
  const widths = [1600, 1280, 854, 640];
  for (const width of widths) {
    await testGraphLabelGeometry(ctx, width);
    await testRecordsSharedRows(ctx, width);
    await testMenuAndScrollRefinements(ctx, width);
  }
  await testSettingsRefinements(ctx);
}

module.exports = { runVisualRefinements };
