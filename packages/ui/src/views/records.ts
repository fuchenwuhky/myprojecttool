/**
 * @file records.ts
 * @description 2. 工作记录视图渲染器：舒展记录表格、未归属步骤标记与抽屉详情。
 */
import type { RecordViewModel } from '../types/models.ts';
import { escapeHtml } from '../components/common.ts';
import { renderIcon } from '../components/icons.ts';

/**
 * 渲染单条记录行 HTML。
 * @param r 记录模型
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
 */
export function renderRecordsView(
  records: ReadonlyArray<RecordViewModel>,
  activeTab: 'all' | 'pending' = 'all'
): string {
  const pendingCount = records.filter(r => !r.stageId).length;
  const filtered = activeTab === 'pending' ? records.filter(r => !r.stageId) : records;
  const rowsHtml = filtered.map(renderRecordRow).join('');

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
      <div id="records-list">${rowsHtml}</div>
      <p class="records-footnote">记录说明发生了什么，工作是否完成仍需查看验收结果。</p>
    </div>
  </section>`;
}
