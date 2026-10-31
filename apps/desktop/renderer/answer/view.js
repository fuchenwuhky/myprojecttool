/**
 * C02 答复窗口的视图构件
 * 只按服务返回的内容建节点，不拼 HTML、不执行服务文本；表单控件带 dataset.answerField，
 * 草稿与已存答复分成两块显示，避免把本地未保存内容当成服务记录。
 */

/** 服务状态到中文标签；未列出的状态原样显示，不猜测。 */
const ANSWER_STATUS_LABELS = {
  open: '待答复', answered: '已答复', received: '已回传', acknowledged: '已收到', 'in-progress': '执行中',
  'result-succeeded': '结果已声明·成功', 'result-failed': '结果已声明·失败', 'result-unknown': '结果未知',
  expired: '已过期', revoked: '已撤回'
};

/** 建元素并设置样式类与纯文本。 */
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
  return ANSWER_STATUS_LABELS[status] || textOf(status, '状态未登记');
}

/** ISO 时间转本地可读时间；空值显示未提供，不推测。 */
function timeText(value) {
  if (typeof value !== 'string' || value.length === 0) return '未提供';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('zh-CN', { hour12: false });
}

/** 建一行只读字段；值缺失时显示占位。 */
function buildField(label, value) {
  const row = node('div', 'field');
  row.append(node('span', '', label));
  row.append(node('span', 'field-value', textOf(value, '未登记')));
  return row;
}

/** 预制模板配置。 */
const BASIS_PRESETS = [
  { label: '选择预制依据（可自定义）...', value: '' },
  { label: '已核对当前工序交付物与技术规范', value: '已核对当前工序交付物与技术规范' },
  { label: '经技术负责人评审与独立复核确认', value: '经技术负责人评审与独立复核确认' },
  { label: '依照当前周期总体计划与协作约定规范', value: '依照当前周期总体计划与协作约定规范' },
  { label: '现场事实记录核验无误，符合准入条件', value: '现场事实记录核验无误，符合准入条件' },
  { label: '清空依据（自定义）', value: '__custom__' }
];

const SCOPE_PRESETS = [
  { label: '选择预制范围（可自定义）...', value: '' },
  { label: '本问题关联的工序节点与任务子项', value: '本问题关联的工序节点与任务子项' },
  { label: '当前周期开发与验收各阶段', value: '当前周期开发与验收各阶段' },
  { label: '全项目范围同类规范与接口', value: '全项目范围同类规范与接口' },
  { label: '清空范围（自定义）', value: '__custom__' }
];

/** 获取正文预制模板列表。 */
function contentPresetsOf(sug) {
  const list = [{ label: '选择预制答复方案...', value: '' }];
  if (sug) list.push({ label: `同意建议方案：${sug}`, value: `同意建议方案：${sug}` });
  list.push(
    { label: '同意按现有规范推进，准予实施。', value: '同意按现有规范推进，准予实施。' },
    { label: '已核对交付成果，验收通过，继续下一步。', value: '已核对交付成果，验收通过，继续下一步。' },
    { label: '规范或产物不满足要求，退回原节点返工。', value: '规范或产物不满足要求，退回原节点返工。' },
    { label: '清空正文（自定义）', value: '__custom__' }
  );
  return list;
}

/** 建预制选项下拉选择器。 */
function createPresetSelect(presets, targetControl, onInput) {
  const select = node('select', 'preset-select');
  for (const p of presets) {
    const opt = node('option', '', p.label);
    opt.value = p.value;
    select.append(opt);
  }
  select.addEventListener('change', /** 切换预制选项并写入目标输入框。 */ () => {
    const v = select.value;
    if (v === '__custom__') targetControl.value = '';
    else if (v) targetControl.value = v;
    if (onInput) onInput();
    select.selectedIndex = 0;
  });
  return select;
}

/** 建带标签与预制选项的输入区，返回表单控件容器。 */
function buildInput(labelText, control, hint, presetSelect) {
  const wrapper = node('div', 'form-field');
  const header = node('div', 'form-field-header');
  header.append(node('span', 'form-label', labelText));
  if (presetSelect) header.append(presetSelect);
  wrapper.append(header);
  wrapper.append(control);
  if (hint) wrapper.append(node('span', 'form-hint', hint));
  return wrapper;
}

/** 建四段正文与期限控件；默认智能带入动作、建议、范围与常用依据。 */
function createControls(question) {
  const content = node('textarea');
  content.rows = 4;
  content.placeholder = '写清楚你的决定与边界，或从右上角选择预制方案。';
  content.value = question.suggestion ? `同意建议方案：${question.suggestion}` : '同意按现有规范推进，准予实施。';

  const scope = node('input', '');
  scope.type = 'text';
  scope.placeholder = '这项决定影响哪些范围，可从右上角选择预制范围。';
  scope.value = question.nodeId ? `本问题及关联节点（${question.nodeId}）` : '本问题关联的工序节点与任务子项';

  const action = node('input', '');
  action.type = 'text';
  action.value = textOf(question.action, '确认批准');

  const basis = node('textarea');
  basis.rows = 2;
  basis.placeholder = '依据或已核对的事实；可从右上角选择常用依据。';
  basis.value = '已核对当前工序交付物与技术规范';

  const deadline = node('input', '');
  deadline.type = 'datetime-local';
  content.dataset.answerField = 'content';
  scope.dataset.answerField = 'scope';
  action.dataset.answerField = 'action';
  basis.dataset.answerField = 'basis';
  deadline.dataset.answerField = 'deadline';
  return { content, scope, action, basis, deadline };
}

