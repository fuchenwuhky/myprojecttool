/**
 * @file records.ts
 * @description 2. 工作记录视图渲染器：舒展记录表格、未归属步骤标记与抽屉详情（支持 A 风格专用贴图）。
 */
import type { RecordViewModel } from '../types/models.ts';
import { escapeHtml } from '../components/common.ts';
import { renderIcon } from '../components/icons.ts';

/**
 * 检查记录是否属于待人工核对确认的记录（无明确 stageId 归属）。
 * @param r 记录模型
 * @returns 是否处于等待确认状态
 */
function isPendingRecord(r: RecordViewModel): boolean {
  return !r.stageId;
}

/**
 * 构造“工作记录”空状态卡片 HTML（仅在无记录时展示专用纸卷贴图）。
 * @param imageBasePath 静态素材路径
 * @returns 空状态卡片 HTML 字符串
 */
function buildEmptyRecordsState(imageBasePath: string): string {
  return `<div class="empty-state-card" style="padding: 40px 24px; text-align: center; background: var(--bg-soft); border-radius: var(--radius-card); border: 1px dashed var(--border-color); margin-top: 16px;">
    <img src="${escapeHtml(`${imageBasePath}/records.png`)}" alt="" style="width: 140px; height: 115px; object-fit: contain; margin-bottom: 16px;" />
    <h3 style="margin: 0 0 8px 0; font-size: 17px; font-weight: 600;">还没有工作记录</h3>
    <p style="margin: 0; color: var(--text-secondary); font-size: 14px;">记录产生后将自动显示在这里，并标注所属步骤与记录方式。</p>
  </div>`;
}

/**
 * 渲染单条记录行 HTML。
 * @param r 记录模型
 * @returns 单条记录行 HTML 字符串
 */
function renderRecordRow(r: RecordViewModel): string {
  const stageText = r.stageId ? `第 ${escapeHtml(r.stageId)} 步` : '等你确认';
  const stageCls = r.stageId ? '' : 'pending';

  return `<button class="record-row" data-record="${escapeHtml(r.id)}">
    <span class="record-main">
      <strong>${escapeHtml(r.title)}</strong>
      <small>${escapeHtml(r.sourceLabel)} · ${escapeHtml(r.summary)}</small>
    </span>
    <span class="record-stage ${stageCls}">${stageText}</span>
    <span class="record-kind">${escapeHtml(r.kind)}</span>
    <time class="record-time">${escapeHtml(r.time)}</time>
  </button>`;
}

/**
 * 渲染“工作记录”完整页面 HTML。
 * @param records 记录列表
 * @param activeTab 选中的 Tab ('all' | 'pending')
 * @param imageBasePath 静态素材路径
 * @returns 完整页面 HTML 字符串
 */
export function renderRecordsView(
  records: ReadonlyArray<RecordViewModel>,
  activeTab: 'all' | 'pending' = 'all',
  imageBasePath: string = 'assets/images'
): string {
  const pendingCount = records.filter(isPendingRecord).length;
  const filtered = activeTab === 'pending' ? records.filter(isPendingRecord) : records;
  const contentHtml = filtered.length === 0
    ? buildEmptyRecordsState(imageBasePath)
    : `<div id="records-list">${filtered.map(renderRecordRow).join('')}</div>`;

  return `<section id="records-page" aria-labelledby="records-heading">
    <div class="page-heading">
      <h1 id="records-heading">工作记录</h1>
    </div>

    <div class="record-tabs" role="tablist" aria-label="记录范围">
      <button id="all-tab" role="tab" aria-selected="${activeTab === 'all'}" data-tab="all">
        全部记录 <span>${records.length}</span>
      </button>
      <button id="pending-tab" role="tab" aria-selected="${activeTab === 'pending'}" data-tab="pending">
        等你确认 <span>${pendingCount}</span>
      </button>
    </div>

    <div class="filters">
      <label class="search">
        ${renderIcon('search')}
        <input id="record-search" type="search" placeholder="搜索工作记录" aria-label="搜索工作记录">
      </label>
      <select id="source-filter" aria-label="筛选记录来源">
        <option value="all">所有来源</option>
        <option value="dsh">dsh</option>
        <option value="manual">人工补充</option>
      </select>
      <select id="stage-filter" aria-label="筛选所属步骤">
        <option value="all">所有步骤</option>
        <option value="1">第 1 步</option>
        <option value="2">第 2 步</option>
        <option value="3">第 3 步</option>
        <option value="none">尚未确认</option>
      </select>
    </div>

    <div id="record-results" role="tabpanel">
      <div class="records-caption">
        <span>今天 · 10 月 15 日</span>
        <span>显示 ${filtered.length} 条</span>
      </div>
      <div class="record-columns" aria-hidden="true">
        <span>做了什么</span>
        <span>所属步骤</span>
        <span>记录方式</span>
        <span>时间</span>
      </div>
      ${contentHtml}
      <p class="records-footnote">记录说明发生了什么，工作是否完成仍需查看验收结果。</p>
    </div>
  </section>`;
}
