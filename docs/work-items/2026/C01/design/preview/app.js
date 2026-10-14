/**
 * ==========================================================================
 * C01 UI 交互原型控制器 (app.js - v0.5 浙里办风格·舒展亲切版)
 * - 纯白底与浙里办风格配套脚本，全面移除表情包，文辞直白亲切
 * - 抽屉面板按需展开/收起、视图切换、计划版本切换与 6 类边界状态模拟
 * ==========================================================================
 */

// 1. 视图切换
function switchView(viewId) {
  document.querySelectorAll('.view-panel').forEach(function(el) {
    el.classList.add('hidden');
  });
  const target = document.getElementById(viewId);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(function(btn) {
    btn.classList.remove('active');
  });
  const activeBtn = document.getElementById('nav-' + viewId);
  if (activeBtn) activeBtn.classList.add('active');
}

// 2. 技术详情抽屉按需展开/收起
function toggleDrawer() {
  const drawer = document.getElementById('tech-drawer');
  if (drawer) {
    drawer.classList.toggle('collapsed');
  }
}

function openDrawerForObs(obsId) {
  const drawer = document.getElementById('tech-drawer');
  if (drawer) {
    drawer.classList.remove('collapsed');
  }
}

// 3. 计划版本切换 (当前活动 v0.2 vs 历史快照只读 v0.1)
function setPlanVersion(version) {
  const banner = document.getElementById('plan-history-banner');
  const btn02 = document.getElementById('btn-ver-v02');
  const btn01 = document.getElementById('btn-ver-v01');

  if (version === 'v0.1') {
    if (banner) banner.classList.remove('hidden');
    if (btn01) btn01.classList.add('btn-primary');
    if (btn02) btn02.classList.remove('btn-primary');
  } else {
    if (banner) banner.classList.add('hidden');
    if (btn02) btn02.classList.add('btn-primary');
    if (btn01) btn01.classList.remove('btn-primary');
  }
}

// 3.1 计划文件排版展现状态切换 (格式化排版视图 vs 纯文本源码)
function togglePlanDocMode(mode) {
  const formattedEl = document.getElementById('plan-formatted-view');
  const rawEl = document.getElementById('plan-raw-view');
  const btnFmt = document.getElementById('btn-doc-formatted');
  const btnRaw = document.getElementById('btn-doc-raw');

  if (mode === 'raw') {
    if (formattedEl) formattedEl.classList.add('hidden');
    if (rawEl) rawEl.classList.remove('hidden');
    if (btnRaw) btnRaw.classList.add('btn-primary');
    if (btnFmt) btnFmt.classList.remove('btn-primary');
  } else {
    if (formattedEl) formattedEl.classList.remove('hidden');
    if (rawEl) rawEl.classList.add('hidden');
    if (btnFmt) btnFmt.classList.add('btn-primary');
    if (btnRaw) btnRaw.classList.remove('btn-primary');
  }
}

// 4. 观测记录 Tab 切换 (已归属记录 vs 待核对隔离队列)
function setObsTab(type) {
  const tabAssigned = document.getElementById('tab-obs-assigned');
  const tabUnassigned = document.getElementById('tab-obs-unassigned');
  const table = document.getElementById('obs-table-container');
  const queue = document.getElementById('unassigned-queue-view');

  if (type === 'unassigned') {
    tabUnassigned.classList.add('btn-primary');
    tabAssigned.classList.remove('btn-primary');
    table.classList.add('hidden');
    queue.classList.remove('hidden');
  } else {
    tabAssigned.classList.add('btn-primary');
    tabUnassigned.classList.remove('btn-primary');
    table.classList.remove('hidden');
    queue.classList.add('hidden');
  }
}

// 5. 通用模态弹窗
function showModal(title, contentHtml) {
  const overlay = document.getElementById('modal-overlay');
  const titleEl = document.getElementById('modal-title');
  const bodyEl = document.getElementById('modal-body');
  if (titleEl) titleEl.innerText = title;
  if (bodyEl) bodyEl.innerHTML = contentHtml;
  if (overlay) overlay.classList.remove('hidden');
}

function closeModal() {
  const overlay = document.getElementById('modal-overlay');
  if (overlay) overlay.classList.add('hidden');
}

