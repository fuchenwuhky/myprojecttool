/**
 * @file records.ts
 * @description 2. 工作记录视图渲染器：舒展记录表格、未归属步骤标记与抽屉详情。
 */
import type { RecordViewModel } from '../types/models.js';
import { escapeHtml } from '../components/common.js';
import { renderIcon } from '../components/icons.js';

/**
 * 检查记录是否属于待人工核对确认的记录（无明确 stageId 归属）。
 * @param r 记录模型
 * @returns 是否处于等待确认状态
 */
function isPendingRecord(r: RecordViewModel): boolean {
  return !r.stageId;
}

/**
 * 构造“工作记录”空状态卡片 HTML。
 * @returns 空状态卡片 HTML 字符串
 */
function buildEmptyRecordsState(): string {
  return `<div class="empty-state-card" style="padding: 40px 24px; text-align: center; background: var(--bg-soft); border-radius: var(--radius-card); border: 1px dashed var(--border-color); margin-top: 16px;">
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
  const occurredText = r.occurredAt ? (r.occurredAt.length >= 19 ? r.occurredAt.substring(11, 19) : r.occurredAt) : '未提供';
  const collectedText = r.collectedAt ? (r.collectedAt.length >= 19 ? r.collectedAt.substring(11, 19) : r.collectedAt) : r.time;
  const manualTag = r.isManualStage ? '<small style="display:block;font-size:10px;color:var(--text-secondary);margin-top:2px;">工具记录，阶段由人工关联</small>' : '';

  return `<button class="record-row" data-record="${escapeHtml(r.id)}" data-action="open-record-detail" data-record-id="${escapeHtml(r.id)}">
    <span class="record-main">
      <strong>${escapeHtml(r.title)}</strong>
      <small>${escapeHtml(r.sourceLabel)} · ${escapeHtml(r.summary.length > 500 ? r.summary.substring(0, 500) + '…' : r.summary)}</small>
    </span>
    <span class="record-stage ${stageCls}">${stageText}${manualTag}</span>
    <span class="record-kind">${escapeHtml(r.kind)}</span>
    <div class="record-time-block" style="display:flex;flex-direction:column;font-size:11px;color:var(--text-secondary);text-align:right;">
      <span>发生: ${escapeHtml(occurredText)}</span>
      <span>取得: ${escapeHtml(collectedText)}</span>
    </div>
  </button>`;
}

/**
 * 渲染“工作记录”完整页面 HTML。
 * @param records 记录列表
 * @param activeTab 选中的 Tab ('all' | 'pending')
 * @returns 完整页面 HTML 字符串
 */
export function renderRecordsView(
  records: ReadonlyArray<RecordViewModel>,
  activeTab: 'all' | 'pending' = 'all'
): string {
  const pendingCount = records.filter(isPendingRecord).length;
  const filtered = activeTab === 'pending' ? records.filter(isPendingRecord) : records;
  const contentHtml = filtered.length === 0
    ? buildEmptyRecordsState()
    : `<div id="records-list">${filtered.map(renderRecordRow).join('')}</div>`;

  return `<section id="records-page" aria-labelledby="records-heading">
    <div class="page-heading">
      <h1 id="records-heading">工作记录</h1>
      <button class="button small outline" data-action="query-operation-result">查询操作结果</button>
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
        <span>当前视图 · 共 ${records.length} 条</span>
        <span>显示 ${filtered.length} 条 (默认每页 50 条)</span>
      </div>
      <div class="record-columns" aria-hidden="true">
        <span>做了什么</span>
        <span>所属步骤</span>
        <span>记录方式</span>
        <span>时间 (发生/取得)</span>
      </div>
      ${contentHtml}
      <p class="records-footnote">记录说明发生了什么，工作是否完成仍需查看验收结果。发生时间缺失标注“未提供”，人工指定步骤标有“工具记录，阶段由人工关联”。</p>
    </div>
  </section>`;
}
