/**
 * C02/U1 方向比较看板数据与前两组比较视图（U1-04A 首页优先级、U1-04B/U1-05 文档预览编辑）渲染模块。
 * 遵循 GOV v1.7 §6 与 §8：所有样例均为显式标注的“设计示例”，无真实后端请求。
 */

/**
 * 构建 P02 首页优先级比较（U1-04A）的三个候选方向 HTML。
 * 输入：无；返回：包含 H-A（推荐）、H-B（沿用候选）、H-C（反例）的完整 HTML 字符串。
 */
function renderHomeCompareSection() {
  return `
    <div class="u1-section-header">
      <div>
        <h1>U1-04A · P02 工作台首页信息优先级与摘要跳转比较（3 方向）</h1>
        <p>遵循 REQ-039 / AC-075～076 与 UI CHK U1-02：首页按“待用户决定 → 受阻/识别缺口 → 阶段结果/同源完成度 → 角色泳道摘要”排序，仅汇总跳转，严禁复制审批/编辑/归属写表单。</p>
      </div>
      <span class="u1-verdict-badge u1-verdict-rec">推荐采用：方向 H-A（重要待办置顶 + 同源三态进度 + 零写表单）</span>
    </div>
    <div class="u1-compare-grid">
      ${renderHomeOptionA()}
      ${renderHomeOptionB()}
      ${renderHomeOptionC()}
    </div>
  `;
}

/**
 * 渲染首页方向 H-A（推荐方案：待用户与受阻置顶 + 施工/验收/同步三列同源 + 紧凑角色泳道跳转）。
 * 输入：无；返回：方向 H-A 的卡片 HTML 字符串。
 */
function renderHomeOptionA() {
  return `
    <article class="u1-option-card recommended" id="card-home-a">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 H-A：待办与缺口置顶 + 同源三态摘要</h2>
          <span class="u1-verdict-badge u1-verdict-rec">✓ 推荐方向</span>
        </div>
        <p class="u1-option-sub">第一屏直答“现在卡在哪、要我定什么、真实通过多少”，全部条目一键带参跳目标页处理。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block u1-block-priority">
          <div class="u1-block-head">
            <span>1. 待你决定 / 确认（最高优先 · 2 项）</span>
            <span class="u1-tense-pill u1-tense-now">▶ 需用户动作</span>
          </div>
          <div class="u1-list-row">
            <span><strong>[业务问题 Q-20261024-002]</strong> 后端 dsh 询问旧 <code>.c01/project.json</code> 别名迁移窗口</span>
            <a class="u1-jump-link" href="#question-compare">跳消息/问题页处理 →</a>
          </div>
          <div class="u1-list-row">
            <span><strong>[待核对归属 2 条]</strong> <code>C02-BE-R1-04</code> 跨块中文日志未匹配任职区间</span>
            <a class="u1-jump-link" href="#rules-matrix">跳 P08 待核对页签 →</a>
          </div>
        </div>
        <div class="u1-block u1-block-warn">
          <div class="u1-block-head">
            <span>2. 受阻 / 异常 / 来源识别缺口（2 项）</span>
            <span class="u1-tense-pill u1-tense-past">⚠ 异常披露</span>
          </div>
          <div class="u1-list-row">
            <span>Qoder 会话扫描：1 个半行偏移待下一轮接续（最后成功 12:35:00，周期 10m）</span>
            <a class="u1-jump-link" href="#rules-matrix">跳 P10 来源账本 →</a>
          </div>
          <div class="u1-list-row">
            <span>问答回传通路：<code>dsh</code> 自动回传未验证，当前启用<strong>人工承接</strong></span>
            <a class="u1-jump-link" href="#question-compare">查能力与人工回执 →</a>
          </div>
        </div>
        <div class="u1-block">
          <div class="u1-block-head">
            <span>3. 阶段结果与同源完成度（适用范围：RMP v0.1）</span>
            <span class="u1-tense-pill u1-tense-past">✓ 同源查询</span>
          </div>
          <div class="u1-list-row">
            <span><strong>独立验收通过（唯一完成率）：</strong><code>1 / 6 (16.7%)</code></span>
            <span>施工自报待验：<code>2 项</code>（不计入完成率）</span>
          </div>
          <div class="u1-list-row">
            <span>批准：计划已批(DEC-002) / 路线已批(DEC-003)</span>
            <span>同步：个人 GitHub 已同步 / 企业仓不适用</span>
          </div>
        </div>
        <div class="u1-block">
          <div class="u1-block-head">
            <span>4. 角色泳道当前焦点（点击卡片定位 P03 节点树）</span>
          </div>
          <div class="u1-list-row">
            <span><span class="u1-role-badge u1-role-plan">计划方</span> <span class="u1-tense-pill u1-tense-past">✓ R0/U1 交接已签发</span></span>
            <span><span class="u1-role-badge u1-role-be">后端 dsh</span> <span class="u1-tense-pill u1-tense-now">▶ R0 合同基座施工中</span></span>
            <span><span class="u1-role-badge u1-role-ui">前端 反重力</span> <span class="u1-tense-pill u1-tense-now">▶ U1 差异设计执行中</span></span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>取舍结论：</strong>满足 REQ-039“越重要的位置越靠上，点击跳转到对应页面处理，不在主页处理”；100%/150%/200% 下首屏无需滚过整张大图即可看见阻塞项。
      </div>
    </article>
  `;
}

