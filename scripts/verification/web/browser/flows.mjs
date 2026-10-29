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
  const note = await evaluate(cdp, "document.getElementById('plan-restore-note')?.textContent.trim() || ''");
  const restoreButton = await evaluate(cdp, "!!document.getElementById('btn-plan-restore')");
  return { target, before, typedLength, saved, after, note, restoreButton,
    backups: listBackups(ctx.projectRoot) };
}

/** 选中指定路径的文档，并等它的正文与编辑按钮就绪。 */
async function selectPlanByPath(cdp, planId) {
  await evaluate(cdp, `document.querySelector('[data-plan-action="select"][data-plan-id="${planId}"]').click()`);
  await waitFor(cdp, `(() => { const b = document.getElementById('btn-plan-edit');
    return !!b && !b.disabled; })()`, 30_000);
}

/** 备份恢复：选中页面保存过的那份文档，点「恢复保存前版本」，再按服务读回正文。 */
export async function planRestoreFlow(cdp, ctx) {
  const planId = ctx.savedPath;
  await openPlans(cdp);
  await selectPlanByPath(cdp, planId);
  await waitFor(cdp, "!!document.getElementById('btn-plan-restore')", 30_000);
  const button = await evaluate(cdp, `(() => { const b = document.getElementById('btn-plan-restore');
    return { planId: b.dataset.planId, label: b.textContent.trim(), title: b.getAttribute('title') }; })()`);
  const before = await evaluate(cdp, readDocExpr(planId, ctx.marker));
  await evaluate(cdp, "document.getElementById('btn-plan-restore').click()");
  await waitFor(cdp, `(document.getElementById('plan-restore-note')?.textContent || '').includes('已按备份恢复')`,
    60_000);
  await ctx.shot("18-plan-restore");
  const note = await evaluate(cdp, "document.getElementById('plan-restore-note').textContent.trim()");
  const after = await evaluate(cdp, readDocExpr(planId, ctx.marker));
  return { planId, button, before, note, after, backups: listBackups(ctx.projectRoot) };
}

