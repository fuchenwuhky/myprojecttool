/**
 * @file sources.ts
 * @description 5. 工具关联视图渲染器：工具卡片、能力矩阵与关联核对确认表单。
 */
import type { SourceViewModel, SourceCapabilityViewModel } from '../types/models.js';
import { escapeHtml, renderBadge, renderFacts } from '../components/common.js';

/**
 * 渲染单个能力标签 HTML。
 * @param label 能力名称
 * @param state 能力状态
 * @returns 标签 HTML
 */
function renderCapTag(label: string, state: '未知' | '待验证' | '已验证可用' | '不支持'): string {
  return `<span class="capability-tag" style="display:inline-flex;gap:4px;font-size:12px;padding:2px 6px;border-radius:4px;background:var(--bg-soft);border:1px solid var(--border-color);">
    <span style="color:var(--text-secondary);">${escapeHtml(label)}:</span>
    <strong>${escapeHtml(state)}</strong>
  </span>`;
}

/**
 * 渲染工具来源能力矩阵标签组。
 * @param caps 能力集合
 * @returns 能力组 HTML
 */
function renderCapabilitiesBlock(caps?: SourceCapabilityViewModel): string {
  const c = caps ?? { eventIdentity: '未知', stageRecognition: '未知', backfill: '不支持', fieldSummary: '未知' };
  return `<div class="source-capabilities" style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--border-color);">
    <div style="font-size:12px;font-weight:600;margin-bottom:6px;color:var(--text-secondary);">能力状态标签 (与连接状态独立)</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px;">
      ${renderCapTag('事件标识', c.eventIdentity)}
      ${renderCapTag('阶段识别', c.stageRecognition)}
      ${renderCapTag('历史补录', c.backfill)}
      ${renderCapTag('摘要提取', c.fieldSummary)}
    </div>
  </div>`;
}

/**
 * 渲染单个工具来源卡片 HTML。
 * @param s 工具模型
 * @returns 工具卡片 HTML 字符串
 */
function renderSourceCard(s: SourceViewModel): string {
  const statusType = s.status === '正常可用' ? 'success' : (s.status === '手动记录模式' ? 'warning' : 'neutral');
  const isEnabled = s.enabled !== false;
  const toggleBtnText = isEnabled ? '停用此来源' : '启用此来源';
  const toggleBtnCls = isEnabled ? 'button small outline' : 'button small primary';

  return `<div class="source-card">
    <div class="source-card-header">
      <strong>${escapeHtml(s.name)}${s.version ? ` (${escapeHtml(s.version)})` : ''}</strong>
      ${renderBadge(s.status, statusType)}
    </div>
    <p>${escapeHtml(s.duty)}</p>
    <dl class="facts">
      ${renderFacts([
        ['允许观察范围', s.allowedRoot ?? '项目根目录内'],
        ['验证依据', s.basis],
        ['当前会话', s.currentSession],
        ['运行目录', s.runtimeDir]
      ])}
    </dl>
    ${renderCapabilitiesBlock(s.capabilities)}
    <div style="margin-top:12px;display:flex;justify-content:flex-end;">
      <button class="${toggleBtnCls}" data-action="toggle-source" data-source-id="${escapeHtml(s.id)}" data-enabled="${String(isEnabled)}" data-rev="${s.revision ?? 1}">
        ${toggleBtnText}
      </button>
    </div>
  </div>`;
}

/**
 * 渲染“工具关联”完整页面 HTML。
 * @param sources 工具列表
 * @returns 完整页面 HTML 字符串
 */
export function renderSourcesView(
  sources: ReadonlyArray<SourceViewModel>
): string {
  const cardsHtml = sources.map(renderSourceCard).join('');

  return `<section id="sources-page" aria-labelledby="sources-heading">
    <div class="page-heading">
      <h1 id="sources-heading">工具关联</h1>
    </div>

    <div class="source-grid" id="source-list">${cardsHtml}</div>

    <div class="form-card">
      <div class="form-section-title">将工具会话与步骤关联</div>
      <div class="form-grid">
        <div class="form-group">
          <label for="bind-source-session">工具与当前会话</label>
          <select id="bind-source-session">
            <option value="sess-20261013-004">dsh · 会话 sess-20261013-004 (活动中)</option>
            <option value="sess-anti-001">反重力 · 界面改稿专用会话 (活动中)</option>
          </select>
          <span class="form-explain">选择当前正在产生操作记录且经后端核准的有效工具会话。</span>
        </div>
        <div class="form-group">
          <label for="bind-target-stage">目标步骤</label>
          <select id="bind-target-stage">
            <option value="2">第 2 步 · 制作桌面安装包与本地存储 (进行中)</option>
            <option value="1">第 1 步 · 搭建项目结构与基础检查 (已提交)</option>
            <option value="3">第 3 步 · 保存任务与计划内容 (未开始)</option>
          </select>
          <span class="form-explain">指定该会话中记录归属的计划步骤。</span>
        </div>
        <div class="form-group full">
          <label for="bind-target-role">对应承担人员与角色</label>
          <select id="bind-target-role">
            <option value="ROLE-001">ROLE-001 后端开发 (承担者: dsh + deepseek)</option>
            <option value="ROLE-002">ROLE-002 前端开发 (承担者: 反重力 + Gemini)</option>
          </select>
        </div>
      </div>

      <div class="bind-preview-box">
        <strong>关联核对确认</strong>
        <p id="bind-preview-text">即将关联：工具记录，阶段由人工关联。关联操作将建立新绑定区间，不修改历史事件归属。</p>
      </div>

      <div class="form-actions">
        <button class="button primary" data-action="confirm-bind">确认关联</button>
        <span class="form-explain" style="margin-left:auto;">工具记录，阶段由人工关联；失效任职或失效来源不能新绑定。</span>
      </div>
    </div>
  </section>`;
}
