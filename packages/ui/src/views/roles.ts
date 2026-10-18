/**
 * @file roles.ts
 * @description 4. 成员与分工视图渲染器：四列精密对称栅格卡片与分工详情（支持 A 风格专用贴图）。
 */
import type { RoleViewModel } from '../types/models.ts';
import { escapeHtml, renderBadge, renderFacts } from '../components/common.ts';
import { renderIcon } from '../components/icons.ts';

/**
 * 渲染单个分工角色卡片 HTML。
 * @param role 角色模型
 * @param isSelected 是否为当前选中的查看卡片
 * @returns 角色卡片 HTML 字符串
 */
function renderRoleCard(role: RoleViewModel, isSelected: boolean): string {
  const selectedCls = isSelected ? 'selected' : '';
  const statusType = role.status === '启用中' ? 'success' : (role.status === '待开工' ? 'warning' : 'neutral');
  const toggleLabel = role.status === '已停用' ? '启用' : '停用';

  return `<div class="role-card ${selectedCls}" data-role="${escapeHtml(role.id)}">
    <div class="role-info">
      <div class="role-name-row">
        <strong>${escapeHtml(role.name)}</strong>
        <span class="role-id">${escapeHtml(role.id)}</span>
      </div>
      <div class="role-duty">${escapeHtml(role.duty)}</div>
    </div>
    <div class="role-status-cell">
      ${renderBadge(role.status, statusType)}
    </div>
    <div class="role-assignee-box">
      <span>当前承担：<strong>${escapeHtml(role.assignee)}</strong></span>
      <span>工作目录：<code>${escapeHtml(role.workspace)}</code></span>
    </div>
    <div class="role-actions">
      <button class="button outline" data-action="edit-role" data-id="${escapeHtml(role.id)}">
        ${renderIcon('edit')}更名
      </button>
      <button class="button subtle" data-action="toggle-role" data-id="${escapeHtml(role.id)}">
        ${toggleLabel}
      </button>
      <button class="button primary" data-action="assign-role" data-id="${escapeHtml(role.id)}">
        调整安排
      </button>
    </div>
  </div>`;
}

/**
 * 渲染“成员与分工”完整页面 HTML。
 * @param roles 角色列表
 * @param selectedRoleId 当前选中的角色 ID
 * @param imageBasePath 静态素材路径
 * @returns 完整页面 HTML 字符串
 */
export function renderRolesView(
  roles: ReadonlyArray<RoleViewModel>,
  selectedRoleId?: string | null,
  imageBasePath: string = 'assets/images'
): string {
  let current: RoleViewModel | undefined;
  for (const r of roles) {
    if (r.id === selectedRoleId) {
      current = r;
      break;
    }
  }
  if (!current) current = roles[0];

  let cardsHtml = '';
  for (const r of roles) {
    cardsHtml += renderRoleCard(r, r.id === current?.id);
  }

  const factsHtml = current ? renderFacts([
    ['职责范围', current.duty],
    ['承担主体', current.assignee],
    ['工作目录', current.workspace],
    ['有效范围', current.scope],
    ['历史说明', current.history]
  ]) : '';

  return `<section id="roles-page" aria-labelledby="roles-heading">
    <div class="page-heading">
      <h1 id="roles-heading">成员与分工</h1>
    </div>

    <div class="role-list" id="role-list">${cardsHtml}</div>

    ${current ? `
    <div class="form-card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div style="flex:1;">
          <div class="form-section-title">选定分工详情 · ${escapeHtml(current.name)} (${escapeHtml(current.id)})</div>
          <dl class="facts">${factsHtml}</dl>
        </div>
        <div class="card-art-box" style="margin-left:24px; flex-shrink:0;">
          <img src="${escapeHtml(`${imageBasePath}/roles.png`)}" alt="" style="width:140px; height:115px; object-fit:contain;" />
        </div>
      </div>
    </div>` : ''}
  </section>`;
}
