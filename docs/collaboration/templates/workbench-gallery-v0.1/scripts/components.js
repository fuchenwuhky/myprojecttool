/* 公共表现组件只接收模板数据；所有动态文字转义，返回 HTML，不产生网络请求。 */
const W = window.Workbench;

W.escape = /** 转义可见文字与属性值；接收任意标量，返回安全 HTML 文本。 */
function escape(value) {
  const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, /** 将一个 HTML 特殊字符映射为转义文本。 */ function replace(character) {
    // 逐字符替换固定 HTML 特殊字符。
    return replacements[character];
  });
};

W.icon = /** 渲染仓库内白名单图标；图标纯装饰，按钮文字负责可访问名称。 */
function icon(name) {
  const known = W.icons.some(/** 对比图标白名单中的名称，返回是否匹配。 */ function matches(item) { return item[0] === name; });
  const file = known ? name : 'files';
  return `<span class="icon" aria-hidden="true"><img src="assets/icons/${file}.svg" alt=""></span>`;
};

W.tag = /** 返回有文字含义的状态标签；只有需要注意的状态使用语义色。 */
function tag(label, kind = '') {
  return `<span class="tag ${kind}"><span class="dot" aria-hidden="true"></span>${W.escape(label)}</span>`;
};

W.heading = /** 返回页面标题区，action 是本模块提供的静态按钮字符串。 */
function heading(title, subtitle, action = '') {
  return `<header class="page-heading"><div><span class="eyebrow">第一周期</span><h1>${W.escape(title)}</h1>
    ${subtitle ? `<p>${W.escape(subtitle)}</p>` : ''}</div><div class="heading-actions">${action}</div></header>`;
};

W.detailButton = /** 返回一个详情按钮；id 必须来自固定示例对象，点击后只打开预览抽屉。 */
function detailButton(id, text, primary = false) {
  return `<button class="button ${primary ? 'primary' : ''}" data-detail="${W.escape(id)}">${W.escape(text)}${W.icon('arrow-right')}</button>`;
};

W.art = /** 返回功能贴图；图片不承载独立业务信息，关闭贴图不会丢失内容。 */
function art(name) {
  return `<img class="section-art" src="assets/images/${name}.png" width="188" height="175" alt="">`;
};

W.lead = /** 返回当前工作焦点；artName 指定本页专用贴图，状态仍以文字呈现。 */
function lead(artName = 'planning') {
  return `<section class="lead-panel"><div><span class="eyebrow"><span class="dot"></span>正在进行 · 第 2 / 3 步</span>
    <h2>桌面安装与本地保存</h2><p>让工具能在这台电脑打开，重新启动后，项目资料还在。</p>
    ${W.detailButton('t1', '查看这一步', true)}</div>${W.art(artName)}</section>`;
};

W.taskList = /** 根据任务数组渲染可打开详情的列表，不将“已提交”误写成“已验收”。 */
function taskList() {
  const rows = W.tasks.map(/** 按任务和序号生成详情入口，区分提交与验收。 */ function renderTask(task, index) {
    // 序号对应真实的示例步骤顺序，不作为装饰。
    return `<button class="task" data-detail="t${index}"><span class="check-circle ${task.done ? 'done' : ''}">${task.done ? W.icon('check') : index + 1}</span>
      <span class="task-text"><strong>${task.title}</strong><small>${task.desc}</small></span>${W.tag(task.state)}${W.icon('chevron-right')}</button>`;
  });
  return `<div class="task-list">${rows.join('')}</div>`;
};

W.empty = /** 渲染无数据状态；用户动作只切换预览，不暗示已连接工具。 */
function empty() {
  return `<div class="empty">${W.art('records')}<h3>还没有工作记录</h3><p>关联一个工具后，这里会显示它的工作过程。</p>
    <button class="button" data-demo="工具关联需要接入真实后台；本页只展示空状态。">查看关联说明 ${W.icon('arrow-right')}</button></div>`;
};

W.offline = /** 返回离线说明；明确资料可能过期，不把旧数据隐藏成空列表。 */
function offline() {
  return `<div class="notice" role="status">${W.icon('circle-alert')}<div><strong>暂时连接不上</strong><p>现在显示上次保存的记录，进度可能还没更新。</p></div>
    <button class="button small" data-reset-scenario>恢复正常示例</button></div>`;
};
