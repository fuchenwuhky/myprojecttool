/**
 * C02/U1 方向比较看板后两组视图（U1-04C 集中业务问答、U1-03/U1-06 状态词典与能力矩阵）及交互控制器。
 * 依赖 u1-compare-data.js 中的 renderHomeCompareSection 与 renderEditorCompareSection。
 */

/**
 * 构建消息中心与集中业务问答比较（U1-04C）的三个候选方向 HTML。
 * 输入：无；返回：包含 Q-A（推荐）、Q-B（聊天气泡流）、Q-C（独立模态弹窗）的完整 HTML 字符串。
 */
function renderQuestionCompareSection() {
  return `
    <div class="u1-section-header">
      <div>
        <h1>U1-04C · 消息提醒与面板集中业务问答比较（3 方向）</h1>
        <p>对照 REQ-038 / REQ-041（AC-073～074、AC-079～080）与 GOV v1.7 §14.2：各角色在监控面板集中提问、用户答复并绑定项目/节点/任职/对象版本/期限，严格区分“已送达 / 待答复 / 已回传(ACK) / 执行结果 / 人工承接”。</p>
      </div>
      <span class="u1-verdict-badge u1-verdict-rec">推荐采用：方向 Q-A（左队列 + 右结构化决策单与分段回传轨迹）</span>
    </div>
    <div class="u1-compare-grid">
      ${renderQuestionOptionA()}
      ${renderQuestionOptionB()}
      ${renderQuestionOptionC()}
    </div>
  `;
}

/**
 * 渲染集中问答方向 Q-A（推荐：左侧分类提醒与待答队列 + 右侧结构化业务决策单与分段回传状态轨）。
 * 输入：无；返回：方向 Q-A 的卡片 HTML 字符串。
 */
function renderQuestionOptionA() {
  return `
    <article class="u1-option-card recommended" id="card-question-a">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 Q-A：左提醒/问题队列 + 右结构化问答与回传状态单</h2>
          <span class="u1-verdict-badge u1-verdict-rec">✓ 推荐方向</span>
        </div>
        <p class="u1-option-sub">借鉴 OpenCode <code>form.ts</code>（MIT）单次结算语义 + OpenHands（MIT）来源状态分页，贴合 GOV §14.1 大白话四要素。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block u1-block-priority">
          <div class="u1-block-head">
            <span>问题单 <code>Q-20261024-002</code> · 发起：<span class="u1-role-badge u1-role-be">后端 dsh</span></span>
            <span class="u1-tense-pill u1-tense-now">▶ 待用户答复</span>
          </div>
          <div class="u1-list-row">
            <span><strong>绑定上下文：</strong>项目 <code>myprojecttool</code> · 节点 <code>C02-BE-R0-02</code> · 任职 <code>ASN-BE-20261024</code> · 对象版本 <code>specVersion:1→2</code></span>
          </div>
          <div class="u1-list-row">
            <span><strong>1. 是什么：</strong>发现隔离样本目录含旧 <code>project.json.id</code> 字段，是否允许在隔离库执行显式迁移预演？</span>
          </div>
          <div class="u1-list-row">
            <span><strong>2. 为什么你定 &amp; 3. 不决定的影响：</strong>涉及旧格式兼容边界；未决前仅阻塞 R0-06 迁移演练，R0-01～05 正常推进。</span>
          </div>
          <div class="u1-list-row">
            <span><strong>4. 建议：</strong>同意仅在隔离测试目录演练，禁止触碰真实运行库（有效期至 R0 结束）。</span>
          </div>
        </div>
        <div class="u1-block">
          <div class="u1-block-head">
            <span>用户结构化答复与有界例外（绑定对象版本与期限，防串用）</span>
          </div>
          <div class="u1-list-row">
            <span>决定选项：<code>[● 批准（仅限当前对象版本）] [○ 附条件批准（设期限/范围）] [○ 拒绝]</code></span>
          </div>
          <div class="u1-list-row">
            <span>答复正文（≤16KiB）：<code>同意在隔离测试目录演练 specVersion:2 迁移，不得改真实库。</code></span>
          </div>
        </div>
        <div class="u1-block u1-block-warn">
          <div class="u1-block-head">
            <span>分段回传与执行状态轨（绝不混为一个“已完成”）</span>
          </div>
          <div class="u1-list-row">
            <span><code>✓ 1.已请求</code> → <code>⚠ 2.通路未就绪(人工承接)</code> → <code>▶ 3.待答复</code> → <code>○ 4.已回传(ACK)</code> → <code>○ 5.执行声明(待复核)</code></span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>推荐理由：</strong>清晰呈现 GOV §14.1 四要素、对象版本锁、容量边界（问题≤8KiB/答复≤16KiB/全库1000待办）与六段式回传状态；未接通自动回传的工具直白显示“通路未就绪·人工承接”。
      </div>
    </article>
  `;
}

