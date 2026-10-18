/**
 * @file dialog.ts
 * @description 原生 HTML5 <dialog> 弹窗与侧滑抽屉无障碍控制器与标头渲染器。
 */
import { escapeHtml } from './common.js';
import { renderIcon } from './icons.js';

/**
 * 安全打开模态对话框或抽屉，并维持无障碍焦点陷阱。
 * @param dialog 对话框 DOM 元素
 */
export function openModal(dialog: HTMLDialogElement | null): void {
  if (!dialog) return;
  if (typeof dialog.showModal === 'function') {
    dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

/**
 * 关闭对话框或抽屉。
 * @param dialog 对话框 DOM 元素
 */
export function closeModal(dialog: HTMLDialogElement | null): void {
  if (!dialog) return;
  if (typeof dialog.close === 'function') {
    dialog.close();
  } else {
    dialog.removeAttribute('open');
  }
}

/**
 * 渲染标准对话框/抽屉头部 HTML。
 * @param title 对话框主标题
 * @param eyebrow 小眉题
 * @param closeAction 关闭按钮动作名
 * @returns 头部 HTML 结构
 */
export function renderDialogHeader(title: string, eyebrow: string, closeAction: string): string {
  return `<header class="dialog-heading">
    <div>
      <span class="eyebrow">${escapeHtml(eyebrow)}</span>
      <h2>${escapeHtml(title)}</h2>
    </div>
    <button class="icon-button" data-action="${escapeHtml(closeAction)}" aria-label="关闭">
      ${renderIcon('close')}
    </button>
  </header>`;
}
