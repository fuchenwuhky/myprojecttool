/**
 * C02 新建项目向导：名称 + 目录选择 + 初始化选项 → createAndInit → 结果清单，并切换为当前项目。
 */

/** 打开新建项目面板。 */
function c02OpenNewProject() {
  var panel = document.getElementById('c02-new-project');
  if (panel) panel.remove();
  panel = document.createElement('div');
  panel.id = 'c02-new-project';
  panel.style.cssText = 'position:fixed;right:16px;bottom:60px;z-index:10000;width:460px;max-height:70vh;overflow:auto;'
    + 'background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:12px;font-size:12px;color:#374151;'
    + 'box-shadow:0 8px 24px rgba(0,0,0,.12)';
  panel.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">'
    + '<strong>新建项目</strong><button data-c02-np-close style="border:none;background:transparent;cursor:pointer">×</button></div>'
    + '<div style="display:flex;gap:6px;margin-bottom:6px"><input id="c02-np-name" placeholder="项目名称" style="flex:1;border:1px solid #e5e7eb;border-radius:6px;padding:4px 6px"></div>'
    + '<div style="display:flex;gap:6px;margin-bottom:6px"><input id="c02-np-dir" placeholder="项目目录（可点选择）" style="flex:1;border:1px solid #e5e7eb;border-radius:6px;padding:4px 6px">'
    + '<button data-c02-np-pick style="border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;cursor:pointer">选择</button></div>'
    + '<label style="display:block;margin:4px 0"><input id="c02-np-gov" type="checkbox" checked> 写入协作约定副本</label>'
    + '<label style="display:block;margin:4px 0"><input id="c02-np-tpl" type="checkbox" checked> 下发内置模板</label>'
    + '<button data-c02-np-create style="margin-top:8px;border:1px solid #e5e7eb;border-radius:6px;background:#eef2ff;cursor:pointer">创建并初始化</button>'
    + '<div id="c02-np-result" style="margin-top:8px;color:#6b7280"></div>';
  document.body.appendChild(panel);
  c02WireNewProject(panel);
}

/** 绑定向导交互。 */
function c02WireNewProject(panel) {
  var close = panel.querySelector('[data-c02-np-close]');
  if (close) close.onclick = /** 关闭向导。 */ function closeWizard() { panel.remove(); };
  var pick = panel.querySelector('[data-c02-np-pick]');
  if (pick) pick.onclick = /** 选择目录。 */ function pickDir() { void c02PickProjectDir(); };
  var create = panel.querySelector('[data-c02-np-create]');
  if (create) create.onclick = /** 创建项目。 */ function createProject() { void c02SubmitNewProject(panel); };
}

/** 调原生目录选择并回填。 */
async function c02PickProjectDir() {
  var bridge = window.myprojecttool;
  var input = document.getElementById('c02-np-dir');
  if (!bridge || !input) return;
  try {
    var result = await bridge.chooseProjectDirectory({ purpose: 'project-root' });
    var path = result && result.data ? (result.data.path || result.data.directory || '') : '';
    if (path) input.value = path;
  } catch { /* 选择取消或失败保持手填 */ }
}

/** 创建成功后：提示文件清单、切换当前项目并刷新。 */
async function c02AfterCreate(status, created) {
  var bridge = window.myprojecttool;
  var id = created.data && created.data.project ? created.data.project.id : null;
  status.textContent = '已创建 ' + created.data.created.length + ' 个文件：' + created.data.created.join('、');
  if (id !== null) await bridge.setCurrentProject({ projectId: id });
  try {
    await c02ReloadProjectData();
  } catch { /* 新项目没有数据，刷新失败不影响创建结果 */ }
  navigateTo('project-select');
}

/** 提交创建：成功后显示文件清单并切换当前项目。 */
async function c02SubmitNewProject(panel) {
  var bridge = window.myprojecttool;
  var status = panel.querySelector('#c02-np-result');
  if (!bridge || !status) return;
  var name = panel.querySelector('#c02-np-name').value.trim();
  var rootDir = panel.querySelector('#c02-np-dir').value.trim();
  if (name.length === 0 || rootDir.length === 0) {
    status.textContent = '名称与目录都要填';
    return;
  }
  try {
    var created = await bridge.createAndInitProject({ name: name, rootDir: rootDir,
      agreement: panel.querySelector('#c02-np-gov').checked, templates: panel.querySelector('#c02-np-tpl').checked });
    if (!created.ok) {
      status.textContent = '创建失败：' + created.error;
      return;
    }
    await c02AfterCreate(status, created);
  } catch {
    status.textContent = '创建失败：检查名称/目录或权限';
  }
}