/**
 * 渲染首页方向 H-B（沿用旧草案泳道置顶布局，作为可复用对照候选）。
 * 输入：无；返回：方向 H-B 的卡片 HTML 字符串。
 */
function renderHomeOptionB() {
  return `
    <article class="u1-option-card" id="card-home-b">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 H-B：沿用泳道大图置顶 + 底部三卡并列</h2>
          <span class="u1-verdict-badge u1-verdict-alt">○ 旧版候选复用</span>
        </div>
        <p class="u1-option-sub">保留 @e225baa / @f8d5629 顶部三泳道大图，待确认与异常放在屏幕下半区三列小卡。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block">
          <div class="u1-block-head">
            <span>1. 顶部全宽三角色泳道图（占首屏约 65% 高度）</span>
            <span class="u1-tense-pill u1-tense-past">过去 ✓ / 现在 ▶ / 未来 ○</span>
          </div>
          <div class="u1-list-row">
            <span><span class="u1-role-badge u1-role-plan">计划方</span> DEC-003 批准 → STA-001/002 签发</span>
            <a class="u1-jump-link" href="#home-compare">跳 P03 节点树 →</a>
          </div>
          <div class="u1-list-row">
            <span><span class="u1-role-badge u1-role-be">后端 dsh</span> R0 合同与安全基座 → R1～R5 待序</span>
            <a class="u1-jump-link" href="#home-compare">跳 P03 节点树 →</a>
          </div>
          <div class="u1-list-row">
            <span><span class="u1-role-badge u1-role-ui">前端 反重力</span> U1 复用与差异设计 → U2/U3 待序</span>
            <a class="u1-jump-link" href="#home-compare">跳 P03 节点树 →</a>
          </div>
        </div>
        <div class="u1-block">
          <div class="u1-block-head">
            <span>2. 底部三列并排小卡（当前节点摘要 / 等你确认 / 异常提醒）</span>
          </div>
          <div class="u1-list-row">
            <span>左卡：当前节点 <code>C02-UI-U1</code> 摘要</span>
            <span>中卡：等你确认（2 项）</span>
            <span>右卡：异常提醒（2 项）</span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>优点与代价：</strong>视觉延续性最强；但在 150%/200% 缩放或窄窗口下，顶部的泳道图会将“待用户决定的业务问题”和“识别缺口告警”挤到首屏之外，不符合本轮优先级要求。
      </div>
    </article>
  `;
}

/**
 * 渲染首页方向 H-C（内联审批/归属表单反例，用于明确红线边界）。
 * 输入：无；返回：方向 H-C 的卡片 HTML 字符串。
 */
function renderHomeOptionC() {
  return `
    <article class="u1-option-card" id="card-home-c">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 H-C：主页内联快速审批/归属/编辑表单</h2>
          <span class="u1-verdict-badge u1-verdict-reject">⚠ 不采用（违反边界）</span>
        </div>
        <p class="u1-option-sub">在首页卡片直接放“同意问题 / 确认归属 / 快速改计划”按钮与输入框。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block u1-block-danger">
          <div class="u1-block-head">
            <span>反例示意：首页内嵌写操作控件（禁止进入 U2 草案）</span>
            <span class="u1-verdict-badge u1-verdict-reject">违反 AC-076</span>
          </div>
          <div class="u1-list-row">
            <span>在首页直接放置 <code>[一键批准 Q-20261024-002]</code> <code>[直接改归属下拉框]</code></span>
          </div>
          <div class="u1-list-row">
            <span>问题 1：脱离目标页上下文（未看清对象版本、基线哈希、来源证据与影响范围即盲点确认）。</span>
          </div>
          <div class="u1-list-row">
            <span>问题 2：制造首页与目标页两套可写处理状态，违反 DEC-20261024-001“点击跳转到对应页面处理，不在主页处理”。</span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>明确排除理由：</strong>BRD v0.5 REQ-039 / AC-076 与 UI CHK U1-02 明令禁止在首页复制审批、编辑或归属写表单。
      </div>
    </article>
  `;
}

