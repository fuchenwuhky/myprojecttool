/**
 * C02 变长页面默认收起、20项分段与无项目框工序树扩展 (scripts/collapse/list-collapse.js)
 * 遵循 STA-20261024-008 要求：
 * 1. 工序节点树去掉最外层「项目: 名称（路径）」与「活跃工程」框，周期直接从顶层排；折线图默认只画当前周期，随项目切换重置；
 * 2. 变长页面（工序节点树、原始事实记录、消息与业务问答、工作计划书、成品与证据、Git提交记录、成员与分工）默认只展开当前段，更早项收成一行；
 * 3. 同一组条目超过 20 条时先显示 20 条，底下显示「还有 N 项」，点击每次多显示 20 条；搜索与筛选面向全量数据并自动展开命中组。
 * 单文件严格控制在 500 行以内。
 */
(function initListCollapseExtension() {
  'use strict';

  const PAGE_CHUNK_SIZE = 20;

  /** 初始化示例项目历史周期、阶段与超过 20 条的同组示例数据（仅内存扩展，不改写真实库） */
  function enrichMockDataForCollapse() {
    if (typeof MOCK_PROJECTS === 'undefined' || !MOCK_PROJECTS['proj-alpha']) return;
    const alpha = MOCK_PROJECTS['proj-alpha'];
    if (alpha._collapseEnriched) return;
    alpha._collapseEnriched = true;

    const c01Nodes = Array.from({ length: 25 }, (_, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const role = idx % 3 === 0 ? 'planner' : (idx % 2 === 0 ? 'backend' : 'frontend');
      const roleName = role === 'planner' ? '计划方' : (role === 'backend' ? '后端施工' : '前端施工');
      const assignee = role === 'planner' ? 'Codex 计划智能体' : (role === 'backend' ? 'dsh' : '反重力');
      return {
        id: `C01-NODE-${num}`, title: `C01 基础采集与联调工序 #${num}`, period: '2026-10-15',
        stageId: 'stage-c01-s1', stageName: '阶段 C01-S01: 采集插件与本地服务闭环',
        role, roleName, roleColor: role, assignee, model: '历史模型归档', appointmentId: 'ROL-C01-HIST',
        timeline: { planStart: '2026-10-11', planEnd: '2026-10-19', actualStart: '2026-10-11', actualEnd: '2026-10-19', progressPercent: 100 },
        status: 'completed', timeBucket: 'past', isCurrent: false, isEarlierCycle: true,
        summary: { received: 'C01 阶段交接单', delivered: `C01 工序 #${num} 验收归档记录`, evidenceHash: 'c01hist...' },
        inputs: [], outputs: [], relatedRecords: [], relatedPlanId: 'PLN-20261012-001'
      };
    });
    const c00Nodes = [{
      id: 'C00-NODE-01', title: 'C00 立项预研与目录约定初稿', period: '2026-10-05',
      stageId: 'stage-c00-s1', stageName: '阶段 C00-S01: 预研探索',
      role: 'planner', roleName: '计划方', roleColor: 'planner', assignee: 'Codex 计划智能体', model: 'Codex-2026', appointmentId: 'ROL-PLN-001',
      timeline: { planStart: '2026-10-01', planEnd: '2026-10-08', actualStart: '2026-10-01', actualEnd: '2026-10-08', progressPercent: 100 },
      status: 'completed', timeBucket: 'past', isCurrent: false, isEarlierCycle: true,
      summary: { received: '项目初始构想', delivered: 'BRD v0.1 初稿', evidenceHash: 'c00hist...' },
      inputs: [], outputs: [], relatedRecords: [], relatedPlanId: 'PLN-20261005-001'
    }];

    alpha.cycles = [
      { id: 'cycle-c02', name: '2026年度 / 第二周期 (C02: 架构与草案)', period: '2026-10-21 ~ 2026-10-24', status: 'in_progress', statusLabel: '当前周期', stageIds: ['stage-s00', 'stage-s01', 'stage-s02'] },
      { id: 'cycle-c01', name: '2026年度 / 第一周期 (C01: 基础采集与监控闭环)', period: '2026-10-10 ~ 2026-10-20', status: 'completed', statusLabel: '已结束', stageIds: ['stage-c01-s1'] },
      { id: 'cycle-c00', name: '2026年度 / 预研周期 (C00: 原型探索)', period: '2026-10-01 ~ 2026-10-09', status: 'completed', statusLabel: '已结束', stageIds: ['stage-c00-s1'] }
    ];
    alpha.stages = [
      { id: 'stage-s00', name: '阶段 S00: 需求主体与页面信息架构定稿', cycle: 'C02', cycleId: 'cycle-c02', period: '2026-10-21', status: 'completed', statusLabel: '已结束', nodeIds: ['C02-PLN-001'] },
      { id: 'stage-s01', name: '阶段 S01: 页面草案制作与真实联动复跑', cycle: 'C02', cycleId: 'cycle-c02', period: '2026-10-21 ~ 2026-10-24', status: 'in_progress', statusLabel: '进行中', nodeIds: ['C02-UI-001', 'C01-BE-LINK-002'] },
      { id: 'stage-s02', name: '阶段 S02: 只读复核与用户逐页确认', cycle: 'C02', cycleId: 'cycle-c02', period: '2026-10-24 ~', status: 'pending', statusLabel: '未开始', nodeIds: ['C02-PLN-002', 'C02-BE-001'] },
      { id: 'stage-c01-s1', name: '阶段 C01-S01: 采集插件与本地服务闭环', cycle: 'C01', cycleId: 'cycle-c01', period: '2026-10-10 ~ 2026-10-20', status: 'completed', statusLabel: '已结束', nodeIds: c01Nodes.map(n => n.id) },
      { id: 'stage-c00-s1', name: '阶段 C00-S01: 预研探索', cycle: 'C00', cycleId: 'cycle-c00', period: '2026-10-01 ~ 2026-10-09', status: 'completed', statusLabel: '已结束', nodeIds: c00Nodes.map(n => n.id) }
    ];
    alpha.nodes = [...alpha.nodes, ...c01Nodes, ...c00Nodes];

    alpha.rawRecords.forEach(r => { r.isEarlierCycle = r.id === 'REC-20261019-OLD32'; });
    const extraCurrentRecords = Array.from({ length: 19 }, (_, idx) => {
      const num = String(idx + 6).padStart(2, '0');
      const min = String(30 + (idx % 25)).padStart(2, '0');
      return {
        id: `REC-20261021-${num}`, tool: idx % 2 === 0 ? 'dsh 监控插件 v0.2.7' : '文件系统监听器', session: `ses_20261021_c02_${num}`,
        occurredAt: `2026-10-21 20:${min}:10 (北京时间)`, receivedAt: `2026-10-21 20:${min}:11.000`, type: '文件产出事件',
        content: `记录 C02 页面草案与静态自检条目 #${num}`, displaySummary: `C02 页面草案过程记录 #${num}`,
        associatedNode: idx % 3 === 0 ? 'C02-PLN-001' : 'C02-UI-001', status: 'confirmed', statusText: '已确认归属', isEarlierCycle: false
      };
    });
    const extraEarlierRecords = Array.from({ length: 5 }, (_, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      return {
        id: `REC-20261018-H${num}`, tool: 'dsh 监控插件 v0.2.6', session: `ses_20261018_c01_${num}`,
        occurredAt: `2026-10-18 15:1${idx}:00 (北京时间)`, receivedAt: `2026-10-18 15:1${idx}:01.000`, type: '历史采集事件',
        content: `第一周期 C01 历史验证记录 #${num}`, displaySummary: `第一周期 C01 历史验证记录 #${num}`,
        associatedNode: 'C01-NODE-01', status: 'confirmed', statusText: '历史已归档', isEarlierCycle: true
      };
    });
    alpha.rawRecords = [
      ...alpha.rawRecords.filter(r => !r.isEarlierCycle),
      ...extraCurrentRecords,
      ...alpha.rawRecords.filter(r => r.isEarlierCycle),
      ...extraEarlierRecords
    ];

    alpha.plans.forEach(p => { p.isEarlierVersion = p.id !== 'PLN-20261021-001'; });
    alpha.plans.push({
      id: 'PLN-20261005-001', number: 'PLN-C00-001', title: '预研周期 (C00) 初始立项与目录约定草案',
      version: 'v1.0 归档', date: '2026-10-05', status: 'approved', statusLabel: '已归档',
      coveredStages: 'C00-S01', nodeCount: 1, author: 'Codex 计划智能体', isEarlierVersion: true,
      contentMarkdown: '## 预研周期计划归档\n已完成初始目录约定与角色边界定义。'
    });

    alpha.artifacts.forEach(a => { a.isEarlierCycle = a.stage !== 'C02'; });
  }

  /** 按当前项目重置展开与分段状态：默认只展开当前周期、当前阶段与当前组 */
  window.resetProjectCollapseState = function(projectId) {
    const proj = (typeof MOCK_PROJECTS !== 'undefined' && MOCK_PROJECTS[projectId]) || getProject();
    AppState.collapseState = {
      earlierCycles: false, rawEarlier: false, questionsAnswered: false,
      plansEarlier: false, artifactsEarlier: false, teamHistory: false, chunks: {}
    };
    if (!proj) return;
    const cycles = proj.cycles || [];
    const stages = proj.stages || [];
    const currentCycle = cycles[0];
    const expCycles = {};
    cycles.forEach((c, idx) => { expCycles[c.id] = idx === 0; });
    const expStages = {};
    const curStageIds = currentCycle?.stageIds || stages.map(s => s.id);
    const currentStageList = stages.filter(s => curStageIds.includes(s.id));
    const hasInProgress = currentStageList.some(s => s.status === 'in_progress');
    stages.forEach(s => {
      if (!curStageIds.includes(s.id)) expStages[s.id] = false;
      else if (hasInProgress) expStages[s.id] = s.status === 'in_progress';
      else expStages[s.id] = s.id === currentStageList[0]?.id;
    });
    if (AppState.nodeTreeFilter) {
      AppState.nodeTreeFilter.expandedCycles = expCycles;
      AppState.nodeTreeFilter.expandedStages = expStages;
    }
  };

  window.getChunkLimit = function(chunkKey) {
    const count = AppState.collapseState?.chunks?.[chunkKey] || 1;
    return PAGE_CHUNK_SIZE * count;
  };

  window.loadMoreListChunk = function(chunkKey) {
    if (!AppState.collapseState) window.resetProjectCollapseState(AppState.currentProjectId);
    const cur = AppState.collapseState.chunks[chunkKey] || 1;
    AppState.collapseState.chunks[chunkKey] = cur + 1;
    if (AppState.currentPage === 'nodetree') updateNodeTreeBody();
    else if (AppState.currentPage === 'raw-records') updateRawRecordsTable();
    else renderCurrentView();
  };

  window.sliceListWithMore = function(items, chunkKey, renderFn, unit = '项') {
    const limit = window.getChunkLimit(chunkKey);
    const visible = items.slice(0, limit);
    const remain = items.length - visible.length;
    return visible.map(renderFn).join('') + (remain > 0
      ? `<button type="button" class="more-items-bar" onclick="loadMoreListChunk('${chunkKey}')">还有 ${remain} ${unit}</button>`
      : '');
  };

  window.toggleCollapseGroup = function(groupKey) {
    if (!AppState.collapseState) window.resetProjectCollapseState(AppState.currentProjectId);
    AppState.collapseState[groupKey] = !AppState.collapseState[groupKey];
    if (AppState.currentPage === 'nodetree') updateNodeTreeBody();
    else if (AppState.currentPage === 'raw-records') updateRawRecordsTable();
    else renderCurrentView();
  };

  window.handleQuestionSearchInput = function(val) {
    AppState.questionSearch = val;
    renderCurrentView();
    const input = document.getElementById('questions-search-input');
    if (input) {
      input.focus();
      const len = input.value.length;
      input.setSelectionRange(len, len);
    }
  };

  const prevSwitchProject = window.switchProject;
  window.switchProject = function(projectId) {
    const keepViewMode = AppState.nodeTreeFilter?.viewMode || 'linegraph';
    AppState.questionSearch = '';
    prevSwitchProject(projectId);
    if (projectId !== 'proj-broken' && AppState.nodeTreeFilter) {
      AppState.nodeTreeFilter.viewMode = keepViewMode;
      window.resetProjectCollapseState(projectId);
      renderCurrentView();
    }
  };

  function hasActiveNodeTreeFilter() {
    const f = AppState.nodeTreeFilter;
    return Boolean(f && (f.role !== 'all' || f.status !== 'all' || f.time !== 'all' || (f.search && f.search.trim() !== '')));
  }

  window.toggleCycleExpand = function(cycleId) {
    AppState.nodeTreeFilter.expandedCycles[cycleId] = !Boolean(AppState.nodeTreeFilter.expandedCycles[cycleId]);
    updateNodeTreeBody();
  };

  window.toggleStageExpand = function(stageId) {
    AppState.nodeTreeFilter.expandedStages[stageId] = !Boolean(AppState.nodeTreeFilter.expandedStages[stageId]);
    updateNodeTreeBody();
  };

  const origRenderNodeTreeView = window.renderNodeTreeView;
  window.renderNodeTreeView = function() {
    const html = origRenderNodeTreeView();
    if (html.includes('empty-state-card')) return html;
    return `<div style="display:flex; flex-direction:column; gap:12px;"><div class="page-title-row"><h1 class="page-title">工序节点树</h1></div>${html}</div>`;
  };

  function renderCycleBlock(proj, cycle, stages, selectedNode, filterActive) {
    const cycleStages = stages.filter(st => cycle.stageIds ? cycle.stageIds.includes(st.id) : true);
    const hasMatchedInCycle = cycleStages.some(st => proj.nodes.some(n => st.nodeIds.includes(n.id) && isNodeMatched(n)));
    const isCycleExpanded = filterActive ? hasMatchedInCycle : Boolean(AppState.nodeTreeFilter.expandedCycles[cycle.id]);
    return `
      <div class="tree-cycle-group">
        <div class="tree-cycle-header" onclick="toggleCycleExpand('${cycle.id}')">
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="font-size:10px;">${isCycleExpanded ? '▼' : '▶'}</span>
            <span><strong>周期: ${escapeHtml(cycle.name)}</strong></span>
            <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(cycle.period)})</span>
          </div>
          <span class="badge ${cycle.status === 'in_progress' ? 'badge-status-present' : 'badge-status-past'}">${escapeHtml(cycle.statusLabel || '当前周期')}</span>
        </div>
        ${isCycleExpanded ? cycleStages.map(st => {
          const stageNodes = proj.nodes.filter(n => st.nodeIds.includes(n.id)).filter(isNodeMatched);
          const isStageExpanded = filterActive ? stageNodes.length > 0 : Boolean(AppState.nodeTreeFilter.expandedStages[st.id]);
          const renderNodeRow = node => `
            <div class="tree-node-item ${node.id === selectedNode?.id ? 'selected' : ''}" id="tree-node-${node.id}" onclick="selectNodeInTree('${node.id}')">
              <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-weight:600; font-size:15px; color:var(--text-main);">${escapeHtml(node.title)}</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                ${node.status === 'completed' ? '<span class="badge badge-status-past">✓ 已验收</span>' :
                  node.status === 'in_progress' ? '<span class="badge badge-status-present">▶ 进行中</span>' :
                  '<span class="badge badge-status-future">○ 未开始</span>'}
                <span style="font-size:11px; color:var(--text-dim);">${escapeHtml(node.assignee)}</span>
              </div>
            </div>`;
          return `
            <div class="tree-stage-group">
              <div class="tree-stage-header" onclick="toggleStageExpand('${st.id}')">
                <div style="display:flex; align-items:center; gap:6px;">
                  <span style="font-size:10px;">${isStageExpanded ? '▼' : '▶'}</span>
                  <span><strong>阶段: ${escapeHtml(st.name)}</strong></span>
                  <span style="font-weight:normal; color:var(--text-muted); font-size:11px;">(${escapeHtml(st.period)})</span>
                </div>
                <span class="badge ${st.status === 'in_progress' ? 'badge-status-present' : (st.status === 'completed' ? 'badge-status-past' : 'badge-status-future')}">
                  ${escapeHtml(st.statusLabel || '进行中')} · ${stageNodes.length} 项
                </span>
              </div>
              ${isStageExpanded ? `
                <div class="tree-stage-nodes">
                  ${stageNodes.length > 0
                    ? window.sliceListWithMore(stageNodes, `stage-${st.id}`, renderNodeRow, '项')
                    : '<div style="padding:8px 12px; color:var(--text-muted); font-size:12px;">(当前筛选条件下无工序节点)</div>'}
                </div>` : ''}
            </div>`;
        }).join('') : ''}
      </div>`;
  }

  // 重写 P03 树列表与折线图主体：去掉最外层项目名框；折线图默认只画当前周期
  window.renderNodeTreeBodyContent = function(proj, selectedNode) {
    const stages = proj.stages || [{ id: 'default-stage', name: '默认阶段', nodeIds: proj.nodes.map(n => n.id), period: '当前周期' }];
    const cycles = proj.cycles || [{ id: 'default-cycle', name: proj.currentCycle || '默认周期', period: '当前周期', statusLabel: '当前周期', stageIds: stages.map(s => s.id) }];
    const currentCycle = cycles[0];
    const earlierCycles = cycles.slice(1);
    const filterActive = hasActiveNodeTreeFilter();

    if (AppState.nodeTreeFilter.viewMode === 'list') {
      const earlierMatched = filterActive && earlierCycles.some(c => {
        const cStages = stages.filter(st => c.stageIds ? c.stageIds.includes(st.id) : false);
        return cStages.some(st => proj.nodes.some(n => st.nodeIds.includes(n.id) && isNodeMatched(n)));
      });
      const showEarlierCycles = earlierMatched || Boolean(AppState.collapseState?.earlierCycles);
      return `
        <div class="tree-list-container" id="tree-list-scroll-container">
          ${currentCycle ? renderCycleBlock(proj, currentCycle, stages, selectedNode, filterActive) : ''}
          ${earlierCycles.length > 0 ? `
            <button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('earlierCycles')">
              <span>${showEarlierCycles ? '▼' : '▶'} 更早的周期 · ${earlierCycles.length} 个</span>
              <span class="secondary-text">${showEarlierCycles ? '收起' : '展开'}</span>
            </button>
            ${showEarlierCycles ? earlierCycles.map(c => renderCycleBlock(proj, c, stages, selectedNode, filterActive)).join('') : ''}
          ` : ''}
        </div>`;
    }

    const currentStages = stages.filter(st => !currentCycle?.stageIds || currentCycle.stageIds.includes(st.id));
    const currentNodeIds = new Set(currentStages.flatMap(st => st.nodeIds));
    const currentCycleProj = Object.assign({}, proj, {
      nodes: proj.nodes.filter(n => currentNodeIds.has(n.id))
    });
    return renderProcessGraph(currentCycleProj, selectedNode, currentStages);
  };

  // 重写 P08 单行渲染：去掉第二列外侧确认状态换行，把「已确认 / 待核对」与「修改归属 / 确认归属」排到右侧同一行、垂直居中、间距 8px
  window.renderRecordRow = function(rec, proj) {
    const pending = rec.status === 'pending';
    const node = proj.nodes.find(n => n.id === rec.associatedNode);
    const locked = AppState.scenario === 'no_permission';
    const date = shortDate(rec.occurredAt);
    return `<tr data-record-id="${escapeHtml(rec.id)}">
      <td class="record-time"><span class="record-primary">${escapeHtml(date.split(' ')[0])}</span><span class="record-secondary">${escapeHtml(date.split(' ')[1] || '发生时间未知')}</span></td>
      <td><strong class="record-summary record-primary" title="${escapeHtml(recordSummary(rec))}">${escapeHtml(recordSummary(rec))}</strong>
        <details class="record-details"><summary>${escapeHtml(rec.type)} · 查看原文</summary>
          <p>${escapeHtml(rec.content)}</p>
          <dl><dt>记录编号</dt><dd>${escapeHtml(rec.id)}</dd><dt>来源</dt><dd>${escapeHtml(rec.tool)}</dd>
            <dt>会话</dt><dd>${escapeHtml(rec.session)}</dd><dt>发生时间</dt><dd>${escapeHtml(rec.occurredAt)}</dd>
            <dt>接收时间</dt><dd>${escapeHtml(rec.receivedAt)}</dd><dt>归属</dt><dd>${escapeHtml(rec.associatedNode)}</dd></dl>
          ${pending ? '' : `<button class="btn-subtle" data-view-action="mark-pending" data-id="${escapeHtml(rec.id)}" ${locked ? 'disabled' : ''}>设为待核对</button>`}
        </details>
      </td>
      <td>${escapeHtml(rec.tool.replace(/\s*v\d[\d.]*/g, '').replace(/\s*[（(].*?[）)]/g, ''))}</td>
      <td><div class="record-assignment"><div class="record-primary">${node ? `<button class="text-link record-task" data-view-action="node-detail" data-id="${escapeHtml(node.id)}" title="${escapeHtml(node.title)}">${escapeHtml(node.title)}</button>` : `<span>${pending ? '尚未确认归属' : '历史工序'}</span>`}</div></div></td>
      <td class="record-action"><div class="record-action-group"><span class="record-secondary record-status-inline ${pending ? 'pending' : ''}">${pending ? '待核对' : '已确认'}</span><button class="btn-subtle" data-view-action="${pending ? 'confirm-record' : 'reassign-record'}" data-id="${escapeHtml(rec.id)}" ${locked ? 'disabled' : ''}>${pending ? '确认归属' : '修改归属'}</button></div></td>
    </tr>`;
  };

  // 重写 P08 原始事实记录表格：先显示当前周期（超过20条分段「还有 N 项」），更早周期收成「更早的记录 · N 条」
  window.renderRawRecordsTableContent = function(proj) {
    let recordsToShow = proj.rawRecords;
    if (AppState.rawRecordsTab === 'pending') {
      recordsToShow = proj.rawRecords.filter(r => r.status === 'pending');
    }
    const q = (AppState.rawRecordsSearch || '').toLowerCase().trim();
    if (q) {
      recordsToShow = recordsToShow.filter(r => r.content.toLowerCase().includes(q) || recordSummary(r).toLowerCase().includes(q) || r.id.toLowerCase().includes(q) || r.tool.toLowerCase().includes(q));
    }
    if (recordsToShow.length === 0) {
      return `<div class="table-responsive records-table-wrap"><table class="data-table records-table"><thead><tr><th>发生时间</th><th>记录</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead><tbody><tr><td colspan="5" class="table-empty">暂无匹配的原始记录</td></tr></tbody></table></div>`;
    }
    const currentRecords = recordsToShow.filter(r => !r.isEarlierCycle);
    const earlierRecords = recordsToShow.filter(r => r.isEarlierCycle);
    const showEarlier = Boolean(q && earlierRecords.length > 0) || Boolean(AppState.collapseState?.rawEarlier);
    const curLimit = window.getChunkLimit('raw-current');
    const curVisible = currentRecords.slice(0, curLimit);
    const curRemain = currentRecords.length - curVisible.length;
    const earLimit = window.getChunkLimit('raw-earlier');
    const earVisible = earlierRecords.slice(0, earLimit);
    const earRemain = earlierRecords.length - earVisible.length;

    return `
      <div class="table-responsive records-table-wrap">
        <table class="data-table records-table">
          <colgroup><col style="width:13%"><col style="width:32%"><col style="width:15%"><col style="width:25%"><col style="width:15%"></colgroup>
          <thead><tr><th>发生时间</th><th>记录</th><th>来源</th><th>所属任务</th><th>操作</th></tr></thead>
          <tbody>${curVisible.length ? curVisible.map(rec => renderRecordRow(rec, proj)).join('') : '<tr><td colspan="5" class="table-empty">当前周期暂无匹配记录</td></tr>'}</tbody>
        </table>
      </div>
      ${curRemain > 0 ? `<button type="button" class="more-items-bar" onclick="loadMoreListChunk('raw-current')">还有 ${curRemain} 项</button>` : ''}
      ${earlierRecords.length > 0 ? `
        <button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('rawEarlier')">
          <span>${showEarlier ? '▼' : '▶'} 更早的记录 · ${earlierRecords.length} 条</span>
          <span class="secondary-text">${showEarlier ? '收起' : '展开'}</span>
        </button>
        ${showEarlier ? `
          <div class="table-responsive records-table-wrap" style="margin-top:8px;">
            <table class="data-table records-table">
              <colgroup><col style="width:13%"><col style="width:32%"><col style="width:15%"><col style="width:25%"><col style="width:15%"></colgroup>
              <tbody>${earVisible.map(rec => renderRecordRow(rec, proj)).join('')}</tbody>
            </table>
          </div>
          ${earRemain > 0 ? `<button type="button" class="more-items-bar" onclick="loadMoreListChunk('raw-earlier')">还有 ${earRemain} 项</button>` : ''}
        ` : ''}
      ` : ''}`;
  };

  // 重写 P06 成品与证据：当前周期留在前面，「更早的成品 · N 项」收起
  const origRenderArtifactsView = window.renderArtifactsView;
  window.renderArtifactsView = function() {
    const proj = getProject();
    if (AppState.scenario === 'empty' || proj.artifacts.length === 0) return origRenderArtifactsView();
    const filteredArtifacts = proj.artifacts.filter(a => {
      if (AppState.artifactFilter.stage !== 'all' && a.stage !== AppState.artifactFilter.stage) return false;
      if (AppState.artifactFilter.type !== 'all' && a.type !== AppState.artifactFilter.type) return false;
      if (AppState.artifactFilter.node !== 'all' && a.nodeId !== AppState.artifactFilter.node) return false;
      return true;
    });
    const currentArtifacts = filteredArtifacts.filter(a => !a.isEarlierCycle);
    const earlierArtifacts = filteredArtifacts.filter(a => a.isEarlierCycle);
    const filterMatchesEarlier = (AppState.artifactFilter.stage !== 'all' || AppState.artifactFilter.node !== 'all' || AppState.artifactFilter.type !== 'all') && earlierArtifacts.length > 0;
    const showEarlier = filterMatchesEarlier || Boolean(AppState.collapseState?.artifactsEarlier);
    const selectedArtifact = filteredArtifacts.find(a => a.id === AppState.selectedArtifactId) || filteredArtifacts[0] || proj.artifacts[0];
    const renderArtRow = art => `
      <tr class="${art.id === selectedArtifact.id ? 'selected' : ''}">
        <td><button class="text-link file-name" onclick="previewArtifact('${art.id}')">${escapeHtml(art.title.replace(/^[A-Z]+-\d+-\d+\s+/, ''))}</button><span class="secondary-text file-type">${escapeHtml(art.typeName)}</span></td>
        <td>${escapeHtml(art.author.split(' (')[0])}</td>
        <td>${escapeHtml(shortDate(art.createdAt))}</td>
        <td><button class="btn-subtle" onclick="previewArtifact('${art.id}')">${art.id === selectedArtifact.id ? '正在看' : '查看'}</button></td>
      </tr>`;
    const curNodes = proj.nodes.filter(n => !n.isEarlierCycle);

    return `
      <div class="evidence-container">
        <div class="page-title-row"><div><h1 class="page-title">成品与证据</h1></div></div>
        <div class="evidence-filter-bar">
          <div style="display:flex; align-items:center; gap:6px;"><label style="font-size:12px; color:var(--text-muted);">筛选阶段:</label>
            <select onchange="handleArtifactStageFilter(this.value)">
              <option value="all" ${AppState.artifactFilter.stage === 'all' ? 'selected' : ''}>所有阶段</option>
              <option value="C02" ${AppState.artifactFilter.stage === 'C02' ? 'selected' : ''}>第二周期 (C02)</option>
              <option value="C01" ${AppState.artifactFilter.stage === 'C01' ? 'selected' : ''}>第一周期 (C01)</option>
            </select>
          </div>
          <div style="display:flex; align-items:center; gap:6px;"><label style="font-size:12px; color:var(--text-muted);">所属节点:</label>
            <select onchange="handleArtifactNodeFilter(this.value)">
              <option value="all" ${AppState.artifactFilter.node === 'all' ? 'selected' : ''}>全部工序节点</option>
              ${curNodes.map(n => `<option value="${escapeHtml(n.id)}" ${AppState.artifactFilter.node === n.id ? 'selected' : ''}>${escapeHtml(n.title)}</option>`).join('')}
            </select>
          </div>
          <div style="display:flex; align-items:center; gap:6px;"><label style="font-size:12px; color:var(--text-muted);">文件类型:</label>
            <select onchange="handleArtifactTypeFilter(this.value)">
              <option value="all" ${AppState.artifactFilter.type === 'all' ? 'selected' : ''}>所有类型</option>
              <option value="markdown" ${AppState.artifactFilter.type === 'markdown' ? 'selected' : ''}>Markdown 设计/交接规范</option>
              <option value="text" ${AppState.artifactFilter.type === 'text' ? 'selected' : ''}>文本测试日志</option>
              <option value="binary" ${AppState.artifactFilter.type === 'binary' ? 'selected' : ''}>打包固件/二进制文件</option>
            </select>
          </div>
          <span style="margin-left:auto; font-size:12px; color:var(--text-muted);">当前周期 ${currentArtifacts.length} 项${earlierArtifacts.length ? ` · 更早 ${earlierArtifacts.length} 项` : ''}</span>
        </div>
        <div class="table-responsive evidence-table-wrap">
          <table class="data-table evidence-table">
            <colgroup><col style="width:47%"><col style="width:21%"><col style="width:21%"><col style="width:11%"></colgroup>
            <thead><tr><th>文件</th><th>提交人</th><th>时间</th><th>操作</th></tr></thead>
            <tbody>${currentArtifacts.length ? currentArtifacts.map(renderArtRow).join('') : '<tr><td colspan="4" class="table-empty">没有符合筛选条件的文件</td></tr>'}</tbody>
          </table>
        </div>
        ${earlierArtifacts.length > 0 ? `
          <button type="button" class="collapse-group-bar" onclick="toggleCollapseGroup('artifactsEarlier')">
            <span>${showEarlier ? '▼' : '▶'} 更早的成品 · ${earlierArtifacts.length} 项</span>
            <span class="secondary-text">${showEarlier ? '收起' : '展开'}</span>
          </button>
          ${showEarlier ? `<div class="table-responsive evidence-table-wrap" style="margin-top:8px;"><table class="data-table evidence-table"><colgroup><col style="width:47%"><col style="width:21%"><col style="width:21%"><col style="width:11%"></colgroup><tbody>${earlierArtifacts.map(renderArtRow).join('')}</tbody></table></div>` : ''}
        ` : ''}
        ${filteredArtifacts.length ? `
          <section class="artifact-reader">
            <div class="artifact-reader-heading"><h2>文件预览</h2><button class="btn-subtle" onclick="navigateTo('node-detail', { nodeId: '${selectedArtifact.nodeId}' })">查看所属任务 →</button></div>
            <details class="artifact-metadata"><summary>文件信息与完整校验值</summary><dl>
              <dt>文件名</dt><dd>${escapeHtml(selectedArtifact.title)}</dd><dt>大小</dt><dd>${escapeHtml(selectedArtifact.size)}</dd>
              <dt>提交任职</dt><dd>${escapeHtml(selectedArtifact.author)}</dd><dt>SHA-256</dt><dd><code>${escapeHtml(selectedArtifact.sha256)}</code></dd>
            </dl></details>
            ${selectedArtifact.previewable ? selectedArtifact.type === 'markdown'
              ? `<article class="markdown-rendered-view">${renderMarkdownToHtml(selectedArtifact.previewContent)}</article>`
              : `<pre class="artifact-text">${escapeHtml(selectedArtifact.previewContent)}</pre>`
              : `<div class="artifact-unavailable"><strong>此文件不能直接预览</strong><p>${escapeHtml(selectedArtifact.previewContent)}</p><button class="btn-secondary" onclick="showMockFolderModal('${selectedArtifact.title}')">在文件夹中定位（演示）</button></div>`}
          </section>` : ''}
      </div>`;
  };

  // P07 Git 提交记录：按钮统一为「还有 N 条」
  const origRenderGitView = window.renderGitView;
  window.renderGitView = function() {
    return origRenderGitView().replace(/加载更多（剩余\s*(\d+)\s*条）/g, '还有 $1 条');
  };

  // P09 成员与分工：当前在岗展开，「任职历史 · N 条」收起
  const prevRenderTeamView = window.renderTeamView;
  window.renderTeamView = function() {
    return prevRenderTeamView().replace(/<summary>过往任职\s*·\s*(\d+)\s*条<\/summary>/g, '<summary>任职历史 · $1 条</summary>');
  };

  enrichMockDataForCollapse();
  window.resetProjectCollapseState(AppState.currentProjectId || 'proj-alpha');
})();
