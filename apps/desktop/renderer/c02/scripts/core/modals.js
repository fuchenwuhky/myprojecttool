/**
 * C02 生产渲染层通用弹窗与导航绑定：
 * 项目登记走真实本地服务（目录选择器 + register），无任何模拟数据。
 */

/** 弹出新建工程登记表单；确认后经本地服务登记并切换到新项目。 */
function showRegisterProjectModal() {
  showModal({
    title: '登记新项目',
    content: `<div style="display:flex; flex-direction:column; gap:10px;">
      <div>
        <label style="display:block; margin-bottom:4px; font-weight:600;">项目名称</label>
        <input type="text" id="new-proj-name" placeholder="如 my-cool-project" style="width:100%;">
      </div>
      <div>
        <label style="display:block; margin-bottom:4px; font-weight:600;">项目根目录绝对路径</label>
        <div style="display:flex; gap:6px;">
          <input type="text" id="new-proj-path" placeholder="点击右侧按钮选择本地目录" style="flex:1;" readonly>
          <button class="btn-secondary" style="white-space:nowrap; padding:6px 12px; font-size:12px;" onclick="c02PickDirectory()">浏览文件夹...</button>
        </div>
      </div>
      <div id="new-proj-error" style="color:var(--status-error); font-size:12px; display:none;"></div>
    </div>`,
    confirmText: '完成登记',
    onConfirm: c02ConfirmRegisterProject
  });
}

/** 调起系统目录选择器并把选定目录回填到登记表单。 */
async function c02PickDirectory() {
  const bridge = c02Bridge();
  const input = document.getElementById('new-proj-path');
  if (!bridge || !input) return;
  try {
    const data = c02Unwrap(await bridge.chooseProjectDirectory({ purpose: 'register-project' }));
    if (data && data.path) input.value = data.path;
  } catch (error) {
    c02ShowRegisterError('目录选择失败：' + String(error.message || error));
  }
}

/** 在登记表单上显示一行错误提示。 */
function c02ShowRegisterError(message) {
  const errorEl = document.getElementById('new-proj-error');
  if (!errorEl) return;
  errorEl.textContent = message;
  errorEl.style.display = message ? 'block' : 'none';
}

/** 收集登记表单并调用本地服务登记；失败时留在弹窗内显示原因。 */
async function c02ConfirmRegisterProject() {
  const name = document.getElementById('new-proj-name')?.value.trim();
  const rootPath = document.getElementById('new-proj-path')?.value.trim();
  if (!name || !rootPath) {
    c02ShowRegisterError('请填写项目名称并选择项目根目录。');
    return false;
  }
  const error = await c02RegisterProject(name, rootPath);
  if (error) {
    c02ShowRegisterError('登记失败：' + error);
    return false;
  }
  closeModal();
  navigateTo('workbench');
  return false;
}

/** 绑定侧边栏导航条目的点击跳转逻辑。 */
function bindViewEvents() {
  for (const el of document.querySelectorAll('.nav-item')) {
    el.onclick = /** 侧栏条目点击分发 */ function() {
      const page = this.getAttribute('data-page');
      if (page) navigateTo(page);
    };
  }
}

/** 切换工作计划列表中的当前选中计划书编号并触发视图刷新。 */
function selectPlan(planId) {
  AppState.selectedPlanId = planId;
  renderCurrentView();
}

/** 呈现全站统一标准模态弹窗对话框。 */
function showModal({ title, content, confirmText = '确定', cancelText = '取消', onConfirm }) {
  const modalContainer = document.getElementById('modal-container');
  if (!modalContainer) return;
  modalContainer.innerHTML = `<div class="modal-backdrop" onclick="closeModal(event)">
    <div class="modal-dialog" onclick="event.stopPropagation()">
      <div class="modal-header">
        <span>${escapeHtml(title)}</span>
        <button class="btn-subtle" onclick="closeModal()">✕</button>
      </div>
      <div class="modal-body">${content}</div>
      <div class="modal-footer">
        <button class="btn-secondary" onclick="closeModal()">${escapeHtml(cancelText)}</button>
        <button class="btn-primary" id="modal-confirm-btn">${escapeHtml(confirmText)}</button>
      </div>
    </div>
  </div>`;
  document.getElementById('modal-confirm-btn').onclick = /** 弹窗确定回调（等待异步结果再关闭）。 */ async function() {
    const result = onConfirm ? await onConfirm() : undefined;
    if (result === false) return;
    closeModal();
  };
}

/** 关闭并销毁当前处于展示状态的模态弹窗。 */
function closeModal(event) {
  const modalContainer = document.getElementById('modal-container');
  if (modalContainer) modalContainer.innerHTML = '';
}

/** 快捷跳转至项目选择首屏页面。 */
function switchProjectPrompt() {
  navigateTo('project-select');
}

/** 将指定字符串内容写入操作系统系统剪贴板。 */
function copyToClipboard(text) {
  navigator.clipboard.writeText(text).then(/** 复制成功 */ () => {
    alert(`已复制 SHA-256 到剪贴板：\n${text}`);
  }).catch(/** 复制降级 */ () => {
    alert(`SHA-256：\n${text}`);
  });
}

/** 对 HTML 敏感字符做安全转义处理。 */
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