/**
 * 构建文档库检索与预览中编辑比较（U1-04B & U1-05）的三个候选方向 HTML。
 * 输入：无；返回：包含 E-A（推荐）、E-B（富文本备选）、E-C（裸 textarea 反例）的完整 HTML 字符串。
 */
function renderEditorCompareSection() {
  return `
    <div class="u1-section-header">
      <div>
        <h1>U1-04B &amp; U1-05 · 文档库检索与预览中编辑方案比较（3 方向）</h1>
        <p>对照 REQ-036 / AC-069～070 与 RES-20261024-001 §5：比较成熟 Markdown 源编辑+实时预览/工具栏 vs 富文本块编辑 vs 裸 textarea，验证许可、原文保真、中文 IME、基线冲突与未保存保护。</p>
      </div>
      <span class="u1-verdict-badge u1-verdict-rec">推荐采用：方向 E-A（成熟源编辑 + 实时预览/工具栏 · @uiw/react-md-editor MIT 规范）</span>
    </div>
    <div class="u1-compare-grid">
      ${renderEditorOptionA()}
      ${renderEditorOptionB()}
      ${renderEditorOptionC()}
    </div>
  `;
}

/**
 * 渲染文档编辑方向 E-A（推荐：成熟 Markdown 源编辑 + 实时预览/双栏 + 快捷工具栏 + 版本/冲突保护）。
 * 输入：无；返回：方向 E-A 的卡片 HTML 字符串。
 */
function renderEditorOptionA() {
  return `
    <article class="u1-option-card recommended" id="card-editor-a">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 E-A：Markdown 源编辑 + 实时预览/双栏 + 工具栏</h2>
          <span class="u1-verdict-badge u1-verdict-rec">✓ 推荐方向</span>
        </div>
        <p class="u1-option-sub">候选组件：<code>@uiw/react-md-editor@4.1.3</code>（MIT，固定 commit <code>35bd36df</code>），支持只读预览→源文/双栏编辑平滑切换。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block u1-block-priority">
          <div class="u1-block-head">
            <span>顶部锁定上下文栏（防止切项目串写）</span>
            <span class="u1-tense-pill u1-tense-now">▶ 编辑中 · 未保存修改</span>
          </div>
          <div class="u1-list-row">
            <span>路径：<code>docs/work-items/2026/C02/plan/PLN-20261024-001-C02-ALL-v0.1.md</code></span>
          </div>
          <div class="u1-list-row">
            <span>基线 SHA-256：<code>8d1054af…ef8bd</code> · 版本：<code>v0.1 (已获第一次批准)</code></span>
          </div>
          <div class="u1-list-row">
            <span><strong>批准版保护：</strong>原文件只读锁死，保存强制走 <code>intent: newDraft</code> 另存新草稿 <code>v0.2-draft.md</code></span>
          </div>
        </div>
        <div class="u1-block">
          <div class="u1-block-head">
            <span>工具栏：<code>[标题] [粗体] [表格] [代码块] [引用]</code> | 视图：<code>[仅预览] [● 源文+预览双栏] [仅源文]</code></span>
          </div>
          <div class="u1-editor-split">
            <div class="u1-mono-pane">14 | ## 1. 角色与信任边界
15 | 页面只能调用白名单业务操作；
16 | + 补充：通知与问答同核可信来源。</div>
            <div class="u1-preview-pane"><strong>1. 角色与信任边界</strong><br/>页面只能调用白名单业务操作；<br/><ins>补充：通知与问答同核可信来源。</ins></div>
          </div>
        </div>
        <div class="u1-block u1-block-warn">
          <div class="u1-block-head">
            <span>冲突与未保存保护（AC-069 / RMP §4.3）</span>
          </div>
          <div class="u1-list-row">
            <span>若磁盘基线已变（<code>CONFLICT_VERSION</code>）：顶部展开冲突提示条，<strong>100% 保留用户输入内容</strong>，提供“复制我的修改 / 另存新草稿 / 查看磁盘新版”</span>
          </div>
          <div class="u1-list-row">
            <span>若结果未知（<code>RESULT_UNKNOWN</code>）：禁用换号重写，仅提供“用原请求号回查状态”</span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>推荐理由：</strong>100% 保持 Markdown 原文字节与行号保真（不重排未改表格/注释），满足 GOV 文档哈希可复算要求；中文输入法组合不失焦；窄屏自动退化为“源文/预览单栏页签切换”。
      </div>
    </article>
  `;
}

