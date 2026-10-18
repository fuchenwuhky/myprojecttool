/**
 * @file common.ts
 * @description 通用基础微组件与 XSS 安全文本转义工具函数。
 */

/**
 * 将特殊字符映射为安全 HTML 转义实体。
 * @param ch 匹配到的特殊字符
 * @returns 对应的 HTML 字符实体
 */
function escapeChar(ch: string): string {
  switch (ch) {
    case '&': return '&amp;';
    case '<': return '&lt;';
    case '>': return '&gt;';
    case '"': return '&quot;';
    case "'": return '&#39;';
    default: return ch;
  }
}

/**
 * 转义字符串中的 HTML 特殊字符，彻底杜绝 XSS 注入风险。
 * @param value 待转义的原始字符串或未知类型值
 * @returns 经过转义的安全 HTML 字符串
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return str.replace(/[&<>"']/g, escapeChar);
}

/**
 * 渲染状态徽章小组件。
 * @param text 徽章显示的文案
 * @param statusType 状态类型 ('success' | 'warning' | 'danger' | 'neutral')
 * @returns 徽章 HTML 片段
 */
export function renderBadge(text: string, statusType: 'success' | 'warning' | 'danger' | 'neutral' = 'neutral'): string {
  const cls = statusType === 'neutral' ? '' : statusType;
  return `<span class="tag-badge ${cls}"><span class="small-dot"></span>${escapeHtml(text)}</span>`;
}

/**
 * 格式化单条事实键值对 HTML 片段。
 * @param entry 键值元组
 * @returns 单个事实项的 HTML 字符串
 */
function formatFactEntry([label, val]: readonly [string, string]): string {
  return `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(val)}</dd></div>`;
}

/**
 * 渲染键值对事实定义列表 (dl.facts)。
 * @param facts 键值对数组
 * @returns HTML dl 内部结构片段
 */
export function renderFacts(facts: ReadonlyArray<readonly [string, string]>): string {
  return facts.map(formatFactEntry).join('');
}

/**
 * 渲染标准化按钮组件。
 * @param label 按钮文案
 * @param variant 风格变体 ('primary' | 'outline' | 'subtle')
 * @param action 自定义 data-action 属性
 * @param iconSvg 可选的内部 SVG 字符串
 * @returns 按钮 HTML 字符串
 */
export function renderButton(label: string, variant: 'primary' | 'outline' | 'subtle', action: string, iconSvg?: string): string {
  const iconPart = iconSvg ? iconSvg : '';
  return `<button class="button ${variant}" data-action="${escapeHtml(action)}">${iconPart}${escapeHtml(label)}</button>`;
}
