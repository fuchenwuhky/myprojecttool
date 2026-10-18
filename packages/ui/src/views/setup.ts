/**
 * @file setup.ts
 * @description 3. 项目文件夹视图渲染器：单层分组表单、目录授权与仓库登记（支持 A 风格专用贴图）。
 */
import type { ProjectViewModel } from '../types/models.ts';
import { escapeHtml } from '../components/common.ts';
import { renderNotice } from '../components/notice.ts';

export interface SetupViewOptions {
  readonly project: ProjectViewModel;
  readonly noticeType?: 'unconfigured' | 'conflict' | 'saving' | 'permission_denied' | null;
  readonly imageBasePath?: string;
}

/**
 * 构造“项目文件夹”页面顶部异常提示 HTML。
 * @param noticeType 提示类型
 * @returns 提示组件 HTML 字符串
 */
function buildSetupNotice(noticeType?: SetupViewOptions['noticeType']): string {
  if (noticeType === 'unconfigured') {
    return renderNotice({
      type: 'warning',
      title: '项目尚未设置',
      description: '请先选择允许查看的本地项目文件夹，保存后即可开始记录。'
    });
  }
  if (noticeType === 'conflict') {
    return renderNotice({
      type: 'danger',
      title: '内容已被更新 (409)',
      description: '其他成员已提交了新版本（版本 4），您的修改已被保护未覆盖服务端。请比对差异后重试。'
    });
  }
  if (noticeType === 'saving') {
    return renderNotice({
      type: 'warning',
      title: '正在确认保存结果',
      description: '已向本地数据库发出写入请求，正在查询保存状态，请勿重复操作。'
    });
  }
  if (noticeType === 'permission_denied') {
    return renderNotice({
      type: 'danger',
      title: '目录访问受限',
      description: '无法访问所选文件夹（越界或权限不足），仅允许授权指定目录，请重新选择。'
    });
  }
  return '';
}

/**
 * 构造“项目文件夹”主要表单主体 HTML。
 * @param project 项目视图模型
 * @param artHtml 专用贴图 HTML
 * @returns 表单卡片 HTML 字符串
 */
function buildSetupForm(project: ProjectViewModel, artHtml: string): string {
  return `<div class="form-card">
      <div style="display:flex; justify-content:space-between; align-items:flex-start;">
        <div style="flex:1;">
          <div class="form-section-title">项目基本信息</div>
          <div class="form-grid">
            <div class="form-group">
              <label for="proj-id">项目代号</label>
              <input type="text" id="proj-id" value="${escapeHtml(project.id)}" readonly>
              <span class="form-explain">系统分配的唯一标识，保持稳定不变。</span>
            </div>
            <div class="form-group">
              <label for="proj-name">项目名称</label>
              <input type="text" id="proj-name" value="${escapeHtml(project.name)}">
              <span class="form-explain">在工作台中显示的项目直观名称。</span>
            </div>
          </div>
        </div>
        ${artHtml}
      </div>

      <div class="form-section-title">允许查看的文件夹</div>
      <div class="form-group">
        <label for="proj-dir">本地文件夹路径</label>
        <div class="path-picker-box">
          <input type="text" id="proj-dir" value="${escapeHtml(project.localPath)}">
          <button class="button outline" data-action="pick-dir">选择文件夹</button>
        </div>
        <span class="form-explain">通过系统窗口授权；取消选择保持现有设置不变。仅读取本机指定目录，不具备网络或越界访问能力。</span>
      </div>

      <div class="form-section-title" style="margin-top: 24px;">代码仓库登记</div>
      <div class="form-grid">
        <div class="form-group">
          <label for="proj-remote">个人备份仓库</label>
          <input type="text" id="proj-remote" value="${escapeHtml(project.remoteBackup)}">
          <div style="margin-top:6px;">
            <span class="tag-badge success">已登记</span>
            <span class="form-explain" style="display:inline;">登记不等于已自动同步；同步需主动验证提交。</span>
          </div>
        </div>
        <div class="form-group">
          <label for="proj-internal">内部企业仓库</label>
          <input type="text" id="proj-internal" value="${escapeHtml(project.remoteInternal)}" readonly>
          <div style="margin-top:6px;">
            <span class="tag-badge">未启用</span>
            <span class="form-explain" style="display:inline;">本项目为个人开源项目，企业仓库未启用属于合法状态。</span>
          </div>
        </div>
      </div>

      <div class="form-actions">
        <button class="button primary" data-action="save-setup">保存设置</button>
        <button class="button outline" data-action="cancel-setup">取消修改</button>
        <span class="form-explain" style="margin-left:auto;">当前设置版本：<strong>${project.revision}</strong></span>
      </div>
    </div>`;
}

/**
 * 渲染“项目文件夹”完整页面 HTML。
 * @param options 项目设置选项与异常提示状态
 * @returns 完整页面 HTML 字符串
 */
export function renderSetupView(options: SetupViewOptions): string {
  const { project, noticeType, imageBasePath = 'assets/images' } = options;
  const noticeHtml = buildSetupNotice(noticeType);
  const imageName = noticeType === 'unconfigured' ? 'setup.png' : 'project.png';
  const artHtml = `<div class="card-art-box" style="margin-left:24px; flex-shrink:0;">
    <img src="${escapeHtml(`${imageBasePath}/${imageName}`)}" alt="" style="width:140px; height:115px; object-fit:contain;" />
  </div>`;

  return `<section id="setup-page" aria-labelledby="setup-heading">
    <div class="page-heading">
      <h1 id="setup-heading">项目文件夹</h1>
    </div>

    ${noticeHtml}
    ${buildSetupForm(project, artHtml)}
  </section>`;
}