/** 问答只读入口：选中待处理问题，点「检查答复权限（只读）」，原样记录拒绝与按钮状态。 */
export async function questionPermissionFlow(cdp, ctx) {
  await evaluate(cdp, "document.querySelector('.nav-item[data-page=\"questions\"]').click()");
  await waitFor(cdp, "document.querySelectorAll('[data-question-action=\"select\"]').length > 0", 60_000);
  const questionId = await evaluate(cdp, `(() => { const row = LiveRows.rowOf(AppState.currentProjectId);
    const open = (row?.questions || []).filter(function (q) { return q.status === 'pending'; });
    return open.length ? open[0].id : null; })()`);
  if (!questionId) throw new Error("QUESTION_PENDING_MISSING");
  await evaluate(cdp, `document.querySelector('[data-question-action="select"][data-question-id="${questionId}"]').click()`);
  await waitFor(cdp, "!!document.getElementById('question-permission-result')", 30_000);
  const buttons = await evaluate(cdp, `(() => [...document.querySelectorAll('.detail-section-card button')]
    .map(function (b) { return { label: b.textContent.trim(), disabled: b.disabled }; }))()`);
  await evaluate(cdp, "document.querySelector('[onclick=\"checkAnswerPermission()\"]').click()");
  await waitFor(cdp, "(document.getElementById('question-permission-result')?.textContent || '').trim().length > 0",
    30_000);
  const text = await evaluate(cdp, "document.getElementById('question-permission-result').textContent.trim()");
  await ctx.shot("19-question-permission");
  const after = await evaluate(cdp, `window.myprojecttool.readQuestion({ projectId: AppState.currentProjectId,
      questionId: ${JSON.stringify(questionId)} })
    .then(function (result) { return result.ok
      ? { ok: true, status: result.data.question.status, revision: result.data.question.revision,
        decision: result.data.decision ? 'present' : 'null' }
      : { ok: false, error: result.error }; })`);
  return { questionId, buttons, text, after };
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

/** 另存路径带运行时刻：重跑不会撞上一轮留下的草稿，也不会让「不许覆盖」规则替本轮结算。 */
function draftPathOfRun() {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  return `docs/collaboration/GOV-0009-联调另存-${stamp}.md`;
}

/** 等这条文档的正文进页面缓存：弹窗只对读到真实正文的文档打开，没读到会静默不开。 */
async function waitPlanReady(cdp, planId) {
  await waitFor(cdp, `(() => { const plan = getProject().plans.find(
      function (item) { return item.id === ${JSON.stringify(planId)}; });
    return !!plan && planDocState(plan) === 'ready'; })()`, 60_000);
}

/** 在另存弹窗里填好新路径并写一段标记正文；返回填进去的路径。 */
async function fillDraftTarget(cdp, target, draftPath, ctx) {
  await waitPlanReady(cdp, target.planId);
  await evaluate(cdp, `openPlanEditorModal(${JSON.stringify(target.planId)}, 'newDraft')`);
  await waitFor(cdp, "!!document.getElementById('plan-draft-path-input')", 30_000);
  await evaluate(cdp, `(() => { const input = document.getElementById('plan-draft-path-input');
    input.value = ${JSON.stringify(draftPath)}; input.dispatchEvent(new Event('input', { bubbles: true }));
    return input.value; })()`);
  await appendParagraph(cdp, ctx.markerDraft);
}

/** 关掉另存弹窗；被拒绝时弹窗不自动关，由这里点「不保存退出」。 */
async function closeDraftEditor(cdp) {
  await evaluate(cdp, "document.getElementById('btn-plan-cancel-exit').click()");
  await waitFor(cdp, "!document.getElementById('plan-editor-modal')", 15_000);
}

/** 再另存到同一路径：服务不许覆盖已有文件，页面应把拒绝原因显示在弹窗里。 */
async function draftOverwriteAttempt(cdp, target, draftPath, ctx) {
  await fillDraftTarget(cdp, target, draftPath, ctx);
  const saved = await saveAndSettle(cdp);
  await closeDraftEditor(cdp);
  return saved;
}

/** 另存新草稿：走同一编辑弹窗的 newDraft 分支，写入新路径后读回，再确认同一路径不许覆盖。 */
export async function planDraftFlow(cdp, ctx) {
  await openPlans(cdp);
  const target = await selectFirstPlan(cdp);
  const draftPath = draftPathOfRun();
  const countBefore = await evaluate(cdp, "document.querySelectorAll('.plan-list-item').length");
  await fillDraftTarget(cdp, target, draftPath, ctx);
  const readDraft = await evaluate(cdp, readDocExpr(draftPath, ctx.markerDraft));
  await ctx.shot("14-plan-draft-editor");
  const saved = await saveAndSettle(cdp);
  const after = await evaluate(cdp, readDocExpr(draftPath, ctx.markerDraft));
  const countAfter = await evaluate(cdp, "document.querySelectorAll('.plan-list-item').length");
  const overwriteRejected = await draftOverwriteAttempt(cdp, target, draftPath, ctx);
  return { target, draftPath, readDraftBeforeSave: readDraft, saved, after, countBefore, countAfter,
    overwriteRejected };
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
  return { target, before: { ok: before.ok, sha256: before.sha256, revision: before.revision },
    saved, after, conflict, restoreBridge,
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
const RECOVERY_WAIT_MS = 45_000;

/**
 * 重连后连续取样：逐次记录页面是否停在读取中、是否出现假空态、节点数何时大于 0。
 * 超时只记录「没恢复」，不替页面点导航或整页重载，否则看不出恢复能力。
 */
async function sampleRecovery(cdp, startedAt) {
  const expr = `(() => { const text = document.getElementById('viewport-container')?.innerText || '';
    const row = LiveRows.rowOf(AppState.currentProjectId);
    return { loading: text.includes('正在读取本地项目数据'),
      falseEmpty: text.includes('这个项目还没有任务。'), nodes: ((row && row.nodes) || []).length }; })()`;
  const samples = [];
  let recoveredMs = null;
  while (Date.now() - startedAt <= RECOVERY_WAIT_MS) {
    samples.push({ ms: Date.now() - startedAt, ...(await evaluate(cdp, expr)) });
    const last = samples[samples.length - 1];
    if (last.nodes > 0 && !last.loading) { recoveredMs = last.ms; break; }
    await new Promise(/** 等一次再取样。 */ (settle) => setTimeout(settle, 300));
  }
  const last = samples.length > 0 ? samples[samples.length - 1] : { nodes: 0 };
  return { recovered: recoveredMs !== null, recoveredMs, nodes: last.nodes,
    loadingSeen: samples.some(/** 是否出现过读取中。 */ (sample) => sample.loading),
    falseEmptySeen: samples.some(/** 是否出现过假空态。 */ (sample) => sample.falseEmpty),
    sampleCount: samples.length, samples: samples.slice(0, 20) };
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
  const recovery = await sampleRecovery(cdp, startedAt);
  const after = await evaluate(cdp, `({ scenario: AppState.scenario, page: AppState.currentPage,
    projectId: AppState.currentProjectId,
    text: (document.getElementById('viewport-container')?.innerText || '').slice(0, 200) })`);
  return { before, normalMs, recovery, after };
}

/** 点页面自己的导航项进入指定页，再等该页的就绪表达式；不直接改 AppState。 */
async function gotoPage(cdp, page, ready, timeoutMs = 90_000) {
  await evaluate(cdp, `document.querySelector('.nav-item[data-page="${page}"]').click()`);
  await waitFor(cdp, ready, timeoutMs);
}

/**
 * 量一个图表容器：外框尺寸、横向滚动宽度与内部图元数量。
 * marks 是在页面里求值的对象表达式，可以引用容器变量 el；容器不在页面上时把 found 记为 false。
 */
function chartBoxExpr(selector, marks) {
  return `(() => { const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { found: false, width: 0, height: 0, clientWidth: 0, scrollWidth: 0, svg: null, marks: {} };
    const rect = el.getBoundingClientRect();
    const svg = el.querySelector('svg');
    const svgRect = svg ? svg.getBoundingClientRect() : null;
    return { found: true, width: Math.round(rect.width), height: Math.round(rect.height),
      clientWidth: el.clientWidth, scrollWidth: el.scrollWidth,
      svg: svgRect ? { width: Math.round(svgRect.width), height: Math.round(svgRect.height),
        paths: svg.querySelectorAll('path').length, polylines: svg.querySelectorAll('polyline').length } : null,
      marks: ${marks} }; })()`;
}

/** 工序折线图的图元计数：圆点、卡片、阶段列、角色轨道与筛选控件，另数真的绘出尺寸的圆点。 */
const LINEGRAPH_MARKS = `{ nodes: el.querySelectorAll('.line-node-dot').length,
  cards: el.querySelectorAll('.line-node-card').length,
  stages: el.querySelectorAll('.process-stage').length,
  tracks: el.querySelectorAll('.role-track-guide').length,
  drawnNodes: [...el.querySelectorAll('.line-node-dot')].filter(function (dot) {
    const box = dot.getBoundingClientRect(); return box.width > 0 && box.height > 0; }).length,
  toolbarControls: document.querySelectorAll('.linegraph-toolbar select, .linegraph-toolbar input, .linegraph-toolbar button').length }`;

/** Git 分支图的图元计数：提交节点、分支列标题与同行摘要；连线数在 svg.paths 里。 */
const GIT_GRAPH_MARKS = `{ nodes: el.querySelectorAll('.git-node').length,
  lanes: el.querySelectorAll('.git-lane-label').length,
  summaries: el.querySelectorAll('.git-commit-meta').length }`;

/**
 * 打开档案馆月历并数黑灰两色格子：有数据的格子可选，无数据或将来日带 disabled。
 * 浮层已经展开时不再点一次，避免把展开点成收起。
 */
async function calendarFacts(cdp) {
  await evaluate(cdp, `(() => { const trigger = document.querySelector('.calendar-trigger-btn');
    if (!document.querySelector('.calendar-popover') && trigger) trigger.click();
    return !!document.querySelector('.calendar-popover'); })()`);
  await waitFor(cdp, "!!document.querySelector('.calendar-popover .calendar-day')", 20_000);
  return evaluate(cdp, `(() => { const cells = [...document.querySelectorAll('.calendar-popover .calendar-day')];
    const hasData = cells.filter(function (cell) { return cell.classList.contains('has-data'); });
    const noData = cells.filter(function (cell) { return cell.classList.contains('no-data'); });
    return { cells: cells.length,
      blanks: cells.filter(function (cell) { return cell.classList.contains('blank-day'); }).length,
      future: cells.filter(function (cell) { return cell.classList.contains('future-day'); }).length,
      hasData: hasData.length, noData: noData.length,
      dataClickable: hasData.filter(function (cell) {
        return !cell.disabled && (cell.getAttribute('onclick') || '').includes('selectCalendarDate'); }).length,
      noDataDisabled: noData.filter(function (cell) { return cell.disabled; }).length,
      monthLabel: (document.querySelector('.calendar-popover .cal-current-label')?.textContent || '').trim(),
      sampleTitle: hasData[0] ? hasData[0].getAttribute('title') : null }; })()`);
}

/**
 * 图表渲染核对：工序折线图、Git 分支图与档案馆月历逐个量外框、图元数量与可选状态，并各截一张图。
 * 这里只记录量到的事实，判不判好留给读报告的人；量不到容器就记 found=false，不当作通过。
 */
export async function chartRenderFlow(cdp, ctx) {
  const charts = {};
  await gotoPage(cdp, "nodetree", "!!document.querySelector('.linegraph-toolbar')");
  await evaluate(cdp, `(() => { const btn = [...document.querySelectorAll('.linegraph-toolbar button')]
    .find(function (item) { return (item.textContent || '').trim() === '折线图'; });
    if (btn) btn.click(); return !!btn; })()`);
  await waitFor(cdp, "document.querySelectorAll('.linegraph-container .line-node-dot').length > 0", 60_000);
  charts.linegraph = await evaluate(cdp, chartBoxExpr(".linegraph-container", LINEGRAPH_MARKS));
  await ctx.shot("20-chart-linegraph");
  await gotoPage(cdp, "git", "document.querySelectorAll('.git-graph-body .git-node').length > 0");
  charts.gitGraph = await evaluate(cdp, chartBoxExpr(".git-graph-canvas", GIT_GRAPH_MARKS));
  await ctx.shot("21-chart-git-graph");
  await gotoPage(cdp, "plans", "document.querySelectorAll('.plan-list-item').length > 0"
    + " && !!document.querySelector('.calendar-trigger-btn')");
  charts.calendar = await calendarFacts(cdp);
  await ctx.shot("22-chart-calendar");
  await evaluate(cdp, "toggleCalendarPopover('archive')");
  return charts;
}
