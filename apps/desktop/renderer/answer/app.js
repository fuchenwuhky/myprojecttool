/**
 * C02 主进程答复窗口页面控制器
 * 只通过 window.myprojecttoolAnswer 读取上下文、待答复列表与详情并提交答复；
 * 页面拿不到主进程身份，动作与参数由主进程重新取用，本地不把失败显示成成功。
 */

/** 答复正文的字节上限；只用于提前提示，最终以服务端校验为准。 */
const ANSWER_BYTE_LIMIT = 16 * 1024;

/** 底部提示条的默认说明；读取成功后回到这句，不把上一次的冲突或错误留在画面上。 */
const DEFAULT_NOTICE = '答复由主进程可信入口写入；本窗口只读取真实服务记录。';

/** 服务状态到中文标签；未列出的状态原样显示，不猜测。 */
const STATUS_LABELS = {
  open: '待答复', answered: '已答复', received: '已回传', acknowledged: '已收到', 'in-progress': '执行中',
  'result-succeeded': '结果已声明·成功', 'result-failed': '结果已声明·失败', 'result-unknown': '结果未知',
  expired: '已过期', revoked: '已撤回'
};

/** 页面状态：上下文、列表分页、当前详情与两个进行中标记。 */
const surface = { context: null, items: [], nextCursor: null, detail: null, selectedId: null, submitting: false };

/** 取答复桥；缺失返回 null，不用假实现代替。 */
function bridge() {
  const api = window.myprojecttoolAnswer;
  return api && typeof api.getContext === 'function' ? api : null;
}

/** 取元素；页面骨架固定，缺失时返回 null 而不是抛错。 */
function byId(id) {
  return document.getElementById(id);
}

/** 建元素并设置样式类与纯文本；不拼 HTML，不从服务文本执行任何东西。 */
function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = String(text);
  return element;
}

/** 清空容器并放入新的子节点列表。 */
function fill(container, children) {
  container.replaceChildren();
  for (const child of children) container.append(child);
}

