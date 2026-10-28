/**
 * 真实浏览器里的写入、刷新、离线与权限拒绝流程：每一步都点页面上的真实入口，
 * 写入结果按服务读回内容核对，不把界面提示当成写入成功。
 */

import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { evaluate, waitFor } from "./cdp.mjs";

/** 档案馆页面入口；列表与编辑按钮都从真实导航进入后再取。 */
async function openPlans(cdp) {
  await evaluate(cdp, "document.querySelector('.nav-item[data-page=\"plans\"]').click()");
  await waitFor(cdp, "document.querySelectorAll('.plan-list-item').length > 0", 30_000);
}

/** 选中列表第一条文档并等编辑按钮可用；返回按钮上的真实文档路径与模式。 */
async function selectFirstPlan(cdp) {
  await evaluate(cdp, "document.querySelector('.plan-list-item').click()");
  await waitFor(cdp, "(() => { const b = document.getElementById('btn-plan-edit'); return !!b && !b.disabled; })()",
    30_000);
  return evaluate(cdp, `(() => { const b = document.getElementById('btn-plan-edit');
    return { planId: b.dataset.planId, mode: b.dataset.planMode, label: b.textContent.trim() }; })()`);
}

/** 读取一份文档并压成可核对事实；正文只留在页面内，不整段搬出来。 */
export function readDocExpr(path, marker) {
  return `window.myprojecttool.readDoc({ projectId: AppState.currentProjectId, path: ${JSON.stringify(path)} })
    .then((result) => result.ok
      ? { ok: true, bytes: result.data.bytes, sha256: result.data.sha256, status: result.data.status,
        revision: result.data.revision, hasMarker: (result.data.content || '').includes(${JSON.stringify(marker)}),
        head: (result.data.content || '').slice(0, 120) }
      : { ok: false, error: result.error, message: result.message })`;
}

/** 在排版编辑区末尾追加一段带标记的正文；返回追加后的文字长度。 */
async function appendParagraph(cdp, text) {
  return evaluate(cdp, `(() => { const editor = document.getElementById('plan-wysiwyg-editor');
    editor.insertAdjacentHTML('beforeend', '<p>${text}</p>');
    return editor.innerText.length; })()`);
}

/** 点「保存并退出」并等结果：弹窗关闭算完成，冲突条出现算被拒，其余按超时。 */
async function saveAndSettle(cdp, timeoutMs = 30_000) {
  const started = Date.now();
  await evaluate(cdp, "document.getElementById('btn-plan-save-exit').click()");
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await evaluate(cdp, `(() => { const modal = document.getElementById('plan-editor-modal');
      const banner = document.getElementById('plan-editor-error-banner');
      if (!modal) return { state: 'closed' };
      if (banner && !banner.hidden) return { state: 'rejected',
        text: (document.getElementById('plan-editor-error-text')?.textContent || '').trim() };
      return { state: 'pending' }; })()`);
    if (state.state !== "pending") return { ...state, ms: Date.now() - started };
    await new Promise(/** 等一次再查。 */ (settle) => setTimeout(settle, 100));
  }
  return { state: "timeout", ms: Date.now() - started };
}

/** 列出项目里的文档备份文件；只读目录名与大小，用来核对保存时确实留了备份。 */
export function listBackups(projectRoot) {
  const dir = join(projectRoot, ".c02", "file-backup");
  try {
    return readdirSync(dir).map(/** 取文件名与字节数。 */ (name) => ({ name,
      bytes: statSync(join(dir, name)).size }));
  } catch (error) {
    return { error: String(error.code || error) };
  }
}

