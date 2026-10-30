/**
 * C02 答复窗口的输入规则与本地草稿
 * 上限由主进程随上下文下发，与服务端 question.answer 的校验同源；这里只做发送前拦截与草稿读写，
 * 不放宽服务端校验，也不截断后当作成功。
 */

/** 主进程未下发上限时的兜底数字；只用于提示，最终仍以服务端结果为准。 */
const ANSWER_DEFAULT_LIMITS = { contentBytes: 16384, scope: 300, action: 100, basis: 2000 };

/** 四段必填正文的规则：说明文字、上限键与计量单位，顺序即页面上的校验顺序。 */
const ANSWER_FIELDS = [
  { name: 'content', label: '答复正文', empty: '答复正文不能为空。', key: 'contentBytes', unit: '字节' },
  { name: 'scope', label: '适用范围', empty: '适用范围不能为空。', key: 'scope', unit: '字' },
  { name: 'action', label: '待决定动作', empty: '待决定动作不能为空。', key: 'action', unit: '字' },
  { name: 'basis', label: '依据', empty: '依据不能为空。', key: 'basis', unit: '字' }
];

/** 草稿要记住的控件名；期限按用户输入的本地时间原样保存，再次读取时仍可编辑。 */
const ANSWER_DRAFT_FIELDS = ['content', 'scope', 'action', 'basis', 'deadline'];

/** 取主进程下发的上限；缺项或不是正整数时逐项退回兜底值。 */
function answerLimitsOf(context) {
  const given = context && context.limits && typeof context.limits === 'object' ? context.limits : {};
  const limits = {};
  for (const key of Object.keys(ANSWER_DEFAULT_LIMITS)) {
    const value = given[key];
    limits[key] = Number.isInteger(value) && value > 0 ? value : ANSWER_DEFAULT_LIMITS[key];
  }
  return limits;
}

/** 按 UTF-8 计字节数；正文上限按字节而不是字符。 */
function answerByteLength(text) {
  return new TextEncoder().encode(text).length;
}

/** 量出一段文字的实际占用：正文按字节，其余两段按字符。 */
function answerMeasure(field, value) {
  return field.key === 'contentBytes' ? answerByteLength(value) : value.length;
}

/** 检查一个字段：先看是否为空，再看是否超上限；返回可改字段与说明，合格返回 null。 */
function answerCheckField(field, values, limits) {
  const value = values[field.name];
  if (typeof value !== 'string' || value.length === 0) return { field: field.name, message: field.empty };
  const size = answerMeasure(field, value);
  const max = limits[field.key];
  if (size <= max) return null;
  return { field: field.name,
    message: `${field.label} ${size} ${field.unit}，超过 ${max} ${field.unit}上限，请精简后再提交。` };
}

/** 依次校验四段正文与期限；返回第一个不合法字段与说明，全部合格返回 null。 */
function answerValidate(values, limits) {
  for (const field of ANSWER_FIELDS) {
    const problem = answerCheckField(field, values, limits);
    if (problem !== null) return problem;
  }
  if (values.deadline === undefined) return { field: 'deadline', message: '答复期限格式不合法，请重新选择。' };
  return null;
}

/** 把表单当前内容收成一份草稿；带上作答依据的修订号，便于和已存答复对比。 */
function answerSnapshot(form, revision) {
  const draft = { revision };
  for (const name of ANSWER_DRAFT_FIELDS) draft[name] = form[name] ? String(form[name].value) : '';
  return draft;
}

/** 把草稿逐项写回表单控件；控件缺失时跳过，不新建假控件。 */
function answerApplyDraft(form, draft) {
  for (const name of ANSWER_DRAFT_FIELDS) {
    const control = form[name];
    if (control && typeof draft[name] === 'string') control.value = draft[name];
  }
}

/** 答复表单规则模块；页面控制器与视图都从这里取同一组上限与校验。 */
const C02AnswerForm = { limitsOf: answerLimitsOf, byteLength: answerByteLength, validate: answerValidate,
  snapshot: answerSnapshot, applyDraft: answerApplyDraft };
