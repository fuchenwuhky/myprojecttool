/**
 * C02 项目域页面：项目列表、切换、登记与项目选择页。
 */

function c02ProjectListHtml(projects) {
  var rows = projects.map(/** 渲染一行项目。 */ function row(project) {
    var mark = project.isCurrent ? '（当前）' : '';
    return '<tr><td>' + project.name + mark + '</td><td style="color:#6b7280">' + project.rootPath + '</td>'
      + '<td><button data-c02-switch="' + project.id + '" style="border:1px solid #e5e7eb;border-radius:6px;'
      + 'background:#f9fafb;cursor:pointer"'
      + (project.isCurrent ? ' disabled' : '') + '>切换</button></td></tr>';
  }).join('');
  return '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280">'
    + '<th>项目</th><th>根目录</th><th>操作</th></tr></thead><tbody>' + rows + '</tbody></table>';
}

/** 把启动结果写进全局状态与项目指针。 */
function c02ApplyBootState(result) {
  window.__c02Data = result;
  if (typeof AppState === 'undefined') return;
  AppState.scenario = result.live ? 'normal' : 'offline';
  var current = c02StoreCurrentId();
  if (current) AppState.currentProjectId = current;
}

/** 清掉旧的 c02 区块并重取各页数据。 */
async function c02RefreshBlocks() {
  var blocks = document.querySelectorAll('[id^="c02-"]');
  for (var i = 0; i < blocks.length; i += 1) blocks[i].remove();
  await c02SyncDraftNodes();
  await c02SyncDraftGit();
  await c02SyncDraftPlan();
  await c02SyncDraftMembers();
  await c02SyncDraftRecords();
}

/** 回到工作台再跳回原页，保留切换后的落点。 */
function c02ReturnToPage(page) {
  navigateTo('workbench');
  if (page !== 'workbench') navigateTo(page);
  c02UpdateHeader();
  void c02LoadStats();
}

/** 重新拉取项目数据并重绘当前页；切换项目后调用。代次变化后旧响应一律丢弃。 */
async function c02ReloadProjectData() {
  var generation = c02BeginGeneration();
  var result = await c02Boot();
  if (result.stale || c02Stale(generation)) return;
  c02ApplyBootState(result);
  await c02RefreshBlocks();
  if (c02Stale(generation)) return;
  c02ReturnToPage((window.AppState && AppState.currentPage) || 'workbench');
}

/** 切换项目：先结束上一代，再写当前指针并原地重取；旧项目的迟到响应不进新项目。 */
async function c02SwitchProject(projectId) {
  var bridge = window.myprojecttool;
  if (!bridge) return;
  c02BeginGeneration();
  try {
    await bridge.setCurrentProject({ projectId: projectId });
    await c02ReloadProjectData();
  } catch { /* 切换失败保留当前项目 */ }
}

/** 在项目选择页插入真实项目列表。 */
async function c02RenderProjectSelect() {
  var bridge = window.myprojecttool;
  if (!bridge) return;
  var title = [...document.querySelectorAll('h1')].find(/** 找项目选择标题。 */ function find(element) {
    return element.textContent.trim() === '项目选择';
  });
  if (!title || !title.parentElement) return;
  try {
    var projects = c02ItemsOf(await bridge.listProjects());
    var block = c02InsertBlock('c02-project-select', title.parentElement, c02ProjectListHtml(projects));
    c02WireProjectButtons(block);
  } catch { /* 项目读取失败保留原页面 */ }
}

/** 给项目列表里的切换按钮绑定事件。 */
function c02WireProjectButtons(block) {
  if (!block) return;
  var buttons = block.querySelectorAll('[data-c02-switch]');
  for (var i = 0; i < buttons.length; i += 1) {
    buttons[i].onclick = /** 切换项目。 */ function click(event) {
      void c02SwitchProject(event.currentTarget.getAttribute('data-c02-switch'));
    };
  }
}

/** 打开项目切换面板（任意页面可用）。 */
async function c02OpenProjectPanel() {
  var bridge = window.myprojecttool;
  if (!bridge) return;
  try {
    var projects = c02ItemsOf(await bridge.listProjects());
    var block = c02Panel('c02-projects-panel', '项目切换', c02ProjectListHtml(projects));
    c02WireProjectButtons(block);
  } catch { /* 项目读取失败不打开面板 */ }
}