// 6. 系统状态模拟联动 (直白亲切提示)
function onSimulateStateChange(e) {
  const state = e.target.value;
  const banner = document.getElementById('global-offline-banner');
  const statusLight = document.getElementById('top-status-indicator');

  if (state === 'offline') {
    if (banner) banner.classList.remove('hidden');
    if (statusLight) {
      statusLight.innerHTML = '<span class="dot-status dot-red"></span><span style="color:var(--danger-text)">后台连接中断</span>';
    }
  } else {
    if (banner) banner.classList.add('hidden');
    if (statusLight) {
      statusLight.innerHTML = '<span class="dot-status dot-green"></span><span style="color:var(--success-text)">本地服务已就绪</span>';
    }
  }

  if (state === 'conflict') {
    showModal(
      '发现设置冲突',
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<p style="color:var(--sunshine-text);font-weight:600">其他操作已更新了该项设置（当前版本已变更为 rev.3）。</p>' +
      '<p style="color:var(--text-secondary)">系统已为您完整保留未保存的输入内容，请重新查看差异后再做保存。</p>' +
      '<div class="mono" style="background:#f8fafc;padding:6px;border-radius:4px;border:1px solid var(--border)">状态编码: CONFLICT_VERSION (409)</div>' +
      '</div>'
    );
  } else if (state === 'pending-save') {
    showModal(
      '正在确认保存结果',
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<p style="color:var(--primary);font-weight:600">保存请求已发出，正在确认是否保存成功。</p>' +
      '<p style="color:var(--text-secondary)">正在核对写入状态，请稍候，请勿重复点击保存或刷新页面。</p>' +
      '</div>'
    );
  } else if (state === 'permission-denied') {
    showModal(
      '访问受限',
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<p style="color:var(--danger);font-weight:600">所选路径超出您允许访问的文件夹范围。</p>' +
      '<p style="color:var(--text-secondary)">请通过系统选择器重新授权允许查看的文件夹。</p>' +
      '</div>'
    );
  } else if (state === 'empty') {
    switchView('page-setup');
  }
}

// 7. 交互动作模拟
function simChooseDir() {
  showModal(
    '选择允许查看的文件夹',
    '<p>系统将打开文件夹选择器。确认后仅向本地服务传递该文件夹的授权引用。若取消选择，将保持现有配置不变。</p>'
  );
}

function simSaveConfig() {
  showModal(
    '设置保存成功',
    '<p style="color:var(--success-text);font-weight:600">本地设置已成功保存！</p>' +
    '<p class="mono" style="color:var(--text-muted);margin-top:6px;">当前权威版本: rev.4</p>'
  );
}

function simDisableRole(roleId) {
  showModal(
    '停用角色确认 (' + roleId + ')',
    '<div style="display:flex;flex-direction:column;gap:8px;">' +
    '<p style="color:var(--sunshine-text);font-weight:600">停用角色仅阻止为该角色安排新人员！</p>' +
    '<p style="color:var(--text-secondary)">已有任职人员不受影响，历史记录也不会被改写。已安排的任职人员可手动结束或等待到期。</p>' +
    '</div>'
  );
}

function simEndAssignment(asgId) {
  showModal(
    '结束任职确认 (' + asgId + ')',
    '<div style="display:flex;flex-direction:column;gap:8px;">' +
    '<p style="color:var(--danger);font-weight:600">确认结束该项任职安排吗？</p>' +
    '<p style="color:var(--text-secondary)">系统将记录结束时点。此前产生的工作记录仍属于原执行人员，历史不会被追溯修改。</p>' +
    '</div>'
  );
}

function simBindRun() {
  showModal(
    '会话与阶段关联成功',
    '<p style="color:var(--purple-text);font-weight:600">关联关系已生效！</p>' +
    '<p style="color:var(--text-secondary);margin-top:6px;">界面已标记“人工关联”。该会话新产生的工作记录将自动归属至目标阶段。</p>'
  );
}

function simTray() {
  showModal(
    '最小化到系统托盘',
    '<p style="color:var(--primary);font-weight:600">窗口已最小化到 Windows 托盘后台运行。</p>' +
    '<p style="color:var(--text-secondary);margin-top:6px;">本地监控与服务继续运行，随时可通过托盘图标重新唤起界面。</p>'
  );
}

function simExit() {
  showModal(
    '退出软件确认',
    '<div style="display:flex;flex-direction:column;gap:8px;">' +
    '<p style="color:var(--danger);font-weight:600">退出将停止本过程跟踪器的本地采集进程。</p>' +
    '<p style="color:var(--text-secondary)">注意：退出本面板不会影响外部正在运行的开发工具。已保存的数据在下次启动时自动恢复。</p>' +
    '</div>'
  );
}

window.addEventListener('DOMContentLoaded', function() {
  const sel = document.getElementById('state-simulator-select');
  if (sel) sel.addEventListener('change', onSimulateStateChange);
});