/** 保存并读回：改排版正文、点保存、按服务读回同一份文件。 */
export async function planEditFlow(cdp, ctx) {
  await openPlans(cdp);
  const target = await selectFirstPlan(cdp);
  await evaluate(cdp, "document.getElementById('btn-plan-edit').click()");
  await waitFor(cdp, "!!document.getElementById('plan-wysiwyg-editor')", 30_000);
  await ctx.shot("11-plan-editor-open");
  const before = await evaluate(cdp, readDocExpr(target.planId, ctx.marker));
  const typedLength = await appendParagraph(cdp, ctx.marker);
  const saved = await saveAndSettle(cdp);
  await ctx.shot("12-plan-save-attempt");
  const after = await evaluate(cdp, readDocExpr(target.planId, ctx.marker));
  return { target, before, typedLength, saved, after, backups: listBackups(ctx.projectRoot) };
}

/** 冲突：把页面上的基线哈希改掉再保存，等服务的拒绝原因显示在弹窗里。 */
export async function planConflictFlow(cdp, ctx) {
  await openPlans(cdp);
  const target = await selectFirstPlan(cdp);
  await evaluate(cdp, "document.getElementById('btn-plan-edit').click()");
  await waitFor(cdp, "!!document.getElementById('plan-wysiwyg-editor')", 30_000);
  const before = await evaluate(cdp, readDocExpr(target.planId, ctx.markerConflict));
  await evaluate(cdp, `(() => { const plan = getProject().plans.find(
      function (item) { return item.id === ${JSON.stringify(target.planId)}; });
    plan.docSha256 = '0000000000000000000000000000000000000000000000000000000000000000';
    return plan.docSha256; })()`);
  await appendParagraph(cdp, ctx.markerConflict);
  const saved = await saveAndSettle(cdp);
  await ctx.shot("13-plan-conflict-attempt");
  await evaluate(cdp, "document.getElementById('btn-plan-cancel-exit').click()");
  await waitFor(cdp, "!document.getElementById('plan-editor-modal')", 15_000);
  const after = await evaluate(cdp, readDocExpr(target.planId, ctx.markerConflict));
  return { target, before, saved, after };
}

/** 另存新草稿：走同一编辑弹窗的 newDraft 分支，写入新路径后读回并核对列表条数。 */
export async function planDraftFlow(cdp, ctx) {
  await openPlans(cdp);
  const target = await selectFirstPlan(cdp);
  const draftPath = `docs/collaboration/GOV-0009-联调另存.md`;
  const countBefore = await evaluate(cdp, "document.querySelectorAll('.plan-list-item').length");
  await evaluate(cdp, `openPlanEditorModal(${JSON.stringify(target.planId)}, 'newDraft')`);
  await waitFor(cdp, "!!document.getElementById('plan-draft-path-input')", 30_000);
  await evaluate(cdp, `(() => { const input = document.getElementById('plan-draft-path-input');
    input.value = ${JSON.stringify(draftPath)}; input.dispatchEvent(new Event('input', { bubbles: true }));
    return input.value; })()`);
  await appendParagraph(cdp, ctx.markerDraft);
  const readDraft = await evaluate(cdp, readDocExpr(draftPath, ctx.markerDraft));
  await ctx.shot("14-plan-draft-editor");
  const saved = await saveAndSettle(cdp);
  const after = await evaluate(cdp, readDocExpr(draftPath, ctx.markerDraft));
  const countAfter = await evaluate(cdp, "document.querySelectorAll('.plan-list-item').length");
  return { target, draftPath, readDraftBeforeSave: readDraft, saved, after, countBefore, countAfter };
}

/** 取消：改正文后点「不保存退出」，确认弹窗关闭且磁盘内容没变。 */
export async function planCancelFlow(cdp, ctx) {
  await openPlans(cdp);
  const target = await selectFirstPlan(cdp);
  await evaluate(cdp, "document.getElementById('btn-plan-edit').click()");
  await waitFor(cdp, "!!document.getElementById('plan-wysiwyg-editor')", 30_000);
  const before = await evaluate(cdp, readDocExpr(target.planId, ctx.markerCancel));
  await appendParagraph(cdp, ctx.markerCancel);
  await evaluate(cdp, "document.getElementById('btn-plan-cancel-exit').click()");
  await waitFor(cdp, "!document.getElementById('plan-editor-modal')", 15_000);
  const after = await evaluate(cdp, readDocExpr(target.planId, ctx.markerCancel));
  return { target, before, after };
}

