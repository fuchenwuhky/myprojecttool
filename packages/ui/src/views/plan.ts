/**
 * @file plan.ts
 * @description 1. 工作计划视图渲染器：纯净大白话标题、当前步骤焦点卡片与本期步骤列表（支持 A 风格专用贴图）。
 */
import type { StepViewModel, RecordViewModel } from '../types/models.ts';
import { escapeHtml } from '../components/common.ts';
import { renderIcon } from '../components/icons.ts';

/**
 * 检查步骤是否被标记为当前正在执行的步骤。
 * @param s 待检查的步骤模型
 * @returns 是否为当前步骤
 */
function isCurrentStep(s: StepViewModel): boolean {
  return s.isCurrent;
}

/**
 * 格式化单条最近记录按钮行 HTML。
 * @param r 记录模型
 * @returns 单条记录行 HTML 字符串
 */
function renderRecentRow(r: RecordViewModel): string {
  return `
    <button class="recent-row" data-record="${escapeHtml(r.id)}">
      <span class="event-icon">${renderIcon('history')}</span>
      <span>${escapeHtml(r.title)}<span class="recent-source">${escapeHtml(r.sourceLabel)}</span></span>
      <time>${escapeHtml(r.time)}</time>
    </button>
  `;
}

/**
 * 渲染步骤列表行 HTML。
 * @param step 步骤模型
 * @param expanded 是否处于展开状态
 * @returns 步骤项 HTML 字符串
 */
function renderStepItem(step: StepViewModel, expanded: boolean): string {
  const currentCls = step.isCurrent ? 'current' : '';
  const bodyHidden = expanded ? '' : 'hidden';

  return `<div class="step">
    <button class="step-button" data-step="${escapeHtml(step.id)}" aria-expanded="${expanded}">
      <span class="step-index ${currentCls}">${escapeHtml(step.id)}</span>
      <span class="step-text">
        <span class="step-title">${escapeHtml(step.title)}</span>
        <span class="step-subtitle">${escapeHtml(step.subtitle)}</span>
      </span>
      <span class="step-status ${currentCls}">${escapeHtml(step.status)}</span>
      ${renderIcon('chevron')}
    </button>
    <div class="step-body" id="step-body-${escapeHtml(step.id)}" ${bodyHidden}>
      <h3>要做什么</h3>
      <p>${escapeHtml(step.task)}</p>
      <h3>怎样算做好</h3>
      <p>${escapeHtml(step.target)}</p>
      <div class="step-links">
        <button class="text-button" data-action="open-plan-doc">${renderIcon('document')}查看计划</button>
        <button class="text-button" data-proof="${escapeHtml(step.id)}">${renderIcon('folder')}查看证明说明</button>
      </div>
    </div>
  </div>`;
}

/**
 * 渲染“工作计划”完整页面 HTML。
 * @param steps 步骤列表
 * @param recentRecords 最近记录列表
 * @param expandedStepId 当前展开的步骤 ID
 * @param imageBasePath 静态素材基础路径
 * @returns 完整页面 HTML 字符串
 */
export function renderPlanView(
  steps: ReadonlyArray<StepViewModel>,
  recentRecords: ReadonlyArray<RecordViewModel>,
  expandedStepId?: string | null,
  imageBasePath: string = 'assets/images'
): string {
  const current = steps.find(isCurrentStep) || steps[0];
  let stepsHtml = '';
  for (const s of steps) {
    stepsHtml += renderStepItem(s, s.id === expandedStepId);
  }
  const recentRows = recentRecords.slice(0, 3).map(renderRecentRow).join('');

  return `<section id="plan-page" aria-labelledby="plan-heading">
    <div class="page-heading">
      <h1 id="plan-heading">工作计划</h1>
      <button class="button outline" data-action="open-plan-doc">${renderIcon('document')}查看计划</button>
    </div>

    ${current ? `
    <section class="current-step" aria-labelledby="current-title">
      <div style="flex:1;">
        <div class="eyebrow"><span class="small-dot dark"></span>正在进行 <span>第 ${escapeHtml(current.id)} / ${steps.length} 步</span></div>
        <h2 id="current-title">${escapeHtml(current.title)}</h2>
        <p>${escapeHtml(current.task)}</p>
        <div class="current-meta">${escapeHtml(current.assignee)}<span>·</span>dsh<span>·</span>最近活动</div>
      </div>
      <div class="current-art-box" style="margin-left:24px; flex-shrink:0;">
        <img src="${escapeHtml(`${imageBasePath}/planning.png`)}" alt="" style="width:140px; height:115px; object-fit:contain;" />
      </div>
      <button class="button primary" data-action="jump-records">查看相关记录${renderIcon('arrow')}</button>
    </section>` : ''}

    <section class="steps-section" aria-labelledby="steps-heading">
      <div class="section-heading">
        <h2 id="steps-heading">本期步骤</h2>
        <span>1 项已提交 · 1 项进行中 · 1 项未开始</span>
      </div>
      <div id="steps-list" class="steps-list">${stepsHtml}</div>
    </section>

    <section class="recent-section" aria-labelledby="recent-heading">
      <div class="section-heading">
        <h2 id="recent-heading">最近记录</h2>
        <button class="text-button" data-action="jump-records">查看全部${renderIcon('arrow')}</button>
      </div>
      <div id="recent-list">${recentRows}</div>
    </section>
  </section>`;
}
