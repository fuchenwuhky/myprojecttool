/**
 * 项目进度助手 - 页面控制器
 */

// 1. 切换页面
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

// 2. 展开与收起详情面板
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

// 3. 计划版本切换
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

// 3.1 计划视图切换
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

// 4. 工作记录标签切换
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

// 5. 提示弹窗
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

// 6. 模拟状态切换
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
      statusLight.innerHTML = '<span class="dot-status dot-green"></span><span style="color:var(--success-text)">服务正常</span>';
    }
  }

  if (state === 'conflict') {
    showModal(
      '设置冲突',
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<p style="color:var(--sunshine-text);font-weight:600">其他操作更新了设置（版本已变更）。</p>' +
      '<p style="color:var(--text-secondary)">系统保留了您刚才输入的内容，请查看后再保存。</p>' +
      '</div>'
    );
  } else if (state === 'pending-save') {
    showModal(
      '正在保存',
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<p style="color:var(--primary);font-weight:600">保存请求已发出，正在确认结果。</p>' +
      '<p style="color:var(--text-secondary)">正在核对写入状态，请稍候，请勿重复点击。</p>' +
      '</div>'
    );
  } else if (state === 'permission-denied') {
    showModal(
      '访问受限',
      '<div style="display:flex;flex-direction:column;gap:8px;">' +
      '<p style="color:var(--danger);font-weight:600">所选路径超出允许查看的文件夹范围。</p>' +
      '<p style="color:var(--text-secondary)">请重新点击选择文件夹进行授权。</p>' +
      '</div>'
    );
  } else if (state === 'empty') {
    switchView('page-setup');
  }
}

// 7. 操作响应
function simChooseDir() {
  showModal(
    '选择文件夹',
    '<p>将打开文件夹选择窗口。选定后仅允许本软件查看该文件夹。取消选择保持原设置不变。</p>'
  );
}

function simSaveConfig() {
  showModal(
    '保存成功',
    '<p style="color:var(--success-text);font-weight:600">本地设置已成功保存！</p>' +
    '<p class="mono" style="color:var(--text-muted);margin-top:6px;">当前版本: 4</p>'
  );
}

function simDisableRole(roleId) {
  showModal(
    '停用分工确认',
    '<div style="display:flex;flex-direction:column;gap:8px;">' +
    '<p style="color:var(--sunshine-text);font-weight:600">停用后不能再为该项分工安排新人员。</p>' +
    '<p style="color:var(--text-secondary)">已经安排的人员不受影响，历史记录也不会改变。</p>' +
    '</div>'
  );
}

function simEndAssignment(asgId) {
  showModal(
    '结束安排确认',
    '<div style="display:flex;flex-direction:column;gap:8px;">' +
    '<p style="color:var(--danger);font-weight:600">确认结束这项安排吗？</p>' +
    '<p style="color:var(--text-secondary)">系统将记录结束时间。之前产生的工作记录仍属于原人员，不会被修改。</p>' +
    '</div>'
  );
}

function simBindRun() {
  showModal(
    '关联成功',
    '<p style="color:var(--purple-text);font-weight:600">关联已生效！</p>' +
    '<p style="color:var(--text-secondary);margin-top:6px;">该工具新产生的工作记录将自动归属到对应步骤中。</p>'
  );
}

function simTray() {
  showModal(
    '最小化到托盘',
    '<p style="color:var(--primary);font-weight:600">窗口已最小化到托盘后台运行。</p>' +
    '<p style="color:var(--text-secondary);margin-top:6px;">服务继续运行，点击托盘图标可重新打开界面。</p>'
  );
}

function simExit() {
  showModal(
    '退出软件',
    '<div style="display:flex;flex-direction:column;gap:8px;">' +
    '<p style="color:var(--danger);font-weight:600">退出将停止本地记录服务。</p>' +
    '<p style="color:var(--text-secondary)">注意：退出不会影响外部正在运行的工具。已保存的数据在下次启动时自动恢复。</p>' +
    '</div>'
  );
}

window.addEventListener('DOMContentLoaded', function() {
  const sel = document.getElementById('state-simulator-select');
  if (sel) sel.addEventListener('change', onSimulateStateChange);
});