/**
 * 保存对照：页面保存被拒后，用同一桥接补上服务要求的修订号再保存一次。
 * 只用于定位「页面少传修订号」这一条，不改页面代码；成功即证明服务写路径本身可用。
 */
export async function planSaveProbeFlow(cdp, ctx) {
  await openPlans(cdp);
  const target = await selectFirstPlan(cdp);
  const backupsBefore = listBackups(ctx.projectRoot);
  const before = await evaluate(cdp, `window.myprojecttool.readDoc({ projectId: AppState.currentProjectId,
      path: ${JSON.stringify(target.planId)} })
    .then((result) => result.ok
      ? { ok: true, sha256: result.data.sha256, revision: result.data.revision, content: result.data.content }
      : { ok: false, error: result.error })`);
  const next = `${before.content || ""}\n\n${ctx.markerProbe}\n`;
  const saved = await evaluate(cdp, `window.myprojecttool.saveDoc({ projectId: AppState.currentProjectId,
      path: ${JSON.stringify(target.planId)}, content: ${JSON.stringify(next)}, intent: 'update', newPath: null,
      baseSha256: ${JSON.stringify(before.sha256)} }, ${before.revision})
    .then((result) => result.ok
      ? { ok: true, revision: result.data.revision, bytes: result.data.bytes, sha256: result.data.sha256,
        previousSha256: result.data.previousSha256, backupRef: result.data.backupRef, versionId: result.data.versionId }
      : { ok: false, error: result.error, message: result.message })`);
  const after = await evaluate(cdp, readDocExpr(target.planId, ctx.markerProbe));
  const conflict = await evaluate(cdp, `window.myprojecttool.saveDoc({ projectId: AppState.currentProjectId,
      path: ${JSON.stringify(target.planId)}, content: ${JSON.stringify(next)}, intent: 'update', newPath: null,
      baseSha256: ${JSON.stringify("0".repeat(64))} }, ${saved.ok === true ? saved.revision : 0})
    .then((result) => result.ok ? { ok: true } : { ok: false, error: result.error, message: result.message })`);
  const restoreBridge = await evaluate(cdp, "typeof window.myprojecttool.restoreDoc");
  const restore = await evaluate(cdp, `(() => { const fn = window.myprojecttool.restoreDoc;
    if (typeof fn !== 'function') return { exposed: false };
    return fn({ projectId: AppState.currentProjectId, path: ${JSON.stringify(target.planId)},
      baseSha256: ${JSON.stringify(after.sha256 || "")}, backupRef: ${JSON.stringify(saved.backupRef || "")} })
      .then((result) => ({ exposed: true, ok: result.ok === true, error: result.error || null })); })()`);
  return { target, before: { ok: before.ok, sha256: before.sha256, revision: before.revision },
    saved, after, conflict, restoreBridge, restore,
    backupsBefore, backupsAfter: listBackups(ctx.projectRoot) };
}

/** 刷新恢复：整页重载后重新进入档案馆，读回刚才真正保存成功的那份文档。 */
export async function refreshRecoveryFlow(cdp, ctx, url) {
  const started = Date.now();
  await cdp.send("Page.reload", { ignoreCache: true });
  await waitFor(cdp, "document.readyState === 'complete' && document.querySelectorAll('.project-select-card').length >= 2",
    60_000);
  const bootMs = Date.now() - started;
  await evaluate(cdp, "document.querySelectorAll('.project-select-card')[0].click()");
  await waitFor(cdp, "AppState.currentPage === 'workbench' && LiveRows.rowOf(AppState.currentProjectId)?.slicesLoaded === true",
    90_000);
  const workbenchMs = Date.now() - started;
  await openPlans(cdp);
  const doc = await evaluate(cdp, readDocExpr(ctx.recoveredPath, ctx.recoveredMarker));
  return { url, path: ctx.recoveredPath, bootMs, workbenchMs, doc };
}

