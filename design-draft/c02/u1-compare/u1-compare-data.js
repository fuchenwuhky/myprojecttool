/**
 * C02/U1 原页面局部改稿数据与文档编辑（P05/文档库）、集中业务问答视图渲染模块。
 * 100% 沿用已确认 C02 原页面组件类（.plans-layout、.plans-sidebar、.plans-reader-pane、.data-table 等），
 * 仅在原页面局部区域呈现 U1 必要改动，并保持与 DES-20261024-001、COD-20261024-001、RMP-20261024-001 完全一致。
 */

  /** 集中业务问答八段式回传与执行状态轨迹（严格对应 DES-20261024-001 §3.1 D6 与 RMP §4.3） */
  const QUESTION_TRAJECTORY_STATES = [
    { id: 1, name: '已请求', code: 'question.create', desc: '授权角色发起结构化问题单 Q-20261024-002（绑定项目/节点/任职/对象版本，单包 ≤64KiB，问题 ≤8KiB）。' },
    { id: 2, name: '待转交/人工承接', code: '通路未就绪·人工承接', desc: 'dsh/Qoder/Codex/反重力自动回传未验证前，界面诚实标“⚠ 通路未就绪 · 人工承接”，绝不伪装已自动控制原厂。' },
    { id: 3, name: '已送达', code: 'notifications.receipt', desc: '后台增量生成提醒并送达消息中心；区分平台 displayed 回执与用户实际已读状态。' },
    { id: 4, name: '待答复', code: 'question.read', desc: '展示 GOV §14.1 大白话四要素（是什么、为什么你定、不决定的影响、建议方案）；无答复仅阻塞相关动作。' },
    { id: 5, name: '已答复(含范围/期限)', code: 'question.answer', desc: '用户提交决定（答复 ≤16KiB），绑定当前对象版本与有界流程例外期限；版本变更或撤回(question.revoke)后自动失效。' },
    { id: 6, name: '已回传(待ACK)', code: 'question.receive', desc: '向原发起任职回传用户决定（或登记人工转交回执）；未获确认前保留待办队列（串行回传、退避 2～30s）。' },
    { id: 7, name: '对方已收到(ACK)', code: 'question.ack', desc: '施工角色任职确认收到决定回执（receiptId）；明确标注“ACK 仅代表收到，不等于外部已执行完成”。' },
    { id: 8, name: '执行结果已声明', code: 'question.result', desc: '施工方提交执行结果声明与依据引用（≤8KiB）；明确标注“来源执行声明不等于计划方独立验收通过”。' }
  ];

  /** 文档编辑三方向对比矩阵（对应 DES-20261024-001 §5.1 与 UI CHK U1-05） */
  const EDITOR_COMPARE_ROWS = [
    ['开源组件与固定版本', '@uiw/react-md-editor v4.1.3 (commit 35bd36df)', 'MDXEditor (commit 4d9499a8, Lexical+CM)', '原生 <textarea> 弹窗拼接 (现有 live-docs.js)'],
    ['开源许可证与费用', 'MIT 许可 · 新增费用 0 元', 'MIT 许可 · 新增费用 0 元', '内置 DOM · 0 元'],
    ['原文保真与 SHA-256', '★ 100% 字节/行号保真，不改动未编辑表格与缩进', 'AST 重序列化易重写表格空格与列表符号，引发全文件 diff', '虽不改语法，但无行号与双栏对照，长文档易改坏表格'],
    ['文档读写容量上限', '严格遵循 RMP §6：文本读写 ≤ 2MiB（图片预览 ≤ 20MiB）', '大文档 AST 解析开销较高（上限同样受 2MiB 约束）', '无大文件分块保护（GAP-10 缺陷）'],
    ['原页面局部融合方式', '在原 P05 右侧阅读器 (.plans-reader-pane) 内切换只读/源文+实时预览双栏', '在右侧阅读器内替换为单栏富文本画布（隐藏 Markdown 符号）', '点击弹出简陋模态框，脱离原页面阅读器排版'],
    ['中文输入法 (IME)', 'compositionstart～end 期间不销毁编辑区 DOM，拼音/五笔稳定不失焦', '富文本跨块组合输入在复杂表格边界偶发跳动', '基础输入可用，但无实时渲染对照'],
    ['安全净化边界', '预览层禁止 <script>/<iframe>/on*/危险协议，外链默认不自动请求', '需在导入/导出双端配置白名单插件', '现有实现直接拼接 innerHTML，净化边界未获证明'],
    ['已批准文档保护', '强制锁死覆盖(update)，仅允许 docs.save(intent: "newDraft") 另存新草稿', '同左（由业务层强制约束）', '现有实现未区分批准版与草稿'],
    ['冲突与结果未知保护', 'CONFLICT_VERSION 100% 保留用户输入；RESULT_UNKNOWN 仅允许原号回查', '同左（由业务层强制约束）', '现有实现未检查 ok:false 且切项目会串写']
  ];

  /**
   * HTML 转义辅助函数，防止特殊字符破坏属性或文本节点。
   * @param {string} raw 待转义字符串
   * @returns {string} 安全 HTML 字符串
   */
  function escapeHtml(raw) {
    return String(raw == null ? '' : raw)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * 根据交互按钮类型生成演练模态框 HTML（批准版另存新稿 / 版本冲突保留输入 / 结果未知原号回查）。
   * @param {string} modalType 演练弹窗类型标识
   * @returns {string} 模态框内部 HTML
   */
  function renderSimModalContent(modalType) {
    if (modalType === 'new-draft') {
      return `
        <div class="u1-modal-card" id="u1-sim-modal-content">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <strong style="font-size:15px;">新建未批准草案确认（已批准文档防覆盖保护 · AC-069）</strong>
            <span class="badge badge-status-present">intent: newDraft</span>
          </div>
          <p style="font-size:13px;color:var(--text-body);">当前文档 <code>PLN-20261024-001-C02-ALL-v0.1.md</code> 状态为 <strong>已获第一次批准（DEC-20261024-002）</strong>，原始字节快照（13,304 字节，SHA-256 <code>8d1054af…ef8bd</code>）只读锁定，严禁直接覆盖（<code>intent: update</code> 已禁用）。</p>
          <p style="font-size:12px;color:var(--text-muted);margin-top:8px;">调用签名：<code>docs.save({ projectId: "proj-alpha", path: ".../PLN-20261024-001-C02-ALL-v0.1.md", baseSha256: "8d1054af...", intent: "newDraft", newPath: ".../PLN-20261024-001-C02-ALL-v0.2-draft.md" })</code>（文本读写上限 <code>2MiB</code>）。新草稿不自动继承旧批准状态。</p>
          <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn-primary" data-close-modal="1">确认另存为新草稿 (v0.2-draft.md)</button>
          </div>
        </div>`;
    }
    if (modalType === 'conflict-version') {
      return `
        <div class="u1-modal-card" id="u1-sim-modal-content">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <strong style="font-size:15px;color:var(--status-pending);">⚠ 基线版本冲突（CONFLICT_VERSION · 绝不清空用户输入）</strong>
            <span class="badge badge-status-error">ok: false</span>
          </div>
          <p style="font-size:13px;">服务端核对发现磁盘当前文件 SHA-256（<code>91a4c02e…</code>）与进入编辑时锁定的 <code>baseSha256</code>（<code>8d1054af…</code>）不一致，已拒绝覆盖磁盘。</p>
          <p style="font-size:12px;color:var(--text-muted);margin-top:8px;"><strong>用户输入保护：</strong>编辑器内您已编写的 38 行修改内容已 <strong>100% 保留在本地缓冲区，绝不清空用户输入</strong>。您可选择：① 另存为新草稿文件；② 一键复制我的全部修改；③ 查看磁盘最新版本对照。</p>
          <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;">
            <button type="button" class="btn-primary" data-close-modal="1">保留我的输入并另存新草稿</button>
          </div>
        </div>`;
    }
    return `
      <div class="u1-modal-card" id="u1-sim-modal-content">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <strong style="font-size:15px;color:var(--status-pending);">⚠ 操作结果未知（RESULT_UNKNOWN · 严禁换号重复提交）</strong>
          <span class="badge badge-status-present">仅准原号回查</span>
        </div>
        <p style="font-size:13px;">保存请求 <code>req-20261024-u1-009</code> 响应超时或连接中断，当前无法确认磁盘替换与 SQLite 事务是否已完成。</p>
        <p style="font-size:12px;color:var(--text-muted);margin-top:8px;">按 <code>RMP-20261024-001 §4.1 &amp; §5</code>：<code>RESULT_UNKNOWN</code> 绝不显示为“已保存”，亦不清空编辑器草稿；已锁定换新请求号重写按钮，仅允许调用 <code>operation.getResult({ requestId: "req-20261024-u1-009" })</code> 回查持久结果。</p>
        <div style="margin-top:14px;display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn-primary" data-close-modal="1">用原 requestId 回查状态 (operation.getResult)</button>
        </div>
      </div>`;
  }

  /**
   * 渲染原 P05 右侧阅读器内的文档预览/编辑主区域（按当前选中的局部方向 E-A / E-B / E-C 切换）。
   * @param {string} dir 当前选中的文档编辑局部方向（'E-A' | 'E-B' | 'E-C'）
   * @returns {string} 阅读器内部局部改稿 HTML
   */
  function renderEditorInPageBody(dir) {
    if (dir === 'E-B') {
      return `
        <div class="u1-approved-guard-banner">
          <span><strong>○ 当前展示备选方向 E-B（MDXEditor 富文本块编辑，MIT）：</strong>隐藏 Markdown 语法符号直接打字；但 AST 重序列化易改写未编辑表格空格与缩进，产生大面积无关 diff。</span>
        </div>
        <div class="u1-preview-pane" style="border:1px solid var(--border-light);border-radius:6px;">
          <h3 style="font-size:15px;margin-bottom:6px;">1. 角色与信任边界（富文本 WYSIWYG 画布示意）</h3>
          <p>页面只能调用白名单业务操作；不在渲染层拼路径或把未验证内容塞进 <code>innerHTML</code>。</p>
        </div>`;
    }
    if (dir === 'E-C') {
      return `
        <div class="u1-approved-guard-banner" style="background:var(--status-error-bg);border-color:var(--status-error-border);color:var(--status-error);">
          <span><strong>⚠ 当前展示反例方向 E-C（现有 live-docs.js 裸 &lt;textarea&gt; 弹窗，已排除）：</strong>无双栏实时预览、无行号工具栏、切项目易串写且未按 UI CHK U1-05 要求升级，严禁原样作为确认体验。</span>
        </div>`;
    }
    return `
      <div class="u1-editor-context-bar">
        <div class="u1-editor-context-row">
          <span><strong>锁定编辑上下文（防切项目串写）：</strong><code>projectId=proj-alpha</code> · 路径 <code>docs/work-items/2026/C02/plan/PLN-20261024-001-C02-ALL-v0.1.md</code></span>
          <span class="badge badge-status-present">▶ 编辑中 · 未保存修改 (dirty=true)</span>
        </div>
        <div class="u1-editor-context-row" style="color:var(--text-muted);">
          <span>基线 SHA-256：<code>8d1054af6fe1da2ec5e02eb28db9cdd1fbe6ab88da2be9918744005d332ef8bd</code> · 修订 <code>revision: 3</code></span>
          <span>RMP §6 文本读写上限：<code>2MiB</code>（当前 <code>13,304 B</code>） · 预览 HTML 净化：已启用</span>
        </div>
      </div>
      <div class="u1-approved-guard-banner">
        <span><strong>⚠ 已批准基线防覆盖保护（AC-069）：</strong>本文档已获第一次批准（<code>DEC-20261024-002</code>），直接覆盖（<code>intent: update</code>）已锁死禁用；保存强制走 <code>docs.save(intent: "newDraft")</code> 另存为 <code>PLN-20261024-001-C02-ALL-v0.2-draft.md</code>。</span>
        <div style="display:inline-flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn-primary" id="btn-sim-new-draft" data-sim-modal="new-draft">另存为新草稿 (newDraft)</button>
          <button type="button" class="btn-secondary" id="btn-sim-conflict" data-sim-modal="conflict-version">演练冲突 (CONFLICT_VERSION)</button>
          <button type="button" class="btn-secondary" id="btn-sim-unknown" data-sim-modal="result-unknown">演练结果未知 (RESULT_UNKNOWN)</button>
        </div>
      </div>
      <div class="u1-editor-toolbar">
        <span><strong>组件规范：</strong><code>@uiw/react-md-editor@4.1.3</code>（MIT） · 工具栏：<code>[标题] [粗体] [GFM表格] [代码块] [引用] [行号]</code></span>
        <span>视图切换：<code>[仅只读预览]</code> <code>[● 源文 + 实时预览双栏]</code> <code>[仅 Markdown 源文]</code></span>
      </div>
      <div class="u1-editor-split">
        <div class="u1-mono-pane">14 | ## 1. 角色与信任边界
15 | 页面只能调用白名单业务操作（RMP §4.3）；
16 | 文档文本读写上限 2MiB，图片预览上限 20MiB；
17 | + 新增草稿说明：通知与集中业务问答同核可信来源。</div>
        <div class="u1-preview-pane markdown-rendered-view">
          <h3 style="font-size:15px;font-weight:600;margin-bottom:6px;">1. 角色与信任边界</h3>
          <p style="font-size:13px;">页面只能调用白名单业务操作（RMP §4.3）；文档文本读写上限 <code>2MiB</code>，图片预览上限 <code>20MiB</code>；</p>
          <p style="font-size:13px;background:#FFF8EB;padding:4px 8px;border-left:3px solid #8C570D;margin-top:6px;"><strong>+ 新增草稿说明：</strong>通知与集中业务问答同核可信来源。</p>
        </div>
      </div>`;
  }

  /**
   * 渲染 U1-05 三种文档预览/编辑方案对比表与底部 A/B/C 摘要卡。
   * @returns {string} 对比表与三方向卡片 HTML
   */
  function renderEditorCompareFooter() {
    let rowsHtml = '';
    for (const r of EDITOR_COMPARE_ROWS) {
      rowsHtml += `
      <tr>
        <td><strong>${escapeHtml(r[0])}</strong></td>
        <td>${escapeHtml(r[1])}</td>
        <td>${escapeHtml(r[2])}</td>
        <td>${escapeHtml(r[3])}</td>
      </tr>`;
    }
    return `
      <div class="u1-compare-strip-section">
        <div class="block-title" style="font-size:15px;"><span>本页局部改稿三方向对照与组件选型表（U1-04B &amp; U1-05）</span><span class="secondary-text">沿用原 P05 左右分栏框架，不改整页风格</span></div>
        <div class="u1-compare-grid">
          <article class="u1-option-card recommended" id="card-editor-a">
            <div class="u1-option-title-row"><span>★ 方向 E-A（推荐）：源编辑 + 实时预览双栏</span><span class="badge badge-status-present">推荐</span></div>
            <p>采用 <code>@uiw/react-md-editor@4.1.3</code>（MIT），在原 <code>.plans-reader-pane</code> 内平滑切换预览与双栏编辑，100% 保持原文字节与 SHA-256 保真，支持 <code>2MiB</code> 文本读写上限。</p>
          </article>
          <article class="u1-option-card" id="card-editor-b">
            <div class="u1-option-title-row"><span>○ 方向 E-B（备选）：MDXEditor 富文本块编辑</span><span class="badge badge-status-past">备选</span></div>
            <p>采用 <code>MDXEditor</code>（MIT），隐藏 Markdown 标记符号；但 AST 重新序列化会改写未编辑表格空格与列表缩进，引发无关 diff。</p>
          </article>
          <article class="u1-option-card" id="card-editor-c">
            <div class="u1-option-title-row"><span>⚠ 方向 E-C（排除）：裸 &lt;textarea&gt; 模态框拼接</span><span class="badge badge-status-error">排除</span></div>
            <p>现有 <code>live-docs.js</code>（GAP-10）无双栏实时预览、切项目有串写隐患且未检查 <code>ok:false</code>，按 UI CHK U1-05 明确排除。</p>
          </article>
        </div>
        <table class="data-table" id="u1-editor-comparison-table" style="margin-top:12px;">
          <thead><tr><th style="width:150px;">比较维度</th><th>方向 E-A（★ 推荐：@uiw/react-md-editor MIT）</th><th>方向 E-B（○ 备选：MDXEditor MIT）</th><th>方向 E-C（⚠ 排除：裸 textarea 弹窗）</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>`;
  }

  /**
 * 渲染原 P05 左侧文档与计划列表侧边栏。
 * @returns {string} 侧边栏 HTML
 */
function renderEditorSidebar() {
  return `<div class="plans-sidebar">
    <div style="font-weight:600;font-size:13px;color:var(--text-main);margin-bottom:6px;">项目文档与计划列表 (4 / 游标分页 limit=50)</div>
    <div class="plan-list-item selected">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">PLN-20261024-001</span>
        <span class="badge badge-status-past">✓ 已获第一次批准</span>
      </div>
      <div style="font-weight:600;font-size:13px;margin-top:4px;">C02 总体与跨端核心整改计划</div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">v0.1 · 13,304 B · 批准只准另存 newDraft</div>
    </div>
    <div class="plan-list-item">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">RMP-20261024-001</span>
        <span class="badge badge-status-past">✓ 已获第二次批准</span>
      </div>
      <div style="font-weight:600;font-size:13px;margin-top:4px;">C02 核心整改施工路线</div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">v0.1 · 30,307 B · 批准快照只读保护</div>
    </div>
    <div class="plan-list-item">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">DES-20261024-001</span>
        <span class="badge badge-status-present">▶ 草稿可编辑</span>
      </div>
      <div style="font-weight:600;font-size:13px;margin-top:4px;">C02 前端 U1 复用与差异设计方案</div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">v0.1 · 草稿允许 intent: update</div>
    </div>
    <div class="plan-list-item">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">.c01/project.json</span>
        <span class="badge badge-status-future">○ 结构化只读</span>
      </div>
      <div style="font-weight:600;font-size:13px;margin-top:4px;">项目交换规范文件 (specVersion: 2)</div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">仅由结构化接口维护，禁手工编辑</div>
    </div>
  </div>`;
}

/**
 * 渲染原 P05 工作计划书 / 文档库预览中编辑页面（沿用原 .plans-layout 左列表 + 右阅读器结构）。
 * @param {Object} state 全局视图状态
 * @returns {string} 完整 P05 局部改稿视图 HTML
 */
function renderEditorCompareView(state) {
  const dir = state.editorDir || 'E-A';
  return `
    <div class="u1-local-switch-bar">
      <div class="u1-local-switch-title">
        <span>原页面位置：P05 工作计划书 / 文档库（预览中编辑局部改稿 · U1-04B &amp; U1-05）</span>
        <span class="u1-local-switch-note">沿用已认可左列表 <code>.plans-sidebar</code> + 右阅读器 <code>.plans-reader-pane</code>，仅在右栏阅读器内局部升级编辑能力</span>
      </div>
      <div class="u1-local-switch-group">
        <button type="button" class="u1-dir-btn ${dir === 'E-A' ? 'active' : ''}" data-dir-group="editorDir" data-dir-val="E-A">★ 方向 E-A（推荐：源编辑+实时双栏）</button>
        <button type="button" class="u1-dir-btn ${dir === 'E-B' ? 'active' : ''}" data-dir-group="editorDir" data-dir-val="E-B">○ 方向 E-B（备选：富文本 WYSIWYG）</button>
        <button type="button" class="u1-dir-btn ${dir === 'E-C' ? 'active' : ''}" data-dir-group="editorDir" data-dir-val="E-C">⚠ 方向 E-C（反例：裸 textarea）</button>
      </div>
    </div>
    <div class="plans-layout">
      ${renderEditorSidebar()}
      <div class="plans-reader-pane">
          <div style="border-bottom:1px solid var(--border-light);padding-bottom:12px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
            <div>
              <span class="badge badge-role-planner">PLN-20261024-001-C02-ALL</span>
              <h1 style="font-size:18px;font-weight:600;color:var(--text-main);margin-top:6px;">C02 总体与跨端核心整改计划（原阅读器内局部编辑改稿）</h1>
              <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">制定人：计划方 Qoder · 状态：✓ 已获第一次批准 (DEC-20261024-002) · 接口：<code>docs.read / docs.save / docs.restore</code></div>
            </div>
            <span class="badge badge-status-past">未保存离开拦截保护已启用</span>
          </div>
          ${renderEditorInPageBody(dir)}
          ${renderEditorCompareFooter()}
        </div>
      </div>`;
  }

  /**
   * 渲染集中业务问答八段式回传与执行状态交互条（对应 DES-20261024-001 §3.1 D6 与 §6）。
   * @param {number} activeStateId 当前选中的状态序号 (1..8)
   * @returns {string} 八段状态条 HTML
   */
  function renderQuestionTrajectoryDemo(activeStateId) {
    let activeObj = QUESTION_TRAJECTORY_STATES[5];
    for (const s of QUESTION_TRAJECTORY_STATES) {
      if (s.id === activeStateId) { activeObj = s; break; }
    }
    let chipsHtml = '';
    for (const s of QUESTION_TRAJECTORY_STATES) {
      chipsHtml += `
      <button type="button" class="u1-state-chip ${s.id === activeObj.id ? 'active' : ''}" data-q-state="${s.id}">
        ${s.id}. ${escapeHtml(s.name)}
      </button>`;
    }
    return `
      <div class="u1-answer-box" style="background:var(--bg-card-subtle);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong>八段式回传与执行状态轨（点击任一阶段核验状态分离规则 · 严禁混为一个“已完成”）</strong>
          <span class="badge badge-status-pending">⚠ dsh/Qoder/Codex/反重力 自动回传未验证：通路未就绪 · 人工承接</span>
        </div>
        <div class="u1-trajectory-strip" id="u1-question-trajectory-strip">${chipsHtml}</div>
        <div id="u1-question-state-detail" style="font-size:12px;color:var(--text-main);padding-top:4px;">
          <strong>当前状态 #${activeObj.id}：${escapeHtml(activeObj.name)}（<code>${escapeHtml(activeObj.code)}</code>）</strong> — ${escapeHtml(activeObj.desc)}
        </div>
      </div>`;
  }

  /**
   * 渲染消息提醒与集中业务问答页面（100% 沿用原页面 .plans-layout 左列表 + 右详情结构，对应 DES §6 Q-A/Q-B/Q-C）。
   * @param {Object} state 全局视图状态
   * @returns {string} 消息与集中业务问答视图 HTML
   */
/**
 * 渲染集中业务问答左侧提醒与问题分类队列侧边栏。
 * @returns {string} 侧边栏 HTML
 */
function renderQuestionSidebar() {
  return `<div class="plans-sidebar">
    <div style="font-weight:600;font-size:13px;color:var(--text-main);margin-bottom:6px;">提醒与业务问题分类队列 (全库待办上限 1000)</div>
    <div class="plan-list-item selected">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">Q-20261024-002</span>
        <span class="badge badge-status-present">▶ 待我答复</span>
      </div>
      <div style="font-weight:600;font-size:13px;margin-top:4px;">旧 .c01/project.json 别名迁移预演询问</div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">发起：后端 dsh · 节点 C02-BE-R0-02</div>
    </div>
    <div class="plan-list-item">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">NTF-20261024-018</span>
        <span class="badge badge-status-pending">● 未读提醒</span>
      </div>
      <div style="font-weight:600;font-size:13px;margin-top:4px;">前端 C02-UI-U1 已提交待独立复核</div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">平台 displayed≠用户已读 · 点击跳对应项目</div>
    </div>
    <div class="plan-list-item">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-family:var(--font-mono);font-size:11px;color:var(--text-muted);">EXC-20261024-001</span>
        <span class="badge badge-status-past">✓ 有界流程例外</span>
      </div>
      <div style="font-weight:600;font-size:13px;margin-top:4px;">临时只读核对窗口授权（到期自动恢复原边界）</div>
      <div style="font-size:11px;color:var(--text-muted);margin-top:4px;">绑定对象版本 · 支持随时撤回 (question.revoke)</div>
    </div>
  </div>`;
}

/**
 * 渲染消息提醒与集中业务问答页面（100% 沿用原页面 .plans-layout 左列表 + 右详情结构，对应 DES §6 Q-A/Q-B/Q-C）。
 * @param {Object} state 全局视图状态
 * @returns {string} 消息与集中业务问答视图 HTML
 */
function renderQuestionCompareView(state) {
    const activeStateId = state.activeQuestionState || 6;
    return `
      <div class="u1-local-switch-bar">
        <div class="u1-local-switch-title">
          <span>原页面风格延续：消息提醒与集中业务问答（沿用 P05 左列表 <code>.plans-sidebar</code> + 右详情 <code>.plans-reader-pane</code> · U1-04C）</span>
          <span class="u1-local-switch-note">推荐方向 Q-A：左提醒/问题分类队列 + 右结构化业务决策单与分段回传轨（与 DES-20261024-001 第 211 行完全一致）</span>
        </div>
      </div>
      <div class="plans-layout">
        ${renderQuestionSidebar()}
        <div class="plans-reader-pane">
          <div style="border-bottom:1px solid var(--border-light);padding-bottom:10px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;">
            <div>
              <span class="badge badge-role-backend">发起角色：后端施工 · dsh (ASN-BE-20261024)</span>
              <h1 style="font-size:18px;font-weight:600;color:var(--text-main);margin-top:6px;">业务问题单 Q-20261024-002：隔离样本目录含旧 project.json.id 是否允许预演显式迁移？</h1>
              <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">绑定上下文：项目 <code>myprojecttool</code> · 节点 <code>C02-BE-R0-02</code> · 对象版本 <code>specVersion:1→2 (rev:4)</code> · 容量限制：问题≤8KiB / 影响与建议≤4KiB / 答复≤16KiB / 单包≤64KiB</div>
            </div>
            <span class="badge badge-status-present">▶ 4. 待用户答复</span>
          </div>
          <div class="u1-q-elements-grid">
            <div class="u1-q-element-box"><strong>1. 是什么（问题事实 ≤8KiB）</strong>隔离样本目录检测到旧版 <code>.c01/project.json</code> 使用 <code>id</code> 字段而非 <code>projectId</code>，需确认是否在 R0 隔离库执行 <code>specVersion: 2</code> 显式迁移预演。</div>
            <div class="u1-q-element-box"><strong>2. 为什么必须你定</strong>涉及旧项目格式兼容与迁移边界；按 <code>RMP §4.2 &amp; §5</code> 未经确认不得静默改写旧格式文件。</div>
            <div class="u1-q-element-box"><strong>3. 不决定的影响（≤4KiB）</strong>仅阻塞 <code>R0-03</code> 旧格式迁移演练子项；<code>R0-01/R0-02</code> 合同与权限分离可继续推进，不製造全局停工。</div>
            <div class="u1-q-element-box"><strong>4. 建议方案（≤4KiB）</strong>建议选择“附条件批准”：仅准在隔离测试目录备份后演练 <code>specVersion: 2</code> 迁移，严禁触碰真实运行目录（有效期至 R0 收口）。</div>
          </div>
          <div class="u1-answer-box">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
              <strong>用户结构化答复与有界流程例外（接口：<code>question.answer</code> / <code>question.revoke</code> · 答复上限 ≤16KiB）</strong>
              <span class="secondary-text">绑定对象版本 <code>rev:4</code>（版本变化后旧答复自动失效，防串用）</span>
            </div>
            <div style="font-size:12.5px;margin-bottom:6px;">决定选项：<code>[● 附条件批准（限定隔离目录与 R0 期限）]</code> &nbsp; <code>[○ 批准]</code> &nbsp; <code>[○ 拒绝]</code></div>
            <div style="padding:8px 10px;background:var(--bg-card-subtle);border:1px solid var(--border-light);border-radius:4px;font-size:12px;">同意仅在隔离测试目录备份原件并校验 SHA-256 后演练 <code>specVersion: 2</code> 迁移；真实环境迁移窗口另行申请。</div>
          </div>
          ${renderQuestionTrajectoryDemo(activeStateId)}
          <div class="u1-compare-strip-section">
            <div class="block-title" style="font-size:15px;"><span>本页集中业务问答三方向对照（U1-04C · 与 DES-20261024-001 §6 完全一致）</span></div>
            <div class="u1-compare-grid">
              <article class="u1-option-card recommended" id="card-question-a">
                <div class="u1-option-title-row"><span>★ 方向 Q-A（推荐）：左提醒/问题分类队列 + 右结构化业务决策单与分段回传轨</span><span class="badge badge-status-present">推荐</span></div>
                <p>沿用原页面左右分栏，强制绑定 <code>questionId</code>/项目/节点/任职/对象版本，呈现大白话四要素與八段式回传轨迹，未验证通路直白标“通路未就绪·人工承接”。</p>
              </article>
              <article class="u1-option-card" id="card-question-b">
                <div class="u1-option-title-row"><span>○ 方向 Q-B（不推荐）：仿即时通讯自由聊天气泡流</span><span class="badge badge-status-past">不推荐</span></div>
                <p>将通知与提问混排成自由对话气泡，极易误导用户以为“发消息=已实时控制原厂工具执行”，且缺乏版本锁易发生旧答复串用。</p>
              </article>
              <article class="u1-option-card" id="card-question-c">
                <div class="u1-option-title-row"><span>○ 方向 Q-C（不推荐）：全局阻断式模态弹窗逐条拦截</span><span class="badge badge-status-error">不推荐</span></div>
                <p>后台新消息直接弹窗打断当前文档编辑或记录核对，违反 <code>GOV §6.7</code>（不抢焦点）与 <code>§14.2</code>（仅阻塞相关依赖动作）。</p>
              </article>
            </div>
          </div>
        </div>
      </div>`;
  }

window.U1CompareData = {
  QUESTION_TRAJECTORY_STATES,
  escapeHtml,
  renderSimModalContent,
  renderEditorCompareView,
  renderQuestionCompareView
};
