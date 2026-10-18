/**
 * @file sources.ts
 * @description 5. 工具关联视图渲染器：工具卡片与关联核对确认表单（支持 A 风格专用贴图）。
 */
import type { SourceViewModel } from '../types/models.ts';
import { escapeHtml, renderBadge, renderFacts } from '../components/common.ts';

/**
 * 渲染单个工具来源卡片 HTML。
 * @param s 工具模型
 * @returns 工具卡片 HTML 字符串
 */
function renderSourceCard(s: SourceViewModel): string {
  const statusType = s.status === '正常可用' ? 'success' : (s.status === '手动记录模式' ? 'warning' : 'neutral');

  return `<div class="source-card">
    <div class="source-card-header">
      <strong>${escapeHtml(s.name)}</strong>
      ${renderBadge(s.status, statusType)}
    </div>
    <p>${escapeHtml(s.duty)}</p>
    <dl class="facts">
      ${renderFacts([
        ['连接依据', s.basis],
        ['当前会话', s.currentSession],
        ['运行目录', s.runtimeDir]
      ])}
    </dl>
  </div>`;
}

/**
 * 渲染“工具关联”完整页面 HTML。
 * @param sources 工具列表
 * @param imageBasePath 静态素材路径
 * @returns 完整页面 HTML 字符串
 */
export function renderSourcesView(
  sources: ReadonlyArray<SourceViewModel>,
  imageBasePath: string = 'assets/images'
): string {
  const cardsHtml = sources.map(renderSourceCard).join('');

  return `<section id="sources-page" aria-labelledby="sources-heading">
    <div class="page-heading">
      <h1 id="sources-heading">工具关联</h1>
    </div>

    <div class="source-grid" id="source-list">${cardsHtml}</div>

    <div class="form-card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div style="flex:1;">
          <div class="form-section-title">将工具会话与步骤关联</div>
          <div class="form-grid">
            <div class="form-group">
              <label for="bind-source-session">工具与当前会话</label>
              <select id="bind-source-session">
                <option value="sess-20261013-004">dsh · 会话 sess-20261013-004 (活动中)</option>
                <option value="sess-anti-001">反重力 · 界面改稿专用会话 (活动中)</option>
              </select>
              <span class="form-explain">选择当前正在产生操作记录的有效工具会话。</span>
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
        </div>
        <div class="card-art-box" style="margin-left:24px; flex-shrink:0;">
          <img src="${escapeHtml(`${imageBasePath}/connection.png`)}" alt="" style="width:140px; height:115px; object-fit:contain;" />
        </div>
      </div>

      <div class="bind-preview-box">
        <strong>关联核对确认</strong>
        <p id="bind-preview-text">即将关联：工具会话 [sess-20261013-004] ➔ 第 2 步 ➔ 承担者 [后端开发 (dsh)]。关联操作将打上“手动关联”标识，不修改历史记录。</p>
      </div>

      <div class="form-actions">
        <button class="button primary" data-action="confirm-bind">确认关联</button>
        <span class="form-explain" style="margin-left:auto;">失效任职或失效来源不能新绑定；关联生效后不回写前序事件。</span>
      </div>
    </div>
  </section>`;
}