/**
 * 渲染集中问答方向 Q-B（候选：仿即时通讯聊天气泡流）。
 * 输入：无；返回：方向 Q-B 的卡片 HTML 字符串。
 */
function renderQuestionOptionB() {
  return `
    <article class="u1-option-card" id="card-question-b">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 Q-B：仿即时通讯自由聊天气泡流</h2>
          <span class="u1-verdict-badge u1-verdict-alt">○ 候选方案（不推荐）</span>
        </div>
        <p class="u1-option-sub">将所有角色的通知、提问与用户回复混排为上下滚动的对话气泡窗口。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block">
          <div class="u1-block-head">
            <span>自由对话流示意</span>
          </div>
          <div class="u1-list-row">
            <span><strong>[dsh 12:30]：</strong>发现旧 id 字段，能迁移吗？</span>
          </div>
          <div class="u1-list-row">
            <span><strong>[系统通知 12:31]：</strong>C02-UI-U1 已提交待验收。</span>
          </div>
          <div class="u1-list-row">
            <span><strong>[用户输入框]：</strong>像普通聊天框一样发一段自由文本……</span>
          </div>
        </div>
        <div class="u1-block u1-block-warn">
          <div class="u1-block-head">
            <span>核心缺陷分析（对照 GOV §14.2 / AC-079～080）</span>
          </div>
          <div class="u1-list-row">
            <span>1. 自由聊天气泡极易让用户误以为“发消息=实时控制原厂工具自动执行”，掩盖了“通路未就绪需人工承接”或“ACK≠已执行”的边界。</span>
          </div>
          <div class="u1-list-row">
            <span>2. 缺乏显式的 <code>questionId</code>、对象版本锁、有效期限与撤回按钮，多个问题穿插时易发生“旧答复串到新任务/新任职”。</span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>取舍结论：</strong>本项目定位是“严谨的受控业务问答与审批留痕”，不是再造一个聊天软件；气泡流不利于版本防串用与独立审计，故不采用。
      </div>
    </article>
  `;
}

/**
 * 渲染集中问答方向 Q-C（候选：全局阻断式弹窗逐条确认）。
 * 输入：无；返回：方向 Q-C 的卡片 HTML 字符串。
 */
