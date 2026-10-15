/**
 * @file notice.ts
 * @description 全局状态通知、告警横幅组件渲染器。
 */
import { escapeHtml } from './common.ts';
import { renderIcon } from './icons.ts';

export interface NoticeOptions {
  readonly id?: string;
  readonly type?: 'warning' | 'danger';
  readonly title: string;
  readonly description: string;
  readonly action?: {
    readonly label: string;
    readonly actionName: string;
  };
  readonly hidden?: boolean;
}

/**
 * 渲染标准状态横幅 HTML。
 * @param options 提示条配置选项
 * @returns 横幅 HTML 字符串
 */
export function renderNotice(options: NoticeOptions): string {
  const cls = options.type === 'danger' ? 'notice danger' : 'notice';
  const idAttr = options.id ? `id="${escapeHtml(options.id)}"` : '';
  const hiddenAttr = options.hidden ? 'hidden' : '';
  const actionBtn = options.action
    ? `<button class="button subtle" data-action="${escapeHtml(options.action.actionName)}">${escapeHtml(options.action.label)}</button>`
    : '';

  return `<div ${idAttr} class="${cls}" role="status" ${hiddenAttr}>
    ${renderIcon('alert')}
    <div>
      <strong>${escapeHtml(options.title)}</strong>
      <p>${escapeHtml(options.description)}</p>
    </div>
    ${actionBtn}
  </div>`;
}
