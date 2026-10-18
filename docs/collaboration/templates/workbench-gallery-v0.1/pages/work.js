W.overview = /** 渲染总览：当前步骤优先，其次待处理事项和最近变化。 */
function overview() {
  return `${W.heading('今天的工作', '先看进度，再处理需要你决定的事。', '<button class="button" data-go="plan">查看工作计划</button>')}
    ${W.lead('overview')}
    <section class="summary-line" aria-label="工作概况">
      <div><small>本期步骤</small><strong>1<span> / 3</span></strong><span>已提交</span></div>
      <div><small>需要我处理</small><strong>2</strong><span>待办事项</span></div>
      <div><small>最近一条记录</small><strong>14:32</strong><span>今天</span></div>
    </section>
    <div class="split"><section><div class="section-heading"><h2>需要我处理</h2><small>2 项</small></div>
      <button class="attention-row" data-detail="r2"><span class="row-mark warn">!</span><span><strong>核对一条工作记录</strong><small>确认它属于哪一步，再关联到计划</small></span>${W.icon('chevron-right')}</button>
      <button class="attention-row" data-detail="d2"><span class="row-mark">${W.icon('file-check-corner')}</span><span><strong>查看安装检查结果</strong><small>施工方已提交，等待独立验收</small></span>${W.icon('chevron-right')}</button>
    </section><section><div class="section-heading"><h2>最近变化</h2><button class="text-button" data-go="records">全部 ${W.icon('arrow-right')}</button></div>
      <div class="timeline-item"><time>14:32</time><div>安装检查结果已提交<p>工具 A · 桌面安装与本地保存</p></div></div>
      <div class="timeline-item"><time>13:56</time><div>工作计划更新到 v0.3<p>计划方 · 补充失败处理方法</p></div></div>
      <div class="timeline-item"><time>11:40</time><div>基础检查报告已提交<p>工具 A · 尚未独立验收</p></div></div>
    </section></div>`;
};

W.plan = /** 渲染工作计划：三步进度与完整要求按需查看，正文不被贴图替代。 */
function plan() {
  return `${W.heading('工作计划', '', W.detailButton('d1', '查看原计划'))}
    <div class="steps" aria-label="本期三个步骤">
      <div class="step"><span>第 1 步</span><h3>搭好基础</h3>${W.tag('已提交')}</div>
      <div class="step active"><span>第 2 步</span><h3>装好并保存</h3>${W.tag('进行中')}</div>
      <div class="step"><span>第 3 步</span><h3>开始记录</h3>${W.tag('未开始')}</div>
    </div>${W.lead()}
    <section><div class="section-heading"><h2>本期要做的事</h2><small>点击查看要求与证明</small></div>${W.taskList()}</section>
    <section class="section subtle-panel"><h3>怎样算做好</h3><p>软件可以安装、打开并保存资料。开发方提交实际结果，再由计划方独立检查。</p>
      <button class="text-button" data-detail="d2">查看证明要求 ${W.icon('arrow-right')}</button></section>`;
};