function renderQuestionOptionC() {
  return `
    <article class="u1-option-card" id="card-question-c">
      <div class="u1-option-head">
        <div class="u1-option-title-row">
          <h2 class="u1-option-title">方向 Q-C：全局模态弹窗逐条拦截确认</h2>
          <span class="u1-verdict-badge u1-verdict-alt">○ 候选方案（不推荐）</span>
        </div>
        <p class="u1-option-sub">每当后台收到新业务问题或阶段提醒时，直接在当前页面弹出模态框要求立即处理。</p>
      </div>
      <div class="u1-wireframe-box">
        <div class="u1-block u1-block-warn">
          <div class="u1-block-head">
            <span>交互干扰与可追溯性问题（对照 GOV §6.7 / §6.8）</span>
          </div>
          <div class="u1-list-row">
            <span>1. 违反 GOV §6.7“新记录到来时避免无理由跳转、抢焦点或推走阅读位置”：用户正在编辑文档或核对原始记录时被弹窗打断。</span>
          </div>
          <div class="u1-list-row">
            <span>2. 违反 GOV §14.2“无答复仅阻塞相关动作及其依赖，无关的已授权工作可以继续”：模态弹窗制造全局阻塞假象。</span>
          </div>
          <div class="u1-list-row">
            <span>3. 关闭弹窗后缺乏统一的历史分页检索、过期/撤回状态对照与回执审计列表。</span>
          </div>
        </div>
      </div>
      <div class="u1-tradeoff-foot">
        <strong>取舍结论：</strong>后台发现事件应通过顶部/侧栏非抢焦未读角标 + 系统托盘温和提醒呈现，点击后再进入统一消息与问答页（方向 Q-A）从容处理。
      </div>
    </article>
  `;
}

/**
 * 构建 U1-03 统一状态词典与 U1-06 逐工具能力矩阵展示视图 HTML。
 * 输入：无；返回：状态词典表与逐工具能力矩阵表的完整 HTML 字符串。
 */
function renderRulesAndMatrixSection() {
  return `
    <div class="u1-section-header">
      <div>
        <h1>U1-03 &amp; U1-06 · 统一状态词典、双通道视觉规则与逐工具能力矩阵</h1>
        <p>严格区分施工/验收/同步、开工/交付/观察/核对、消息/答复/回传/执行；缺证标“未知”，未验证自动通路标“等待验证（人工承接）”，C03 原厂调用明确标“下一阶段”。</p>
      </div>
      <span class="u1-verdict-badge u1-verdict-rec">全页同源 · 零第二套完成率</span>
    </div>
    ${renderStateDictionaryTable()}
    ${renderToolCapabilityMatrixTable()}
  `;
}

/**
 * 渲染 U1-03 多维状态词典与明暗+形状双通道视觉对照表。
 * 输入：无；返回：状态词典 HTML 表格字符串。
 */