/** 打开登记项目面板：名称 + 根目录，提交后写入并切换。 */
function c02OpenRegisterProject() {
  var body = '<label style="display:block;margin-bottom:6px">项目名称<input id="c02-reg-name" value="" '
    + 'style="width:100%;border:1px solid #e5e7eb;border-radius:6px;padding:2px 4px"></label>'
    + '<label style="display:block;margin-bottom:6px">根目录<input id="c02-reg-path" value="" '
    + 'style="width:100%;border:1px solid #e5e7eb;border-radius:6px;padding:2px 4px" '
    + 'placeholder="例如 D:/myprojecttool"></label>'
    + '<button id="c02-reg-save" style="width:100%;border:1px solid #e5e7eb;border-radius:6px;'
    + 'background:#f9fafb;cursor:pointer">登记</button>'
    + '<div id="c02-reg-result" style="margin-top:6px;color:#6b7280"></div>';
  var panel = c02Panel('c02-register-panel', '登记项目', body);
  var save = panel.querySelector('#c02-reg-save');
  if (save) save.onclick = /** 提交登记。 */ function submit() { void c02SubmitRegister(panel); };
}

/** 提交登记：成功后重新拉取数据并切到新项目。 */
/** 读取登记表单；名称或路径为空返回 null。 */
function c02ReadRegisterForm(panel) {
  var name = panel.querySelector('#c02-reg-name').value.trim();
  var rootPath = panel.querySelector('#c02-reg-path').value.trim();
  return name.length > 0 && rootPath.length > 0 ? { name: name, rootPath: rootPath } : null;
}

/** 写登记表单结果文案。 */
function c02RegisterResult(panel, text) {
  var result = panel.querySelector('#c02-reg-result');
  if (result) result.textContent = text;
}

/** 登记并切换；返回新项目 id（拿不到时返回 null）。 */
async function c02CreateAndSwitch(bridge, input) {
  var created = await bridge.registerProject(input);
  var id = created && created.data && created.data.project ? created.data.project.id : null;
  if (id !== null) await bridge.setCurrentProject({ projectId: id });
  return id;
}

/** 提交登记：成功后重新拉取数据并切到新项目。 */
async function c02SubmitRegister(panel) {
  var bridge = window.myprojecttool;
  if (!bridge) return;
  var input = c02ReadRegisterForm(panel);
  if (input === null) {
    c02RegisterResult(panel, '名称与根目录都要填');
    return;
  }
  try {
    await c02CreateAndSwitch(bridge, input);
    c02RegisterResult(panel, '已登记并切换');
    await c02ReloadProjectData();
  } catch {
    c02RegisterResult(panel, '登记失败：检查名称/路径或权限');
  }
}


/** 接入最近使用的智能体：取项目第一个来源，探测并扫描最新会话。 */
async function c02OpenAutoConnect() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return;
  var sourceResult = await bridge.readSources({ projectId: projectId });
  var sources = (sourceResult.data && (sourceResult.data.sources || sourceResult.data.items)) || [];
  if (sources.length === 0) {
    c02Panel('c02-autoconnect-panel', '接入智能体', '<div style="padding:8px 0;color:#6b7280">该项目还没有采集来源，先在工具关联里登记来源</div>');
    return;
  }
  var rows = '<div style="padding:8px 0;color:#6b7280">正在探测本机最近使用的智能体…</div>';
  var panel = c02Panel('c02-autoconnect-panel', '接入智能体', rows);
  try {
    var result = await bridge.autoConnectAgents({ projectId: projectId, sourceId: sources[0].id });
    var items = (result && result.data) || [];
    panel.innerHTML = panel.innerHTML.replace(rows, c02AutoConnectHtml(items));
  } catch {
    c02Panel('c02-autoconnect-panel', '接入智能体', '<div style="padding:8px 0;color:#b45309">探测失败，请检查来源与本机目录</div>');
  }
}

/** 生成接入结果表格。 */
function c02AutoConnectHtml(items) {
  var rows = items.map(/** 渲染一行结果。 */ function row(item) {
    var state = item.error ? ('失败：' + item.error) : ('新增 ' + item.stored + ' 条');
    return '<tr><td>' + item.agent + '</td><td>' + state + '</td><td style="color:#6b7280">' + item.rootDir + '</td></tr>';
  }).join('');
  return '<table class="data-table"><thead><tr style="text-align:left;color:#6b7280"><th>智能体</th><th>结果</th>'
    + '<th>最新会话目录</th></tr></thead><tbody>' + rows + '</tbody></table>';
}
