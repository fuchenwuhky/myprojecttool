/**
 * C02/U1 原页面局部改稿：P02 工作台看板（H-A / H-B / H-C）、P10 状态词典与工具能力矩阵（U1-03 / U1-06）及交互控制器。
 * 100% 沿用已确认 C02 原页面壳层与样式，保持与 DES-20261024-001、COD-20261024-001、RMP-20261024-001 完全一致。
 */
(function initU1CompareApp(globalScope) {
  'use strict';

  const Data = globalScope.U1CompareData;
  const AppState = {
    activeTab: 'home-compare',
    homeDir: 'H-A',
    editorDir: 'E-A',
    activeQuestionState: 6
  };

  /**
   * 渲染原工作台看板（P02）中的三角色泳道看板（100% 沿用原页面 .kanban-board-wrapper 与 .kanban-lanes 结构）。
   * @returns {string} 原页面三角色泳道看板 HTML
   */
  function renderOriginalKanbanLanes() {
    return `
      <div class="kanban-board-wrapper" id="u1-home-kanban-lanes" style="padding:4px 0 8px;">
        <div class="kanban-board-header">
          <div><h2 class="block-title">各角色泳道当前焦点看板（点击卡片跳转 P03 工序节点树 / P04 节点详情）</h2></div>
          <div class="kanban-legend"><span>✓ 已完成（过去）</span><span>▶ 进行中（现在·加粗深色框）</span><span>○ 未开始（未来·虚线框）</span></div>
        </div>
        <div class="kanban-lanes">
          <div class="kanban-lane">
            <div class="lane-header"><h3 class="lane-title"><span class="badge badge-role-planner">计划方 (Planner · Qoder)</span></h3></div>
            <div class="lane-node-list">
              <button type="button" class="node-card bucket-past" data-switch-tab="editor-compare">
                <span class="node-card-header"><span class="quiet-status">✓ 已完成</span><span class="focus-label">DEC-002/003</span></span>
                <span class="node-card-title">[C02-PLN-002] 核心整改计划与 RMP/CHK 第二次批准及 R0/U1 交接签发</span>
                <span class="node-card-meta"><span>Qoder 桌面智能体</span><span>查看计划 →</span></span>
              </button>
              <button type="button" class="node-card bucket-present current-focus" data-switch-tab="rules-matrix">
                <span class="node-card-header"><span class="quiet-status">▶ 进行中</span><span class="focus-label">当前任务</span></span>
                <span class="node-card-title">[C02-ACC-U1] 独立复核前端 U1 复用与差异设计及核对 C01 补跑</span>
                <span class="node-card-meta"><span>Qoder · 独立复核（同源任职提醒已披露）</span><span>查看详情 →</span></span>
              </button>
            </div>
          </div>
          <div class="kanban-lane">
            <div class="lane-header"><h3 class="lane-title"><span class="badge badge-role-backend">后端施工 (Backend · dsh)</span></h3></div>
            <div class="lane-node-list">
              <button type="button" class="node-card bucket-present current-focus" data-switch-tab="question-compare">
                <span class="node-card-header"><span class="quiet-status">▶ 进行中</span><span class="focus-label">当前任务</span></span>
                <span class="node-card-title">[C02-BE-R0] 合同与安全基座（specVersion:2 / 权限分离 / 持久恢复演练）</span>
                <span class="node-card-meta"><span>dsh + deepseekv4.1flash · 含 1 项待答提问</span><span>查看问题 →</span></span>
              </button>
              <button type="button" class="node-card bucket-future" data-switch-tab="rules-matrix">
                <span class="node-card-header"><span class="quiet-status">○ 未开始</span><span class="focus-label">后续阶段</span></span>
                <span class="node-card-title">[C02-BE-R1～R5] 多来源扫描账本、文档保存恢复、双记录与后台提醒接线</span>
                <span class="node-card-meta"><span>待 R0 独立复核通过后准入</span><span>查看路线 →</span></span>
              </button>
            </div>
          </div>
          <div class="kanban-lane">
            <div class="lane-header"><h3 class="lane-title"><span class="badge badge-role-frontend">前端施工 (Frontend · 反重力)</span></h3></div>
            <div class="lane-node-list">
              <button type="button" class="node-card bucket-past" data-switch-tab="home-compare">
                <span class="node-card-header"><span class="quiet-status">✓ 已确认基线</span><span class="focus-label">@e225baa</span></span>
                <span class="node-card-title">[C02-UI-DRAFT] 9+1 页面信息架构与 P08 原始事实记录页已确认基线</span>
                <span class="node-card-meta"><span>保留成果输入 @f8d5629</span><span>基线保留 →</span></span>
              </button>
              <button type="button" class="node-card bucket-present current-focus" data-switch-tab="editor-compare">
                <span class="node-card-header"><span class="quiet-status">▶ 提交待验收(施工自报)</span><span class="focus-label">当前任务</span></span>
                <span class="node-card-title">[C02-UI-U1] 复用与差异设计（原页面局部改稿、状态词典与编辑规范）</span>
                <span class="node-card-meta"><span>反重力 · Google Antigravity</span><span>查看方案 →</span></span>
              </button>
            </div>
          </div>
        </div>
      </div>`;
  }

  /**
   * 渲染工作台看板置顶的“1. 待你决定与确认 + 2. 受阻/识别缺口与同源验收进度”双栏模块（零写操作表单）。
   * @returns {string} 置顶优先级摘要区 HTML
   */
  function renderWorkbenchTopPriorityGrid() {
    return `
      <div class="u1-workbench-priority-grid" id="u1-home-priority-blocks">
        <section class="u1-priority-card u1-priority-focus" data-priority-block="1">
          <div class="block-title" style="font-size:16px;">
            <span>1. 待你决定 / 确认（第一优先级置顶 · 2 项）</span>
            <span class="badge badge-status-present">▶ 需用户拍板（点击跳转目标专页处理）</span>
          </div>
          <div class="u1-priority-row">
            <div class="u1-priority-row-main">
              <strong>[业务问题 Q-20261024-002] 后端 dsh 询问旧 <code>.c01/project.json</code> 别名迁移预演窗口</strong>
              <div class="secondary-text">节点 <code>C02-BE-R0-02</code> · 仅阻塞旧格式迁移演练子项 · 首页不放审批按钮，请跳问答页审阅上下文后决定</div>
            </div>
            <button type="button" class="btn-secondary" data-switch-tab="question-compare">去消息/问题页处理 →</button>
          </div>
          <div class="u1-priority-row">
            <div class="u1-priority-row-main">
              <strong>[待核对归属 2 条] <code>C02-BE-R1-04</code> 跨块中文日志未匹配任职区间</strong>
              <div class="secondary-text">检测到双项目同名任务，未静默归入当前项目 · 首页不放改归属下拉框，请跳 P08 待核对页签处置</div>
            </div>
            <button type="button" class="btn-secondary" data-switch-tab="rules-matrix">去 P08 待核对页签 →</button>
          </div>
        </section>

        <section class="u1-priority-card" data-priority-block="2">
          <div class="block-title" style="font-size:16px;">
            <span>2. 受阻 / 识别缺口 &amp; 3. 阶段同源完成度（RMP v0.1）</span>
            <span class="badge badge-status-past">✓ 全页同源查询 (workbench.summary)</span>
          </div>
          <div class="u1-same-source-strip" data-priority-block="3">
            <div class="u1-same-source-cell"><span class="secondary-text">独立验收通过（唯一完成率）</span><strong>1 / 6 (16.7%)</strong></div>
            <div class="u1-same-source-cell"><span class="secondary-text">施工自报待验（不计完成率）</span><strong>2 项 (R0 / U1)</strong></div>
            <div class="u1-same-source-cell"><span class="secondary-text">批准与远端同步</span><strong>DEC-002/003 · GitHub 已同步</strong></div>
          </div>
          <div class="u1-priority-row">
            <div class="u1-priority-row-main">
              <strong>[识别缺口告警] Qoder 会话扫描：1 个半行偏移待下一轮接续</strong>
              <div class="secondary-text">最后成功：<code>2026-10-24 12:35:00</code>（默认周期 10m） · 问答回传：<code>dsh</code> 自动回传未验证（<strong>通路未就绪·人工承接</strong>）</div>
            </div>
            <button type="button" class="btn-subtle" data-switch-tab="rules-matrix">查 P10 来源账本 →</button>
          </div>
        </section>
      </div>`;
  }

  /**
   * 渲染 P02 工作台看板原页面局部改稿视图（支持在原页面内切换 H-A / H-B / H-C 并展示底部三方向对照）。
   * @param {Object} state 全局状态
   * @returns {string} P02 工作台看板完整 HTML
   */
  function renderHomeCompareView(state) {
    const dir = state.homeDir || 'H-A';
    const bodyHtml = dir === 'H-B'
      ? `${renderOriginalKanbanLanes()}${renderWorkbenchTopPriorityGrid()}`
      : `${renderWorkbenchTopPriorityGrid()}${renderOriginalKanbanLanes()}`;
    return `
      <div class="u1-local-switch-bar">
        <div class="u1-local-switch-title">
          <span>原页面位置：P02 工作台看板（沿用已确认原页面框架局部改稿 · U1-02 &amp; U1-04A）</span>
          <span class="u1-local-switch-note">保持原页面顶栏、三角色泳道与卡片风格不变，仅调整“待你决定 / 异常缺口 / 同源完成度”在首屏的上下顺序</span>
        </div>
        <div class="u1-local-switch-group">
          <button type="button" class="u1-dir-btn ${dir === 'H-A' ? 'active' : ''}" data-dir-group="homeDir" data-dir-val="H-A">★ 方向 H-A（推荐：待办与缺口置顶 + 原版三泳道）</button>
          <button type="button" class="u1-dir-btn ${dir === 'H-B' ? 'active' : ''}" data-dir-group="homeDir" data-dir-val="H-B">○ 方向 H-B（备选：原版泳道置顶 + 底部摘要卡）</button>
          <button type="button" class="u1-dir-btn ${dir === 'H-C' ? 'active' : ''}" data-dir-group="homeDir" data-dir-val="H-C">⚠ 方向 H-C（反例排除说明）</button>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:18px;" id="u1-home-inpage-root">
        <div class="workbench-header-strip" style="padding-bottom:12px;">
          <div>
            <h1 class="page-title">工作台看板</h1>
            <p class="page-desc">当前项目：开发者监控与文档管理工作台（<code>D:/外接磁盘/项目 2026/myprojecttool-worktrees/C02-UI</code>） · 第二周期 C02 核心整改</p>
          </div>
          <span class="secondary-text">最后成功接收：2026-10-24 12:35 · 首页写操作表单数：<strong>0 个</strong></span>
        </div>
        ${dir === 'H-C' ? `<div class="u1-approved-guard-banner" style="background:var(--status-error-bg);border-color:var(--status-error-border);color:var(--status-error);"><strong>⚠ 方向 H-C（反例已排除）：</strong>若在首页卡片内直接放置“一键批准问题 / 下拉修改归属 / 快速编辑计划”等写控件，会脱离目标页完整上下文并制造两套写状态，直接违反 <code>REQ-039 / AC-076</code> 与 <code>UI CHK U1-02</code>，故在推荐画面 H-A 中严格保持全页零写表单。</div>` : ''}
        ${bodyHtml}
        <div class="u1-compare-strip-section" data-priority-block="4">
          <div class="block-title" style="font-size:15px;"><span>本页局部改稿三方向对照摘要（U1-04A · 与 DES-20261024-001 §4.1 完全一致）</span></div>
          <div class="u1-compare-grid">
            <article class="u1-option-card recommended" id="card-home-a">
              <div class="u1-option-title-row"><span>★ 方向 H-A（推荐）：待办与缺口置顶 + 同源三态摘要 + 紧凑角色泳道</span><span class="badge badge-status-present">推荐</span></div>
              <p>在原工作台页面内将“1.待你决定 → 2.受阻/识别缺口 → 3.阶段同源完成度(1/6)”置顶到第一屏，下方完整保留原版三角色泳道看板；全页零写操作表单，100%/150%/200% 缩放下首屏直达重点。</p>
            </article>
            <article class="u1-option-card" id="card-home-b">
              <div class="u1-option-title-row"><span>○ 方向 H-B（旧版候选复用）：沿用泳道大图置顶 + 底部三卡并列</span><span class="badge badge-status-past">备选</span></div>
              <p>维持 <code>@e225baa / @f8d5629</code> 顶部先放三泳道大图、底部放“当前任务/等你确认/异常提醒”的上下顺序；在 150%/200% 缩放下待用户决定的业务问题与缺口会被挤到第 2 屏以下。</p>
            </article>
            <article class="u1-option-card" id="card-home-c">
              <div class="u1-option-title-row"><span>⚠ 方向 H-C（反例排除）：主页内联快速审批/归属/编辑表单</span><span class="badge badge-status-error">排除</span></div>
              <p>在首页直接内嵌审批按钮或改归属下拉框，脱离目标页版本/哈希上下文且制造双写状态，违反 DEC-20261024-001、违反 AC-076，明确排除。</p>
            </article>
          </div>
        </div>
      </div>`;
  }

  /**
   * 渲染 P10 系统设置页内的六维状态词典、RMP 错误码/资源边界与四工具诚实能力矩阵（U1-03 & U1-06）。
   * @returns {string} 状态词典与工具能力矩阵 HTML
   */
  function renderRulesMatrixView() {
    return `
      <div class="u1-local-switch-bar">
        <div class="u1-local-switch-title">
          <span>原页面位置：P10 系统设置 / 全面板统一状态词典与逐工具能力矩阵（沿用原页面 <code>.detail-section-card</code> 与 <code>.data-table</code> · U1-03 &amp; U1-06）</span>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="detail-section-card">
          <div class="detail-section-title"><span>1. 全面板六维正交状态词典与明暗+形状双通道规则（U1-03 · 严禁造第二套完成率）</span><span>唯一完成率 = 独立验收通过阶段数 / 适用范围总阶段数</span></div>
          <table class="data-table" id="u1-state-dict-table">
            <thead><tr><th style="width:170px;">状态维度</th><th>标准状态词与双通道符号（✓ / ▶ / ○ / ⚠）</th><th>事实依据与禁止混淆红线（对照 DES-20261024-001 §3.1）</th></tr></thead>
            <tbody>
              <tr><td><strong>D1 施工维度</strong></td><td><code>○ 未开始</code> · <code>▶ 执行中</code> · <code>⚠ 受阻</code> · <code>○ 提交待验收(施工自报)</code></td><td>施工自报绝不用 <code>✓</code> 或绿色成功底，绝不计入完成率分子</td></tr>
              <tr><td><strong>D2 独立验收维度</strong></td><td><code>○ 未提交</code> · <code>▶ 提交待验收</code> · <code>⚠ 验收未通过/待返工</code> · <code>✓ 独立验收通过</code> · <code>○ 未验</code></td><td>唯一决定正式完成与完成率（如 <code>1/6 = 16.7%</code>）；无验收数据显“未验”，不伪造百分比</td></tr>
              <tr><td><strong>D3 两次批准与视觉确认</strong></td><td><code>✓ 计划已获第一次批准(DEC-002)</code> · <code>✓ 路线已获第二次批准(DEC-003)</code> · <code>○ 页面视觉待用户确认</code></td><td>计划批准、路线开工批准、具体页面视觉确认三者分列，不相互冒充</td></tr>
              <tr><td><strong>D4 同步与集成维度</strong></td><td><code>○ 本地未提交</code> · <code>▶ 待推送</code> · <code>✓ 个人 GitHub 已同步</code> · <code>○ 企业仓：未启用(不适用)</code></td><td>凭 <code>git ls-remote</code> 实测核对；企业仓未启用标“不适用”，不计故障</td></tr>
              <tr><td><strong>D5 开工/交付/观察/身份</strong></td><td><code>[开工登记]</code> · <code>[交付签名]</code> · <code>[采集观察]</code> · <code>[身份核对：匹配 / 待核对(模型未知) / 冲突]</code></td><td>四类记录分开存查（<code>report.start / report.deliver / signature.list</code>）；产物 SHA-256 不代表身份认证</td></tr>
              <tr><td><strong>D6 消息提醒与业务问答</strong></td><td>提醒：<code>未读 / 已读 / 平台已显示(displayed≠已读)</code>；问答八段：<code>1.已请求→2.待转交(人工承接)→3.已送达→4.待答复→5.已答复→6.已回传→7.ACK→8.执行声明</code></td><td>严禁用单个“已完成”吞并回传与执行状态；未验证通路标 <code>⚠ 通路未就绪·人工承接</code></td></tr>
              <tr><td><strong>角色色徽章规范</strong></td><td>白底 <code>#FFFFFF</code> + 灰边 <code>#E8E8E8</code> + 角色色文字（计划方 <code>#0A6C99</code> / 后端 <code>#234E82</code> / 前端 <code>#166A45</code>）</td><td>延续 <code>@e225baa</code> 与 <code>TPL-0002</code> 简洁工作台风格，不使用炫光或彩色大块底色</td></tr>
            </tbody>
          </table>
        </div>

        <div class="detail-section-card">
          <div class="detail-section-title"><span>2. 逐工具监控 · 集中业务问答 · 原厂控制诚实能力矩阵（U1-06 · 对照 RMP §6）</span><span>未接通自动回传标“通路未就绪·人工承接”，C03 控制统一标“下一阶段”</span></div>
          <table class="data-table" id="u1-tool-capability-table">
            <thead><tr><th style="width:160px;">工具名称与已知入口</th><th>监控采集能力（R1 · project.scan / scan.list）</th><th>集中业务问答与回传（R4 · question.*）</th><th>原厂调起与控制（C03 后置）</th></tr></thead>
            <tbody>
              <tr><td><strong>dsh</strong>（本机插件 0.2.7 + HTTP/JSONL）</td><td>已支持受限白名单采集；R1 补齐流式跨块/半行解析与离线落盘恢复</td><td>提问入库支持；自动回传核实前默认标 <code>⚠ 通路未就绪 · 人工承接</code></td><td><code>下一阶段 (C03) / 当前未支持</code>（不画启停宿主或任意命令按钮）</td></tr>
              <tr><td><strong>Qoder Desktop</strong>（只读日志扫描）</td><td>只读日志扫描支持（默认 10m 轮询，每工作片 ≤32MiB、缓冲 ≤4MiB）</td><td><code>⚠ 通路未就绪 · 人工承接</code>（通过 STA/DEC 与人工回执登记）</td><td><code>下一阶段 (C03) / 当前未支持</code></td></tr>
              <tr><td><strong>Codex</strong>（会话 JSONL 只读扫描）</td><td>只读日志扫描支持（R1 补齐缺序号稳定 ID 与双项目同名归属守卫）</td><td><code>⚠ 通路未就绪 · 人工承接</code></td><td><code>下一阶段 (C03) / 当前未支持</code></td></tr>
              <tr><td><strong>反重力 (Google Antigravity)</strong></td><td>只读扫描适配整改中（GAP-02/03，统一 JSON/JSONL 发现与最小化白名单）</td><td><code>⚠ 通路未就绪 · 人工承接</code>（通过 STA/COD/EVD 与会话核对）</td><td><code>下一阶段 (C03) / 当前未支持</code></td></tr>
            </tbody>
          </table>
        </div>

        <div class="detail-section-card">
          <div class="detail-section-title"><span>3. RMP v0.1 白名单操作签名、错误码与锁定资源边界表（U1-06 · 严禁自行缩减阈值）</span><span>文档文本读写固定 2MiB · 图片预览 20MiB</span></div>
          <table class="data-table" id="u1-error-contract-table">
            <thead><tr><th style="width:180px;">错误码 / 资源边界项</th><th>RMP v0.1 锁定阈值与相关白名单操作签名</th><th>原页面 UI 呈现与用户下一步保护动作</th></tr></thead>
            <tbody>
              <tr><td><code>TOO_LARGE</code>（文档/图片/模板）</td><td><strong>文档文本读写 <code>≤ 2MiB</code></strong>（<code>docs.read / docs.save / docs.restore</code>）；PNG/JPEG/WebP 预览 <code>≤ 20MiB</code>；模板包 <code>≤ 500 文件 / 64MiB</code>（<code>project.previewInit / templates.apply</code>）</td><td>明确拒绝截断写入并提示实际大小与 <code>2MiB / 20MiB</code> 上限；超限预览保留索引与实算 SHA-256</td></tr>
              <tr><td><code>TOO_LARGE</code>（观察/问答包）</td><td>观察单事件 <code>≤ 64KiB</code>、摘要 <code>≤ 500 字符</code>；问答单包 <code>≤ 64KiB</code>（问题 <code>≤ 8KiB</code>、影响/建议 <code>≤ 4KiB</code>、用户答复 <code>≤ 16KiB</code>、结果摘要 <code>≤ 8KiB</code>）</td><td>持久修改前拒绝并 <strong>100% 保留面板当前输入</strong>，提示改用受许可证据路径引用，绝不截断成成功</td></tr>
              <tr><td><code>RESOURCE_LIMIT</code>（容量满）</td><td>全库未终态问题 <code>≤ 1000 个 / 64MiB</code>；发送队列内存 <code>100 条/4MiB</code>、落盘 <code>500 条/4MiB</code>；分页默认 <code>50</code> / 最大 <code>100</code>（5000+ 文档索引、101+ Git 提交游标遍历）</td><td>新问题返回 <code>RESOURCE_LIMIT</code> 时保留输入并支持原请求号重试，<strong>绝不淘汰已接纳的旧待答问题</strong></td></tr>
              <tr><td><code>CONFLICT_VERSION</code></td><td><code>docs.save(baseSha256)</code> 基线不匹配、<code>project.createAndInit(previewHash)</code> 预演后目录变化、<code>question.answer</code> 对象版本已变</td><td>顶部展开琥珀色横幅，<strong>100% 保留用户输入内容</strong>，提供“另存为新草稿 / 重新预演 / 刷新查看新版”</td></tr>
              <tr><td><code>CONFLICT_REQUEST</code></td><td>同一 <code>requestId</code> 携带不同业务参数重放</td><td>拒绝执行并提示先核对上一请求结果</td></tr>
              <tr><td><code>RESULT_UNKNOWN</code></td><td>写入或回传响应丢失/中断，尚未确认磁盘与库终态</td><td>显示“操作结果未知”，禁用换新号重写，<strong>仅允许点击 <code>operation.getResult({ requestId })</code> 原号回查</strong></td></tr>
              <tr><td><code>PERMISSION_DENIED / UNSUPPORTED_TYPE</code></td><td>读取/编辑/初始化三权分离校验拒绝；非受支持格式或未知 <code>specVersion</code></td><td>页面显示只读锁定原因或列入待核对问题，绝不猜测迁移或静默显示为“0 条成功”</td></tr>
            </tbody>
          </table>
        </div>
      </div>`;
  }

  /**
   * 根据当前激活页签渲染主视口内容并更新面包屑与侧栏高亮。
   */
  function renderActiveTab() {
    const container = document.getElementById('u1-main-container');
    if (!container) return;
    if (AppState.activeTab === 'home-compare') {
      container.innerHTML = renderHomeCompareView(AppState);
    } else if (AppState.activeTab === 'editor-compare') {
      container.innerHTML = Data.renderEditorCompareView(AppState);
    } else if (AppState.activeTab === 'question-compare') {
      container.innerHTML = Data.renderQuestionCompareView(AppState);
    } else {
      container.innerHTML = renderRulesMatrixView();
    }
    updateNavigationChrome();
  }

  /**
   * 同步更新左侧导航栏激活态与顶部面包屑标题。
   */
  function updateNavigationChrome() {
    const titles = {
      'home-compare': 'P02 工作台看板（原页面局部改稿 · U1-02 / U1-04A）',
      'editor-compare': 'P05 工作计划书与文档库预览编辑（原页面局部改稿 · U1-04B / U1-05）',
      'question-compare': '消息提醒与集中业务问答（原页面双栏风格 · U1-04C）',
      'rules-matrix': 'P10 系统设置：统一状态词典与逐工具能力矩阵（U1-03 / U1-06）'
    };
    const bc = document.getElementById('u1-breadcrumb-current');
    if (bc) bc.textContent = titles[AppState.activeTab] || AppState.activeTab;
    document.querySelectorAll('[data-tab-btn]').forEach((btn) => {
      const isMatch = btn.getAttribute('data-tab-btn') === AppState.activeTab && btn.hasAttribute('role');
      btn.classList.toggle('active', isMatch);
      if (btn.hasAttribute('role')) btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });
  }

  /**
   * 全局点击事件委托：处理侧栏切页、页内局部方向切换、演练弹窗与问答八段状态切换。
   * @param {MouseEvent} ev 点击事件
   */
  function handleDocumentClick(ev) {
    const tabBtn = ev.target.closest('[data-tab-btn]');
    if (tabBtn) {
      AppState.activeTab = tabBtn.getAttribute('data-tab-btn');
      renderActiveTab();
      return;
    }
    const jumpBtn = ev.target.closest('[data-switch-tab]');
    if (jumpBtn) {
      AppState.activeTab = jumpBtn.getAttribute('data-switch-tab');
      renderActiveTab();
      return;
    }
    const dirBtn = ev.target.closest('[data-dir-group]');
    if (dirBtn) {
      AppState[dirBtn.getAttribute('data-dir-group')] = dirBtn.getAttribute('data-dir-val');
      renderActiveTab();
      return;
    }
    const modalBtn = ev.target.closest('[data-sim-modal]');
    const backdrop = document.getElementById('u1-sim-modal-backdrop');
    if (modalBtn && backdrop) {
      backdrop.innerHTML = Data.renderSimModalContent(modalBtn.getAttribute('data-sim-modal'));
      backdrop.hidden = false;
      return;
    }
    if (ev.target.closest('[data-close-modal]') && backdrop) {
      backdrop.hidden = true;
      backdrop.innerHTML = '';
      return;
    }
    const qChip = ev.target.closest('[data-q-state]');
    if (qChip) {
      AppState.activeQuestionState = Number(qChip.getAttribute('data-q-state')) || 1;
      renderActiveTab();
    }
  }

  document.addEventListener('click', handleDocumentClick);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', renderActiveTab);
  } else {
    renderActiveTab();
  }
})(window);
