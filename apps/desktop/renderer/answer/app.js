/**
 * C02 主进程答复窗口页面控制器
 * 只通过 window.myprojecttoolAnswer 读取上下文、待答复列表与详情并提交答复；
 * 页面拿不到主进程身份，动作与参数由主进程重新取用。提交被拒或冲突时保留表单与本地草稿，
 * 把草稿和已存答复分开显示，不自动写入，也不把失败显示成成功。
 */

/** 底部提示条的默认说明；读取成功后回到这句，不把上一次的冲突或错误留在画面上。 */
const DEFAULT_NOTICE = '答复由主进程可信入口写入；本窗口只读取真实服务记录。';

/** 页面状态：上下文、列表分页、当前详情、进行中标记与按问题编号保存的本地草稿。 */
const surface = { context: null, items: [], nextCursor: null, detail: null, selectedId: null, submitting: false,
  drafts: new Map() };

/** 取答复桥；缺失返回 null，不用假实现代替。 */
function bridge() {
  const api = window.myprojecttoolAnswer;
  return api && typeof api.getContext === 'function' ? api : null;
}

/** 取元素；页面骨架固定，缺失时返回 null 而不是抛错。 */
function byId(id) {
  return document.getElementById(id);
}

/** 取主进程下发的输入上限；缺失时由规则模块逐项退回兜底值。 */
function limitsOf() {
  return C02AnswerForm.limitsOf(surface.context);
}

/** 取某条问题保存的本地草稿；没有草稿返回 null。 */
function draftOf(questionId) {
  return surface.drafts.get(String(questionId)) || null;
}

/** 记住表单当前内容；提交被拒或冲突后重读时用它恢复，不覆盖服务记录。 */
function rememberDraft(form) {
  const question = surface.detail ? surface.detail.question : null;
  if (!question || !form) return;
  surface.drafts.set(String(question.id), C02AnswerForm.snapshot(form, question.revision));
}

/** 丢掉某条问题的本地草稿；保存成功或用户主动放弃时调用。 */
function forgetDraft(questionId) {
  surface.drafts.delete(String(questionId));
}

/** 在表单内显示可改字段的说明，并把焦点移到该字段；字段不合法时不发送。 */
function showFormError(form, problem) {
  if (!form || !form.errorSlot) return;
  form.errorSlot.textContent = problem.message;
  form.errorSlot.hidden = false;
  const control = form[problem.field];
  if (control && typeof control.focus === 'function') control.focus();
}

/** 清掉上一次的字段说明与补救区；重新提交前调用，避免旧提示留在画面上。 */
function clearFormError(form) {
  if (!form || !form.errorSlot) return;
  form.errorSlot.textContent = '';
  form.errorSlot.hidden = true;
  if (form.recovery) { fill(form.recovery, []); form.recovery.hidden = true; }
}

/** 提交进行中禁用或恢复两个按钮，避免重复提交。 */
function toggleButtons(form, disabled) {
  if (form.submitButton) form.submitButton.disabled = disabled;
  if (form.cancelButton) form.cancelButton.disabled = disabled;
}

/** 显示底部提示条；tone 为空表示普通说明。 */
function notice(text, tone) {
  const box = byId('surface-notice');
  if (!box) return;
  box.textContent = text;
  box.className = tone ? `notice ${tone}` : 'notice';
}