/** 权限拒绝：经同一桥接写一个不在允许目录里的文件，核对服务给出的拒绝编号。 */
export async function permissionFlow(cdp) {
  const attempt = await evaluate(cdp, `window.myprojecttool.saveDoc({ projectId: AppState.currentProjectId,
      path: 'package.json', content: '# 联调越界尝试', intent: 'update', newPath: null, baseSha256: null })
    .then((result) => ({ ok: result.ok, error: result.error, message: result.message }))`);
  const traversal = await evaluate(cdp, `window.myprojecttool.readDoc({ projectId: AppState.currentProjectId,
      path: '../../package.json' })
    .then((result) => ({ ok: result.ok, error: result.error, message: result.message }))`);
  const scopeRead = await evaluate(cdp, `window.myprojecttool.readDoc({ projectId: AppState.currentProjectId,
      path: '.git/config' })
    .then((result) => ({ ok: result.ok, error: result.error, message: result.message }))`);
  const scopeWrite = await evaluate(cdp, `window.myprojecttool.saveDoc({ projectId: AppState.currentProjectId,
      path: '.c02/denied.md', content: '# 联调越界尝试', intent: 'update', newPath: null,
      baseSha256: '${"0".repeat(64)}' }, 0)
    .then((result) => ({ ok: result.ok, error: result.error, message: result.message }))`);
  return { attempt, traversal, scopeRead, scopeWrite };
}

/** 读当前页两张卡片：名称、目录、卡片自带的目标编号与是否为当前项目。 */
function cardFactsExpr() {
  return `(() => { const list = [...document.querySelectorAll('.project-select-card')].map(
      function (card) { const onclick = card.getAttribute('onclick') || '';
        const match = onclick.match(/'([0-9a-f-]{36})'/);
        return { name: (card.querySelector('.project-card-title')?.textContent || '').trim(),
          path: (card.querySelector('.project-card-path')?.textContent || '').trim(),
          target: match ? match[1] : null, current: card.classList.contains('active-project') }; });
    return { currentId: AppState.currentProjectId, cards: list }; })()`;
}

/** 点指定编号的卡片；按编号点，不按列表位置点。 */
function clickCardExpr(projectId) {
  return `(() => { const cards = [...document.querySelectorAll('.project-select-card')];
    const card = cards.find(function (item) { return (item.getAttribute('onclick') || '').includes(${JSON.stringify(projectId)}); });
    if (!card) return 'CARD_NOT_FOUND';
    card.click(); return 'clicked'; })()`;
}

/** 读当前项目行的事实：编号、根目录、节点数、文档数与首屏文字。 */
function rowFactsExpr() {
  return `(() => { const row = LiveRows.rowOf(AppState.currentProjectId);
    return { projectId: AppState.currentProjectId, rootPath: row?.rootPath || '',
      nodes: (row?.nodes || []).length, docs: (row?.plans || []).length,
      slicesLoaded: row?.slicesLoaded === true,
      text: (document.getElementById('viewport-container')?.innerText || '').slice(0, 160) }; })()`;
}

/** 等指定项目成为当前项目、切片读完并且页面已按新数据重绘；只等切片会把加载态当结果拍下来。 */
function readyExpr(projectId) {
  return `AppState.currentPage === 'workbench' && AppState.currentProjectId === ${JSON.stringify(projectId)}`
    + ` && LiveRows.rowOf(${JSON.stringify(projectId)})?.slicesLoaded === true`
    + ` && !(document.getElementById('viewport-container')?.innerText || '').includes('正在读取本地项目数据')`;
}

