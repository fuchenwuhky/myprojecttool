/**
 * ==========================================================================
 * C01 UI 交互原型控制器 (app.js - v0.4 浙里办风格·明快温馨版)
 * - 纯白底与浙里办风格配套脚本，全面移除表情包，保持严谨工程术语
 * - 视图切换、计划版本切换、观测队列切换与 6 类异常状态模拟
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

// 2. 计划版本切换 (当前活动 v0.2 vs 历史快照只读 v0.1)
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

// 2.1 计划文件排版展现状态切换 (格式化排版视图 vs 纯文本源码)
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

// 3. 观测记录 Tab 切换 (已归属记录 vs 待核对隔离队列)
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

// 4. 通用模态弹窗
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

// 5. 系统状态模拟联动 (无表情包，专业提示)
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
      statusLight.innerHTML = '<span class="dot-status dot-green"></span><span style="color:var(--success-text)">后台服务已就绪</span>';
    }
  }

  if (state === 'conflict') {
    showModal(
      '检测到版本冲突 (CONFLICT_VERSION)',
      '<div style="display:flex;flex-direction:column;gap:6px;">' +
      '<p style="color:var(--sunshine-text);font-weight:600">其他进程已修改同一对象（预期版本 rev.2 已失效，服务端当前为 rev.3）。</p>' +
      '<p style="color:var(--text-secondary)">系统已完整保留当前未保存输入。您可以重新加载并逐项对比差异，禁止静默覆盖。</p>' +
      '<div class="mono" style="background:#f8fafc;padding:5px;border-radius:4px;border:1px solid var(--border)">错误编码: CONFLICT_VERSION (409)</div>' +
      '</div>'
    );
  } else if (state === 'pending-save') {
    showModal(
      '保存结果待确认 (Pending Confirmation)',
      '<div style="display:flex;flex-direction:column;gap:6px;">' +
      '<p style="color:var(--primary);font-weight:600">写请求已发出，尚未收到持久化确认结果。</p>' +
      '<p style="color:var(--text-secondary)">正在使用原请求编号 <span class="mono" style="color:var(--text-primary)">req-cfg-8812</span> 调用 operation.getResult 查询状态，请勿重复点击提交或刷新页面。</p>' +
      '</div>'
    );
  } else if (state === 'permission-denied') {
    showModal(
      '权限拒绝 (PERMISSION_DENIED)',
      '<div style="display:flex;flex-direction:column;gap:6px;">' +
      '<p style="color:var(--danger);font-weight:600">受限安全桥拒绝访问：所选路径超出用户明确授权的监控目录范围。</p>' +
      '<p style="color:var(--text-secondary)">请通过系统原生目录选择器重新授权。</p>' +
      '</div>'
    );
  } else if (state === 'empty') {
    switchView('page-setup');
  }
}

// 6. 交互动作模拟
function simChooseDir() {
  showModal(
    '调用系统原生目录选择器',
    '<p>系统原生选择器仅向后端传递已授权的目录引用句柄（如 <span class="mono" style="color:var(--primary)">d:\\myprojecttool</span>）。用户取消选择返回取消结果，不清除原有有效配置。</p>'
  );
}

function simSaveConfig() {
  showModal(
    '项目设置保存成功',
    '<p style="color:var(--success-text);font-weight:600">后端持久化确认成功！</p>' +
    '<p class="mono" style="color:var(--text-muted);margin-top:4px;">权威版本: rev.4 | requestId: req-cfg-8813</p>'
  );
}

function simDisableRole(roleId) {
  showModal(
    '停用角色确认 (' + roleId + ')',
    '<div style="display:flex;flex-direction:column;gap:6px;">' +
    '<p style="color:var(--sunshine-text);font-weight:600">停用角色仅阻止为该角色新增任职！</p>' +
    '<p style="color:var(--text-secondary)">不会自动结束已有任职，更不追溯改写历史任职。已有任职需手动执行“结束任职”或等待其到期失效。</p>' +
    '</div>'
  );
}

function simEndAssignment(asgId) {
  showModal(
    '结束任职确认 (' + asgId + ')',
    '<div style="display:flex;flex-direction:column;gap:6px;">' +
    '<p style="color:var(--danger);font-weight:600">确认结束该任职吗？</p>' +
    '<p style="color:var(--text-secondary)">将调用 assignment.end 记录结束时点与原因。该任职之前的观测历史仍归原执行者，历史不追溯改写。</p>' +
    '</div>'
  );
}

function simBindRun() {
  showModal(
    '会话与小阶段绑定成功',
    '<p style="color:var(--purple-text);font-weight:600">运行绑定已生效！</p>' +
    '<p style="color:var(--text-secondary);margin-top:4px;">界面已标记“阶段由人工关联”。新产生的真实事件将归属至目标小阶段。</p>'
  );
}

function simTray() {
  showModal(
    '最小化到系统托盘',
    '<p style="color:var(--primary);font-weight:600">窗口已最小化到 Windows 托盘后台运行。</p>' +
    '<p style="color:var(--text-secondary);margin-top:4px;">后台数据采集与服务继续运行，随时可通过托盘图标重新唤起界面。</p>'
  );
}

function simExit() {
  showModal(
    '彻底退出软件确认',
    '<div style="display:flex;flex-direction:column;gap:6px;">' +
    '<p style="color:var(--danger);font-weight:600">退出将停止本过程跟踪器的本地采集进程。</p>' +
    '<p style="color:var(--text-secondary)">注意：退出本面板绝不会停止外部正在运行的开发工具（如 dsh 或终端进程）。已持久化的数据在下次启动时自动恢复。</p>' +
    '</div>'
  );
}

window.addEventListener('DOMContentLoaded', function() {
  const sel = document.getElementById('state-simulator-select');
  if (sel) sel.addEventListener('change', onSimulateStateChange);
});