function renderStateDictionaryTable() {
  return `
    <div class="u1-table-wrap" id="u1-state-dict-table">
      <table class="u1-matrix-table">
        <thead>
          <tr>
            <th>状态维度</th>
            <th>允许的标准状态词（大白话）</th>
            <th>双通道视觉表现（明暗 + 形状/文字）</th>
            <th>唯一事实依据与禁止混淆红线</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>1. 施工维度</strong><br/>(Execution)</td>
            <td><code>未开始</code> · <code>执行中</code> · <code>受阻</code> · <code>提交待验收(施工自报)</code></td>
            <td><span class="u1-tense-pill u1-tense-now">▶ 执行中</span> <span class="u1-tense-pill u1-tense-past">○ 提交待验收(自报)</span></td>
            <td>依据开工上报与交付自报；<strong>施工自报完成绝不等于正式完成，不增加最终完成率分子</strong>。</td>
          </tr>
          <tr>
            <td><strong>2. 独立验收维度</strong><br/>(Acceptance)</td>
            <td><code>未提交</code> · <code>提交待验收</code> · <code>验收未通过/待返工</code> · <code>独立验收通过</code> · <code>未验</code></td>
            <td><span class="u1-tense-pill u1-tense-past">✓ 独立验收通过</span> <span class="u1-verdict-badge u1-verdict-reject">⚠ 验收未通过/待返工</span></td>
            <td>唯一计入完成率（<code>独立验收通过阶段数 / 适用范围总阶段数</code>）；无验收数据显<code>未验</code>，不造 0%/100%。</td>
          </tr>
          <tr>
            <td><strong>3. 两次批准与视觉确认</strong><br/>(Approvals)</td>
            <td><code>计划待批/已获第一次批准</code> · <code>路线待批/已获第二次批准(已准开工)</code> · <code>视觉待确认/已确认(固定版本)</code></td>
            <td><span class="u1-tense-pill u1-tense-past">✓ 第一次批准(DEC-002)</span> <span class="u1-tense-pill u1-tense-past">✓ 第二次批准(DEC-003)</span></td>
            <td>两次批准分列绑定原始字节 SHA-256；计划/路线批准不代替具体页面用户视觉确认。</td>
          </tr>
          <tr>
            <td><strong>4. 同步与集成维度</strong><br/>(Sync &amp; Merge)</td>
            <td><code>本地未提交</code> · <code>本地已提交(待同步)</code> · <code>个人GitHub已同步</code> · <code>企业仓:不适用</code> · <code>待集成/已集成</code></td>
            <td><span class="u1-tense-pill u1-tense-past">✓ 个人GitHub已同步</span> <span class="u1-tense-pill u1-tense-future">○ 企业仓:未启用(不适用)</span></td>
            <td>凭 <code>git ls-remote</code> 实测远端 SHA 核对；企业仓留空记“不适用”，不算同步失败。</td>
          </tr>
          <tr>
            <td><strong>5. 开工/交付/观察/核对</strong><br/>(Identity &amp; Sign)</td>
            <td><code>开工已登记</code> · <code>交付已签名</code> · <code>采集已观察</code> · <code>核对:匹配</code> · <code>核对:待核对(模型未知)</code> · <code>核对:冲突</code></td>
            <td><span class="u1-role-badge u1-role-ui">前端 反重力</span> <span class="u1-sample-tag">⚠ 模型待核对 / 未知</span></td>
            <td>四类记录分开查询；产物 SHA-256 仅证明文件完整性，<strong>绝不显示为“作者身份已认证”或“验收已通过”</strong>。</td>
          </tr>
          <tr>
            <td><strong>6. 消息与业务问答</strong><br/>(Notify &amp; Q&amp;A)</td>
            <td><code>已请求</code> · <code>通路未就绪(人工承接)</code> · <code>已送达</code> · <code>待答复</code> · <code>已答复</code> · <code>已撤回/已过期</code> · <code>已回传(ACK)</code> · <code>执行中/结果已声明/失败/结果未知</code></td>
            <td><span class="u1-tense-pill u1-tense-now">▶ 待答复</span> <span class="u1-sample-tag">⚠ 通路未就绪·人工承接</span> <span class="u1-tense-pill u1-tense-past">✓ 已回传(ACK≠已执行)</span></td>
            <td>平台 <code>displayed</code> 回执≠用户已读；<code>ACK</code> 仅证明收到决定≠动作已执行；<code>结果未知</code>只准原号回查。</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

/**
 * 渲染 U1-06 逐工具能力矩阵（监控 / 问答 / 控制）与 UI 诚实呈现规范表。
 * 输入：无；返回：逐工具能力矩阵 HTML 表格字符串。
 */
function renderToolCapabilityMatrixTable() {
  return `
    <div class="u1-table-wrap" id="u1-tool-matrix-table">
      <table class="u1-matrix-table">
        <thead>
          <tr>
            <th>工具与固定版本/来源</th>
            <th>监控采集能力 (R1)</th>
            <th>集中业务问答与回传能力 (R4)</th>
            <th>原厂调起与控制能力 (C03 后置)</th>
            <th>UI 界面诚实展示要求</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>dsh</strong><br/>本机插件 <code>0.2.7</code> + HTTP 接收端 / JSONL</td>
            <td><code>已支持(受限白名单)</code><br/>需在 R1 补全部会话遍历、半行/跨块与 5 分钟外持久恢复</td>
            <td><code>提问入库支持 / 自动回传待验证</code><br/>无已验证原厂回传接口前显<strong>“通路未就绪 · 人工承接”</strong></td>
            <td><code>下一阶段 (C03) / 当前未支持</code><br/>不提供启停宿主或任意命令按钮</td>
            <td>展示最后成功时间、发现周期(3s/10m)与 8 类账本计数；健康文件存在不标“实时在线”。</td>
          </tr>
          <tr>
            <td><strong>Qoder Desktop</strong><br/>本机日志扫描适配器</td>
            <td><code>只读日志扫描支持(待补完整账本)</code><br/>默认每 10 分钟轮询，跨块中文/缺序号在 R1 整改</td>
            <td><code>通路未就绪 · 人工承接</code><br/>通过面板登记问题与决定，由人工/计划方文档交接留痕</td>
            <td><code>下一阶段 (C03) / 当前未支持</code></td>
            <td>明确标注“轮询周期 10 分钟（非实时推送）”，问答区固定显示人工承接回执表单。</td>
          </tr>
          <tr>
            <td><strong>Codex</strong><br/>本机会话 JSONL 扫描</td>
            <td><code>只读日志扫描支持(待补完整账本)</code><br/>需在 R1 验证多会话与项目归属守卫</td>
            <td><code>通路未就绪 · 人工承接</code></td>
            <td><code>下一阶段 (C03) / 当前未支持</code></td>
            <td>未知归属一律进“待核对”，不按最近时间自动塞入当前项目。</td>
          </tr>
          <tr>
            <td><strong>反重力 (Google Antigravity)</strong><br/>本机会话记录 / 交接模式</td>
            <td><code>只读扫描适配整改中 (GAP-02/03)</code><br/>需统一 JSON/JSONL 发现与正文最小化守卫，不读未授权原文</td>
            <td><code>通路未就绪 · 人工承接</code><br/>当前通过 STA/COD/EVD 与会话交接核对</td>
            <td><code>下一阶段 (C03) / 当前未支持</code></td>
            <td>模型标识按可核来源显示，缺独立证据时显示<code>会话元数据声明 / 待核对</code>，不沿用历史型号。</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
}