/** 在详情区显示状态卡片并收起正文；给出问题编号时附带重新读取入口。 */
function showState(kind, title, detail, retryId) {
  const card = byId('detail-state');
  const body = byId('detail-body');
  if (!card || !body) return;
  const children = [node('span', 'state-title', title), node('span', 'state-detail', detail)];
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
  fill(list, surface.items.map(/** 逐条生成列表项。 */ (item) => buildListItem(item)));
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

/** 渲染可答复表单：把上限与本地草稿交给视图，草稿在输入时持续记住。 */
function renderAnswerForm(answer, question, draft) {
  let form = null;
  form = C02AnswerView.buildAnswerForm({ question, limits: limitsOf(), draft, onInput: /** 输入即记住草稿。 */ () => {
    rememberDraft(form);
  } });
  answer.append(node('div', 'section-title', '答复'));
  if (draft) {
    answer.append(node('p', 'form-hint',
      `已恢复本地草稿：基于第 ${String(draft.revision)} 版；本次提交前请核对内容与修订。`));
  }
  answer.append(form.element);
  answer.append(C02AnswerView.buildFormActions(form, {
    onSubmit: /** 按表单内容提交答复。 */ () => { void submitAnswer(form); },
    onCancel: /** 取消不提交，直接关闭窗口。 */ () => { window.close(); }
  }));
}

/** 渲染已存答复；本地还有草稿时单独成卡，写明两边的修订号并可放弃。 */
function renderDecision(answer, question, decision, draft) {
  answer.append(node('div', 'section-title', '答复记录'));
  answer.append(C02AnswerView.buildDecisionBlock(decision));
  if (question.status === 'expired') answer.append(node('p', 'state-detail', '这条问题已过期，不能答复。'));
  if (draft) {
    answer.append(C02AnswerView.buildDraftCard(draft, question, /** 放弃草稿只清本地内容。 */ () => {
      forgetDraft(question.id);
      renderDetail();
    }));
  }
}

/** 渲染问题详情主面板：头部、字段、背景，以及答复表单或已有答复记录。 */
function renderDetail() {
  const card = byId('detail-state');
  const body = byId('detail-body');
  if (!card || !body || !surface.detail) return;
  const { question, decision, receipts } = surface.detail;
  const draft = draftOf(question.id);
  const answer = node('div', 'section');
  fill(body, [C02AnswerView.buildDetailHead(question), C02AnswerView.buildDetailMeta(question, receipts),
    C02AnswerView.buildDetailBackground(question), answer]);
  if (question.status === 'open') renderAnswerForm(answer, question, draft);
  else renderDecision(answer, question, decision, draft);
  card.hidden = true;
  body.hidden = false;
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

/** 提交答复：先按主进程上限拦下可改的问题，再按已读取的修订与对象版本原样报出。 */
async function submitAnswer(form) {
  const api = bridge();
  const question = surface.detail ? surface.detail.question : null;
  if (!api || !question || surface.submitting) return;
  const values = readForm(form);
  const problem = C02AnswerForm.validate(values, limitsOf());
  if (problem !== null) { showFormError(form, problem); notice(problem.message, 'error'); return; }
  clearFormError(form);
  rememberDraft(form);
  surface.submitting = true;
  toggleButtons(form, true);
  notice('正在提交答复…', '');
  const result = await api.submitAnswer({ questionId: question.id, revision: question.revision,
    objectVersion: question.objectVersion, content: values.content, scope: values.scope,
    action: values.action, basis: values.basis, deadline: values.deadline });
  surface.submitting = false;
  toggleButtons(form, false);
  applySubmitResult(result, form);
}

/** 保存成功：丢掉已写入的草稿，用服务返回的问题与答复重绘，再重读列表。 */
function applySaved(result) {
  const data = result.data || {};
  if (data.question) {
    forgetDraft(data.question.id);
    surface.detail = { question: data.question, decision: data.decision || null, receipts: [] };
  }
  renderDetail();
  notice(`答复已保存：第 ${String(result.revision)} 版。`, 'ok');
  void loadList();
}

/** 冲突说明：本次没有覆盖任何内容，草稿留在表单里，另给重新读取入口。 */
function applyConflict(form) {
  const message = '冲突：这条问题在你提交前已被改动，本次没有覆盖任何内容；草稿仍保留在下方。';
  notice(message, 'error');
  showFormError(form, { field: '', message });
  if (!form || !form.recovery) return;
  const retry = node('button', 'btn', '读取当前答复并对比');
  retry.type = 'button';
  retry.dataset.answerAction = 'reload-conflict';
  retry.addEventListener('click', /** 重新读取后把已存答复与本地草稿分开显示。 */ () => { void selectQuestion(surface.selectedId); });
  fill(form.recovery, [retry]);
  form.recovery.hidden = false;
}

/** 无权限说明：答复必须从主进程可信窗口发起，本次草稿仍留在表单里。 */
function applyDenied(form) {
  const message = '无权限：本次没有写入答复；草稿仍保留在下方。';
  notice(message, 'error');
  showFormError(form, { field: '', message });
}

/** 普通失败：照录服务给出的编号与原因，表单与草稿保持可改。 */
function failSubmit(form, headline, detail) {
  const message = detail ? `${headline}（${detail}）草稿仍保留在表单里，可直接修改后重新提交。`
    : `${headline}草稿仍保留在表单里，可直接修改后重新提交。`;
  notice(message, 'error');
  showFormError(form, { field: '', message });
}

/** 按提交结果更新界面：成功、冲突、无权限、未接通与普通失败各自说明。 */
function applySubmitResult(result, form) {
  if (!result) { failSubmit(form, '未接通：没有取得已确认结果。', ''); return; }
  if (result.ok === true) { applySaved(result); return; }
  if (result.error === 'CONFLICT_VERSION') { applyConflict(form); return; }
  if (result.error === 'PERMISSION_DENIED') { applyDenied(form); return; }
  const code = textOf(result.error, '未知错误');
  failSubmit(form, `答复没有保存：${code}。`, textOf(result.message, ''));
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

/** 重新读取：清掉旧详情后重走上下文、列表与详情；本地草稿按问题编号保留。 */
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