/** 切换项目：回到项目选择，按编号进入第二个项目再切回原项目，核对两份数据不互相顶替。 */
export async function switchProjectFlow(cdp, ctx) {
  await evaluate(cdp, "document.querySelector('.sidebar-project-card').click()");
  await waitFor(cdp, "AppState.currentPage === 'project-select' && document.querySelectorAll('.project-select-card').length >= 2",
    20_000);
  const before = await evaluate(cdp, cardFactsExpr());
  const other = before.cards.find(/** 找出不是当前项目的那张卡。 */ (card) => card.target && card.target !== before.currentId);
  if (!other) throw new Error("SWITCH_CARD_MISSING");
  await evaluate(cdp, clickCardExpr(other.target));
  await waitFor(cdp, readyExpr(other.target), 90_000);
  const otherRow = await evaluate(cdp, rowFactsExpr());
  await ctx.shot("15-switch-alt-project");
  await evaluate(cdp, "document.querySelector('.sidebar-project-card').click()");
  await waitFor(cdp, "AppState.currentPage === 'project-select' && document.querySelectorAll('.project-select-card').length >= 2",
    20_000);
  const middle = await evaluate(cdp, cardFactsExpr());
  await evaluate(cdp, clickCardExpr(before.currentId));
  await waitFor(cdp, readyExpr(before.currentId), 90_000);
  const backRow = await evaluate(cdp, rowFactsExpr());
  return { before, switchedTo: other, otherRow, middle, backRow };
}

/**
 * 离线：服务停掉后用页面自己的重试入口重新取数，记录页面给出的提示与重试按钮文字。
 * 不整页重载——静态文件也由测试壳提供，停服后重载只会得到连接失败页，不算页面行为。
 */
export async function offlineFlow(cdp) {
  await evaluate(cdp, "(() => { c02RetryLive(); return 'triggered'; })()");
  await waitFor(cdp, "(document.body.innerText || '').includes('本地服务未连接')", 60_000);
  return evaluate(cdp, `(() => { const bar = document.querySelector('.system-notice-bar');
    const retry = document.querySelector('.system-notice-bar button');
    return { scenario: AppState.scenario, bar: (bar?.innerText || '').trim(),
      retryLabel: (retry?.textContent || '').trim(),
      text: (document.getElementById('viewport-container')?.innerText || '').slice(0, 400) }; })()`);
}

/** 恢复观察窗：场景回到 normal 后最多再看这么久，看页面会不会自己把数据拉回来。 */
const RECOVERY_WAIT_MS = 15_000;

/**
 * 重试后观察当前项目的数据是否自己回来：切片读完且节点数大于 0 才算恢复。
 * 超时只记录「没恢复」并返回 0，不替页面点导航或整页重载，否则看不出恢复能力。
 */
async function observeRecovery(cdp, startedAt) {
  const expr = `(() => { const row = LiveRows.rowOf(AppState.currentProjectId);
    const nodes = (row && row.nodes) || [];
    return row && row.slicesLoaded === true && nodes.length > 0 ? nodes.length : false; })()`;
  try {
    const nodes = await waitFor(cdp, expr, RECOVERY_WAIT_MS);
    return { recovered: true, recoveredMs: Date.now() - startedAt, nodes };
  } catch {
    return { recovered: false, recoveredMs: null, nodes: 0 };
  }
}

/**
 * 重试连接：点离线条上的重试按钮，等页面回到正常态并确认离线条消失；停在原页，不强制回到项目选择。
 * 回到 normal 只是场景旗标，数据是否真的回来要另外观察，两者分开记录。
 */
export async function retryFlow(cdp) {
  const before = await evaluate(cdp, `({ scenario: AppState.scenario, page: AppState.currentPage })`);
  const startedAt = Date.now();
  await evaluate(cdp, "document.querySelector('.system-notice-bar button').click()");
  await waitFor(cdp, "AppState.scenario === 'normal' && !document.querySelector('.system-notice-bar')", 90_000);
  const normalMs = Date.now() - startedAt;
  const recovery = await observeRecovery(cdp, startedAt);
  const after = await evaluate(cdp, `({ scenario: AppState.scenario, page: AppState.currentPage,
    projectId: AppState.currentProjectId,
    text: (document.getElementById('viewport-container')?.innerText || '').slice(0, 200) })`);
  return { before, normalMs, recovery, after };
}