/**
 * 根据指定的 tabId 切换当前显示的比较视图并同步按钮激活态与 URL Hash。
 * 输入：tabId (string，取值为 home-compare / editor-compare / question-compare / rules-matrix)。
 * 返回：无；副作用：更新 #u1-view-mount 的 innerHTML 与导航按钮样式。
 */
function activateTab(tabId) {
  const mount = document.getElementById('u1-view-mount');
  if (!mount) return;
  const builders = {
    'home-compare': renderHomeCompareSection,
    'editor-compare': renderEditorCompareSection,
    'question-compare': renderQuestionCompareSection,
    'rules-matrix': renderRulesAndMatrixSection
  };
  const targetTab = builders[tabId] ? tabId : 'home-compare';
  mount.innerHTML = builders[targetTab]();
  const buttons = document.querySelectorAll('.u1-tab-btn');
  for (const btn of buttons) {
    const isCurrent = btn.getAttribute('data-tab') === targetTab;
    btn.classList.toggle('active', isCurrent);
    btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
  }
}

/**
 * 解析当前 window.location.hash 并激活对应的 U1 比较视图，同时绑定点击与 hashchange 事件。
 * 输入：无；返回：无。
 */
function initU1CompareApp() {
  const applyHash = () => {
    const raw = (window.location.hash || '#home-compare').replace(/^#/, '');
    activateTab(raw);
  };
  const buttons = document.querySelectorAll('.u1-tab-btn');
  for (const btn of buttons) {
    btn.addEventListener('click', () => {
      const tab = btn.getAttribute('data-tab') || 'home-compare';
      window.location.hash = tab;
      activateTab(tab);
    });
  }
  window.addEventListener('hashchange', applyHash);
  applyHash();
}

document.addEventListener('DOMContentLoaded', initU1CompareApp);