/** 拼出表单：字段、字节计数、错误槽与冲突时的补救区；控件变化时回报调用方。 */
function assembleForm(controls, limits, onInput, question) {
  const form = node('div');
  const counter = node('span', 'form-hint', `${answerByteLength(controls.content.value)} / ${limits.contentBytes} 字节`);
  const errorSlot = node('p', 'form-error');
  const recovery = node('div', 'form-recovery');
  errorSlot.hidden = true;
  recovery.hidden = true;
  const notify = /** 响应字段输入并更新字节计数与草稿。 */ () => {
    counter.textContent = `${answerByteLength(controls.content.value)} / ${limits.contentBytes} 字节`;
    if (onInput) onInput();
  };
  for (const control of Object.values(controls)) control.addEventListener('input', notify);

  const contentSel = createPresetSelect(contentPresetsOf(question.suggestion), controls.content, notify);
  const scopeSel = createPresetSelect(SCOPE_PRESETS, controls.scope, notify);
  const basisSel = createPresetSelect(BASIS_PRESETS, controls.basis, notify);

  form.append(buildInput('答复正文（必填）', controls.content, '按 UTF-8 字节计，超过上限整次拒绝。', contentSel));
  form.append(buildInput('适用范围（必填）', controls.scope, null, scopeSel));
  form.append(buildInput('待决定动作（必填）', controls.action));
  form.append(buildInput('依据（必填）', controls.basis, null, basisSel));
  form.append(buildInput('答复期限（可选）', controls.deadline, '留空表示不设期限；非空时按本地时间换算为 UTC。'));
  form.append(counter, errorSlot, recovery);
  return { element: form, counter, errorSlot, recovery, ...controls };
}

/** 建答复表单：把主进程下发的上限与本地草稿一并带上，返回各控件供控制器读写。 */
function buildAnswerForm(options) {
  const form = assembleForm(createControls(options.question), options.limits, options.onInput, options.question);
  if (options.draft) {
    C02AnswerForm.applyDraft(form, options.draft);
    form.counter.textContent = `${C02AnswerForm.byteLength(form.content.value)} / ${options.limits.contentBytes} 字节`;
  }
  return form;
}

/** 建表单按钮区：提交与取消；取消只关闭窗口，不写入任何答复。 */
function buildFormActions(form, handlers) {
  const actions = node('div', 'form-actions');
  const cancel = node('button', 'btn', '取消');
  cancel.type = 'button';
  cancel.dataset.answerAction = 'cancel';
  cancel.addEventListener('click', /** 取消不提交，直接关闭窗口。 */ handlers.onCancel);
  const submit = node('button', 'btn btn-primary', '提交答复');
  submit.type = 'button';
  submit.dataset.answerAction = 'submit';
  submit.addEventListener('click', /** 按表单内容提交答复。 */ handlers.onSubmit);
  actions.append(cancel, submit);
  form.submitButton = submit;
  form.cancelButton = cancel;
  return actions;
}

/** 渲染答复记录：正文、范围、动作、依据、期限与生效状态都只认服务返回。 */
function buildDecisionBlock(decision) {
  if (!decision) return node('p', 'state-detail', '服务里这条问题没有答复记录。');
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

/** 建本地草稿卡：写明草稿基于哪一版、服务当前是哪一版，并给出放弃入口。 */
function buildDraftCard(draft, question, onDiscard) {
  const card = node('div', 'draft-card');
  card.append(node('span', 'draft-title', '本地草稿（未保存）'));
  card.append(node('p', 'form-hint',
    `这份草稿基于第 ${String(draft.revision)} 版；服务当前为第 ${String(question.revision)} 版，不会自动写入。`));
  card.append(buildField('答复正文', draft.content));
  card.append(buildField('适用范围', draft.scope));
  card.append(buildField('待决定动作', draft.action));
  card.append(buildField('依据', draft.basis));
  card.append(buildField('答复期限', draft.deadline ? timeText(draft.deadline) : '未设期限'));
  const discard = node('button', 'btn btn-quiet', '放弃本地草稿');
  discard.type = 'button';
  discard.dataset.answerAction = 'discard-draft';
  discard.addEventListener('click', /** 放弃草稿只清本地内容，不改服务记录。 */ onDiscard);
  card.append(discard);
  return card;
}

/** 答复窗口视图模块；控制器按名字取用，避免外部直接改这些构件。 */
const C02AnswerView = { node, fill, textOf, statusText, timeText, buildField, buildInput, buildAnswerForm,
  buildFormActions, buildDecisionBlock, buildDetailHead, buildDetailMeta, buildDetailBackground, buildDraftCard };