/**
 * 渲染文档编辑方向 E-B（备选：所见即所得富文本编辑器 MDXEditor）。
 * 输入：无；返回：方向 E-B 的卡片 HTML 字符串。
 */
function renderEditorOptionB() {
  return `
    <article class="u1-option-card" id="card-editor-b">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 E-B：所见即所得富文本块编辑 (WYSIWYG)</h2>
          <span class="u1-verdict-badge u1-verdict-alt">○ 备选方案</span>
        </div>
        <p class="u1-option-sub">候选组件：<code>MDXEditor</code>（MIT，固定 commit <code>4d9499a8</code>，基于 Lexical + CodeMirror）。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block">
          <div class="u1-block-head">
            <span>单栏富文本画布（隐藏 Markdown 语法符号）</span>
          </div>
          <div class="u1-preview-pane">
            <strong>1. 角色与信任边界</strong><br/>
            直接在渲染后的段落与表格单元格内打字编辑，不显示 <code>##</code> 或 <code>|---|</code> 源码标记。
          </div>
        </div>
        <div class="u1-block u1-block-warn">
          <div class="u1-block-head">
            <span>工程与保真代价分析（RES-20261024-001 §5）</span>
          </div>
          <div class="u1-list-row">
            <span>1. <strong>原文保真风险：</strong>富文本将 Markdown 解析为 AST 再重新序列化导出，会自动规范化未编辑段落的表格列宽、空行、转义符与列表缩进，造成大面积无关 Git diff 与 SHA-256 变化。</span>
          </div>
          <div class="u1-list-row">
            <span>2. <strong>依赖体积与适配成本：</strong>引入 Lexical + CodeMirror 多套插件树，且根包标注 <code>0.0.0-development</code>，中文 IME 跨块组合输入与复杂 GFM 表格边缘情况较多。</span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>取舍结论：</strong>虽然对纯阅读型用户直观，但本项目核心文档（PLN/RMP/CHK/DEC）强依赖精确行号、原始字节 SHA-256 与最小 diff，故不作为默认首选，仅作视觉备选比较。
      </div>
    </article>
  `;
}

/**
 * 渲染文档编辑方向 E-C（基线反例：裸 textarea 弹窗拼接）。
 * 输入：无；返回：方向 E-C 的卡片 HTML 字符串。
 */
function renderEditorOptionC() {
  return `
    <article class="u1-option-card" id="card-editor-c">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 E-C：裸 &lt;textarea&gt; 模态弹窗拼接（现有实现）</h2>
          <span class="u1-verdict-badge u1-verdict-reject">⚠ 不作为确认体验</span>
        </div>
        <p class="u1-option-sub">对应 GAP-10 静态核查：<code>live-docs.js</code> 现有纯文本框弹窗。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block u1-block-danger">
          <div class="u1-block-head">
            <span>现有 GAP-10 缺陷清单（必须在 R2/U2 整改）</span>
            <span class="u1-verdict-badge u1-verdict-reject">禁止原样沿用</span>
          </div>
          <div class="u1-list-row">
            <span>1. 无分栏实时预览与结构化工具栏，2MiB 长文档或宽表格在裸 textarea 内极难定位。</span>
          </div>
          <div class="u1-list-row">
            <span>2. 保存时重取全局“当前项目”，若异步切换项目存在串写风险；未检查 <code>ok:false</code> 会误报“已保存”。</span>
          </div>
          <div class="u1-list-row">
            <span>3. 弹窗点击遮罩或切换页面直接销毁 DOM，无未保存修改拦截保护，用户输入易丢失。</span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>明确结论：</strong>按 UI CHK U1-05“不把 textarea 原样当确认”，本方案仅列作整改基线对照，不进入候选推荐。
      </div>
    </article>
  `;
}