/** 文字字段转显示值；缺失时用给定占位，不显示 undefined。 */
function textOf(value, fallback) {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

/** 服务状态的中文标签；未知状态原样显示。 */
function statusText(status) {
  return STATUS_LABELS[status] || textOf(status, '状态未登记');
}

/** ISO 时间转本地可读时间；空值显示未提供，不推测。 */
function timeText(value) {
  if (typeof value !== 'string' || value.length === 0) return '未提供';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('zh-CN', { hour12: false });
}

/** 显示底部提示条；tone 为空表示普通说明。 */
function notice(text, tone) {
  const box = byId('surface-notice');
  if (!box) return;
  box.textContent = text;
  box.className = tone ? `notice ${tone}` : 'notice';
}

/** 在详情区显示状态卡片；给出问题编号时附带重新读取入口。 */
function showState(kind, title, detail, retryId) {
  const card = byId('detail-state');
  const body = byId('detail-body');
  if (!card || !body) return;
  const heading = node('span', 'state-title', title);
  const text = node('span', 'state-detail', detail);
  const children = [heading, text];
  if (typeof retryId === 'string') {
    const retry = node('button', 'btn', '重新读取这条问题');
    retry.type = 'button';
    retry.addEventListener('click', /** 重新读取指定问题。 */ () => { void selectQuestion(retryId); });
    children.push(retry);
  }
  card.className = `state-card ${kind}`;
  card.hidden = false;
  fill(card, children);
  body.hidden = true;
}

/** 按失败编号显示列表区状态；未接通、无权限与读取失败分开说明。 */
function showListFailure(result) {
  const listState = byId('list-state');
  if (!listState) return;
  listState.hidden = false;
  if (!result) {
    listState.textContent = '未接通：主进程没有返回结果。';
    showState('offline', '未接通', '没有取得已确认结果；请先重新读取。');
    return;
  }
  if (result.error === 'PERMISSION_DENIED') {
    listState.textContent = '无权限：当前窗口不能读取待答复问题。';
    showState('denied', '无权限', '答复窗口只接受主进程可信入口发起的请求。');
    return;
  }
  listState.textContent = `读取待答复问题失败：${textOf(result.error, '未知错误')}。`;
  showState('error', '没有读到待答复问题', `${textOf(result.message, '服务没有返回原因')}（${textOf(result.error, '未知错误')}）`);
}

/** 显示单条问题读取失败的状态；与服务不可用、权限拒绝与普通失败分开。 */
function showReadFailure(result) {
  if (!result) {
    showState('offline', '未接通', '没有取得已确认结果；请重新读取。');
    return;
  }
  if (result.error === 'PERMISSION_DENIED') {
    showState('denied', '无权限', '答复窗口只接受主进程可信入口发起的请求。');
    return;
  }
  if (result.error === 'NOT_FOUND') {
    showState('error', '没有找到这条问题', '该编号不属于当前项目，或记录已被移除。');
    return;
  }
  const id = surface.selectedId;
  showState('error', '读取问题失败', `${textOf(result.message, '服务没有返回原因')}（${textOf(result.error, '未知错误')}）`,
    typeof id === 'string' ? id : undefined);
}

/** 渲染左侧待答复列表；选中项高亮，翻页按钮按游标显隐。 */
function renderList() {
  const list = byId('question-list');
  const listState = byId('list-state');
  const count = byId('list-count');
  const more = byId('load-more');
  if (!list || !listState || !count || !more) return;
  count.textContent = `${surface.items.length} 条`;
  listState.hidden = surface.items.length > 0;
  if (surface.items.length === 0) listState.textContent = '当前项目没有待答复的问题。';
  const rows = surface.items.map(/** 逐条生成列表项。 */ (item) => buildListItem(item));
  fill(list, rows);
  more.hidden = surface.nextCursor === null;
}

/** 生成一条待答复列表项：标题、编号与状态都在按钮内，点击读取详情。 */
function buildListItem(item) {
  const entry = node('li');
  const button = node('button', item.id === surface.selectedId ? 'selected' : '');
  button.type = 'button';
  button.append(node('span', 'list-title', textOf(item.question, '未登记问题正文')));
  button.append(node('span', 'list-meta', `${statusText(item.status)} · ${textOf(item.id, '无编号')}`));
  button.addEventListener('click', /** 选中并读取该问题。 */ () => { surface.detail = null; void selectQuestion(item.id); });
  entry.append(button);
  return entry;
}

/** 设置左侧列表状态行；传 null 表示隐藏，没有这一行就跳过。 */
function setListState(text) {
  const listState = byId('list-state');
  if (!listState) return;
  listState.hidden = text === null;
  if (text !== null) listState.textContent = text;
}

/** 读取待答复列表；cursor 为空时从头读，否则追加下一页；返回本次是否读到已确认结果。 */
async function loadList(cursor) {
  const api = bridge();
  if (!api) { setListState('未接通：页面没有答复通道。'); return false; }
  if (!cursor) setListState('正在读取待答复问题…');
  const result = await api.listQuestions({ limit: 50, cursor: cursor || undefined });
  if (!result || result.ok !== true) { showListFailure(result); return false; }
  const data = result.data || {};
  const items = Array.isArray(data.items) ? data.items : [];
  surface.items = cursor ? surface.items.concat(items) : items;
  surface.nextCursor = typeof data.nextCursor === 'string' ? data.nextCursor : null;
  renderList();
  selectInitial();
  return true;
}

/** 首次进入时选中上下文指定的问题或列表第一项；已有详情时不覆盖。 */
function selectInitial() {
  if (surface.detail !== null) return;
  if (surface.selectedId !== null) { void selectQuestion(surface.selectedId); return; }
  if (surface.items.length > 0) { void selectQuestion(surface.items[0].id); return; }
  showState('ok', '当前没有待答复的问题', '答复从待答复问题开始；已答复记录可在诊断页面的消息与业务问答页查看。');
}

/** 读取单条问题、答复与回传；失败按编号说明，不显示假空态。 */
async function selectQuestion(questionId) {
  const api = bridge();
  if (!api) return;
  surface.selectedId = questionId;
  renderList();
  showState('loading', '正在读取问题…', '问题正文、答复与回传记录会一并读取。');
  const result = await api.readQuestion({ questionId });
  if (!result || result.ok !== true) { showReadFailure(result); return; }
  applyDetail(result.data);
}

/** 把读取到的详情放进状态并重绘；已答复的问题仍留在列表里就重读列表，不让列表继续说待答复。 */
function applyDetail(data) {
  const question = data && data.question ? data.question : null;
  if (!question) { showState('error', '读取结果不完整', '服务没有返回问题正文。', surface.selectedId || undefined); return; }
  surface.detail = { question, decision: data.decision || null,
    receipts: Array.isArray(data.receipts) ? data.receipts : [] };
  surface.selectedId = question.id;
  renderList();
  renderDetail();
  notice(DEFAULT_NOTICE, '');
  if (question.status !== 'open' && surface.items.some(/** 列表里还留着这条。 */ (item) => item.id === question.id)) {
    void loadList();
  }
}

/** 建一行只读字段；值缺失时显示占位。 */
function buildField(label, value) {
  const row = node('div', 'field');
  row.append(node('span', '', label));
  row.append(node('span', 'field-value', textOf(value, '未登记')));
  return row;
}

/** 建带标签的输入区，返回表单控件容器。 */
function buildInput(labelText, control, hint) {
  const wrapper = node('div', 'form-field');
  wrapper.append(node('span', 'form-label', labelText));
  wrapper.append(control);
  if (hint) wrapper.append(node('span', 'form-hint', hint));
  return wrapper;
}

/** 建答复表单：正文、范围、动作、依据与可选期限；动作默认带出问题里的待决定动作。 */
function buildAnswerForm(question) {
  const content = node('textarea');
  content.rows = 5;
  content.placeholder = '写清楚你的决定与边界。';
  const scope = node('input', '');
  scope.type = 'text';
  scope.placeholder = '这项决定影响哪些范围，例如：本问题相关子项';
  const action = node('input', '');
  action.type = 'text';
  action.value = textOf(question.action, '');
  const basis = node('textarea');
  basis.rows = 2;
  basis.placeholder = '依据或已核对的事实；不要写口令、令牌或隐私正文。';
  const deadline = node('input', '');
  deadline.type = 'datetime-local';
  content.dataset.answerField = 'content';
  scope.dataset.answerField = 'scope';
  action.dataset.answerField = 'action';
  basis.dataset.answerField = 'basis';
  deadline.dataset.answerField = 'deadline';
  const counter = node('span', 'form-hint', `0 / ${ANSWER_BYTE_LIMIT} 字节`);
  content.addEventListener('input', /** 实时统计正文字节数。 */ () => {
    counter.textContent = `${new TextEncoder().encode(content.value).length} / ${ANSWER_BYTE_LIMIT} 字节`;
  });
  const form = node('div');
  form.append(buildInput('答复正文（必填）', content, '按 UTF-8 字节计，超过上限整次拒绝。'));
  form.append(buildInput('适用范围（必填）', scope));
  form.append(buildInput('待决定动作（必填）', action));
  form.append(buildInput('依据（必填）', basis));
  form.append(buildInput('答复期限（可选）', deadline, '留空表示不设期限；非空时按本地时间换算为 UTC。'));
  form.append(counter);
  return { element: form, content, scope, action, basis, deadline, counter };
}

/** 渲染答复记录：正文、范围、动作、依据、期限与生效状态都只认服务返回。 */
function buildDecisionBlock(decision) {
  if (!decision) {
    return node('p', 'state-detail', '服务里这条问题没有答复记录。');
  }
  const card = node('div', 'decision-card');
  card.append(buildField('答复正文', decision.content));
  card.append(buildField('适用范围', decision.scope));
  card.append(buildField('待决定动作', decision.action));
  card.append(buildField('依据', decision.basis));
  card.append(buildField('答复期限', decision.deadline ? timeText(decision.deadline) : '未设期限'));
  card.append(buildField('答复入口', decision.decidedBy));
  card.append(buildField('答复时间', timeText(decision.createdAt)));
  card.append(buildField('当前是否生效', decision.effective === false ? '已过期或不再生效' : '生效'));
  return card;
}

/** 建详情头部：问题正文、来源与节点、状态徽标。 */
function buildDetailHead(question) {
  const head = node('div', 'detail-head');
  const titles = node('div');
  titles.append(node('h2', '', textOf(question.question, '未登记问题正文')));
  titles.append(node('p', 'muted', `${textOf(question.sourceId, '来源未登记')} · 节点 ${textOf(question.nodeId, '未登记')}`));
  head.append(titles, node('span', `chip ${question.status === 'open' ? 'open' : 'answered'}`, statusText(question.status)));
  return head;
}

/** 建只读元信息区：编号、任务、修订、对象版本、期限、提出时间与回传条数。 */
function buildDetailMeta(question, receipts) {
  const meta = node('div', 'section');
  meta.append(buildField('问题编号', question.id));
  meta.append(buildField('任务', question.taskId));
  meta.append(buildField('修订', `第 ${String(question.revision)} 版`));
  meta.append(buildField('对象版本', question.objectVersion));
  meta.append(buildField('有效期限', question.validUntil ? timeText(question.validUntil) : '未设期限'));
  meta.append(buildField('提出问题时间', timeText(question.createdAt)));
  meta.append(buildField('回传记录', `${receipts.length} 条`));
  return meta;
}

/** 建背景区：只用服务给出的待决定动作、影响与建议。 */
function buildDetailBackground(question) {
  const background = node('div', 'section');
  background.append(node('div', 'section-title', '背景'));
  background.append(buildField('待决定动作', question.action));
  background.append(buildField('不决定的影响', question.impact));
  background.append(buildField('建议方案', question.suggestion));
  return background;
}

/** 渲染问题详情主面板：头部、字段、正文、背景，以及答复表单或已有答复记录。 */
function renderDetail() {
  const card = byId('detail-state');
  const body = byId('detail-body');
  if (!card || !body || !surface.detail) return;
  const { question, decision, receipts } = surface.detail;
  const answer = node('div', 'section');
  fill(body, [buildDetailHead(question), buildDetailMeta(question, receipts), buildDetailBackground(question), answer]);
  if (question.status === 'open') {
    const form = buildAnswerForm(question);
    answer.append(node('div', 'section-title', '答复'));
    answer.append(form.element);
    answer.append(buildFormActions(form));
  } else {
    answer.append(node('div', 'section-title', '答复记录'));
    answer.append(buildDecisionBlock(decision));
    if (question.status === 'expired') answer.append(node('p', 'state-detail', '这条问题已过期，不能答复。'));
  }
  card.hidden = true;
  body.hidden = false;
}

/** 建表单按钮区：提交与取消；取消只关闭窗口，不写入任何答复。 */
function buildFormActions(form) {
  const actions = node('div', 'form-actions');
  const cancel = node('button', 'btn', '取消');
  cancel.type = 'button';
  cancel.dataset.answerAction = 'cancel';
  cancel.addEventListener('click', /** 取消不提交，直接关闭窗口。 */ () => { window.close(); });
  const submit = node('button', 'btn btn-primary', '提交答复');
  submit.type = 'button';
  submit.dataset.answerAction = 'submit';
  submit.addEventListener('click', /** 按表单内容提交答复。 */ () => { void submitAnswer(form); });
  form.submitButton = submit;
  form.cancelButton = cancel;
  actions.append(cancel, submit);
  return actions;
}

/** 读取表单值；期限留空为 null，格式不合法为 undefined，由校验统一拒绝。 */
function readForm(form) {
  const raw = form.deadline.value;
  let deadline = null;
  if (raw) {
    const parsed = new Date(raw);
    deadline = Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
  }
  return { content: form.content.value.trim(), scope: form.scope.value.trim(),
    action: form.action.value.trim(), basis: form.basis.value.trim(), deadline };
}

/** 校验表单：四段正文必填、期限合法、正文不超过字节上限；返回问题说明或 null。 */
function validateForm(values) {
  if (!values.content) return '答复正文不能为空。';
  if (!values.scope) return '适用范围不能为空。';
  if (!values.action) return '待决定动作不能为空。';
  if (!values.basis) return '依据不能为空。';
  if (values.deadline === undefined) return '答复期限格式不合法，请重新选择。';
  const bytes = new TextEncoder().encode(values.content).length;
  if (bytes > ANSWER_BYTE_LIMIT) return `答复正文 ${bytes} 字节，超过 ${ANSWER_BYTE_LIMIT} 字节上限。`;
  return null;
}

/** 提交答复：把已读取的修订与对象版本原样报出，结果按编号分状态显示。 */
async function submitAnswer(form) {
  const api = bridge();
  const question = surface.detail ? surface.detail.question : null;
  if (!api || !question || surface.submitting) return;
  const values = readForm(form);
  const problem = validateForm(values);
  if (problem !== null) { notice(problem, 'error'); return; }
  surface.submitting = true;
  if (form.submitButton) form.submitButton.disabled = true;
  if (form.cancelButton) form.cancelButton.disabled = true;
  notice('正在提交答复…', '');
  const result = await api.submitAnswer({ questionId: question.id, revision: question.revision,
    objectVersion: question.objectVersion, content: values.content, scope: values.scope,
    action: values.action, basis: values.basis, deadline: values.deadline });
  surface.submitting = false;
  if (form.submitButton) form.submitButton.disabled = false;
  if (form.cancelButton) form.cancelButton.disabled = false;
  applySubmitResult(result);
}

/** 保存成功：用服务返回的问题与答复重绘，再重读列表。 */
function applySaved(result) {
  const data = result.data || {};
  if (data.question) surface.detail = { question: data.question, decision: data.decision || null, receipts: [] };
  renderDetail();
  notice(`答复已保存：第 ${String(result.revision)} 版。`, 'ok');
  void loadList();
}

/** 冲突说明：本次没有覆盖任何内容，要求先重新读取并核对差异。 */
function applyConflict() {
  notice('冲突：这条问题在你提交前已被改动，本次没有覆盖任何内容。', 'error');
  showState('conflict', '冲突：修订不是当前修订',
    '问题已被答复或改动；请先重新读取，核对差异后再决定是否重新提交。', surface.selectedId || undefined);
}

/** 无权限说明：答复必须从主进程可信窗口发起。 */
function applyDenied() {
  notice('无权限：本次没有写入答复。', 'error');
  showState('denied', '无权限：当前窗口不能答复', '答复必须从主进程可信窗口发起。', surface.selectedId || undefined);
}

/** 按提交结果更新界面：成功、冲突、无权限、未接通与普通失败各自说明。 */
function applySubmitResult(result) {
  if (!result) { notice('未接通：没有取得已确认结果。', 'error'); return; }
  if (result.ok === true) { applySaved(result); return; }
  if (result.error === 'CONFLICT_VERSION') { applyConflict(); return; }
  if (result.error === 'PERMISSION_DENIED') { applyDenied(); return; }
  const code = textOf(result.error, '未知错误');
  notice(`答复没有保存：${code}。`, 'error');
  showState('error', '答复没有保存', `${textOf(result.message, '服务没有返回原因')}（${code}）`, surface.selectedId || undefined);
}

/** 显示上下文行：项目名与编号；项目名读不到时如实说明。 */
function contextLine(context) {
  const name = context && context.projectName ? context.projectName : '项目名未能读取';
  const id = context && context.projectId ? context.projectId : '无项目编号';
  return `${name} · ${id} · 由主进程可信入口写入`;
}

/** 启动页面：先取主进程写入的上下文，再读待答复列表；任一步失败都不假装接通。 */
async function boot() {
  const api = bridge();
  const contextLineBox = byId('context-line');
  if (!api) {
    if (contextLineBox) contextLineBox.textContent = '未接通：页面没有答复通道。';
    showState('offline', '未接通', '页面没有取得答复桥；本窗口不能读取或提交答复。');
    return false;
  }
  const result = await api.getContext();
  if (!result || result.ok !== true) {
    if (contextLineBox) contextLineBox.textContent = '未接通：没有取得当前项目。';
    showState('offline', '未接通', '主进程没有返回项目上下文；请重新读取。');
    return false;
  }
  surface.context = result.data;
  if (contextLineBox) contextLineBox.textContent = contextLine(result.data);
  if (result.data && result.data.questionId) surface.selectedId = result.data.questionId;
  return loadList();
}

/** 重新读取：清掉旧详情后重走上下文、列表与详情；窗口禁止页面导航，所以不用刷新地址。 */
async function reloadWindow() {
  surface.detail = null;
  const ok = await boot();
  notice(ok ? '已重新读取：列表与详情都以服务当前记录为准。' : '重新读取没有完成，请先看详情区的说明。', ok ? 'ok' : 'error');
}

/** 绑定固定按钮：重新读取、关闭窗口与加载更多。 */
function bindButtons() {
  const refresh = byId('refresh-button');
  const close = byId('close-button');
  const more = byId('load-more');
  if (refresh) refresh.addEventListener('click', /** 重新读取列表与详情。 */ () => { void reloadWindow(); });
  if (close) close.addEventListener('click', /** 关闭窗口，不写入答复。 */ () => { window.close(); });
  if (more) more.addEventListener('click', /** 读取下一页待答复问题。 */ () => { void loadList(surface.nextCursor); });
}

bindButtons();
void boot();
