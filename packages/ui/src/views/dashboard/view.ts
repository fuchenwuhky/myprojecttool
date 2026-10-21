/**
 * @file dashboard.ts
 * @description 工作台首页视图：以看板汇总关键状态，每块看板可跳转到对应页面并带上筛选上下文。
 */

/** 一块看板的数据与跳转目标。 */
export interface DashboardCard {
  /** 看板标题，用大白话。 */
  readonly title: string;
  /** 主数字或短结论。 */
  readonly value: string;
  /** 一句补充说明；为空时不显示。 */
  readonly hint: string;
  /** 点击后执行的动作名；为空表示不可跳转。 */
  readonly action: string;
  /** 数字语气：normal 普通、warn 需关注、ok 正常。 */
  readonly tone: "normal" | "warn" | "ok";
}

/** 工作台完整视图模型。 */
export interface DashboardViewModel {
  /** 项目名；未配置项目时为空字符串。 */
  readonly projectName: string;
  /** 周期名，例如“第一周期”。 */
  readonly cycleName: string;
  /** 服务状态文案。 */
  readonly serviceText: string;
  /** 顶部看板。 */
  readonly cards: readonly DashboardCard[];
  /** 最近记录摘要行。 */
  readonly recent: readonly {
    readonly id: string;
    readonly summary: string;
    readonly occurredText: string;
    readonly pending: boolean;
  }[];
}

/** 渲染一块看板卡片；可跳转时整块可点击。 */
function renderCard(card: DashboardCard): string {
  const toneClass = card.tone === "warn" ? "warn" : card.tone === "ok" ? "ok" : "";
  const clickable = card.action.length > 0;
  const action = clickable ? ` data-action="${card.action}" role="button" tabindex="0"` : "";
  const hint = card.hint.length > 0 ? `<p class="board-hint">${card.hint}</p>` : "";
  return `<div class="board-card ${toneClass}${clickable ? " clickable" : ""}"${action}>
    <span class="board-title">${card.title}</span>
    <strong class="board-value">${card.value}</strong>
    ${hint}
  </div>`;
}

/** 渲染最近记录行；无记录时给出空态文案。 */
function renderRecent(view: DashboardViewModel): string {
  if (view.recent.length === 0) {
    return `<p class="board-empty">还没有工作记录。工具产生操作后会自动出现在这里。</p>`;
  }
  const rows = view.recent.map(/** 生成一条最近记录行。 */ (item) => `<li>
    <span class="recent-summary">${item.summary}</span>
    <span class="recent-time">${item.occurredText}${item.pending ? " · 等你确认" : ""}</span>
  </li>`).join("");
  return `<ul class="recent-list">${rows}</ul>`;
}

/** 渲染工作台整页。 */
export function renderDashboardView(view: DashboardViewModel): string {
  const cards = view.cards.map(renderCard).join("");
  return `<section class="page dashboard">
    <header class="page-header">
      <div>
        <h2>工作台</h2>
        <p class="page-sub">${view.projectName || "还没有建立项目"} · ${view.cycleName}</p>
      </div>
      <button class="button subtle" data-action="refresh-data">刷新</button>
    </header>
    <div class="board-grid">${cards}</div>
    <div class="panel">
      <div class="panel-header">
        <h3>最近记录</h3>
        <button class="link-button" data-action="jump-records">查看全部 →</button>
      </div>
      ${renderRecent(view)}
    </div>
    <div class="panel">
      <div class="panel-header"><h3>快捷入口</h3></div>
      <div class="quick-grid">
        <button class="quick-item" data-action="jump-plan">工作计划</button>
        <button class="quick-item" data-action="jump-records-pending">待核对记录</button>
        <button class="quick-item" data-action="jump-setup">项目文件夹</button>
        <button class="quick-item" data-action="jump-roles">成员与分工</button>
        <button class="quick-item" data-action="jump-sources">工具关联</button>
        <button class="quick-item" data-action="jump-records-today">今天的活动</button>
      </div>
    </div>
    <p class="board-footnote">${view.serviceText}</p>
  </section>`;
}
