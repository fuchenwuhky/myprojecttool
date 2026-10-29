/**
 * 档案馆保存结果与备份恢复 (scripts/plans/plan-restore.js)
 * 1. 保存与恢复的返回值直接补回文档行，磁盘基线、已登记修订与备份引用都取服务返回值；
 * 2. 备份引用按文档路径记在页面状态里，重绘和重新取清单后仍在；服务没有读取备份的接口，
 *    所以页面重启后的备份入口不出现，不用别的路径猜一个引用；
 * 3. 恢复后重新读一遍服务正文，写后回读的事实由服务返回，不在页面里推断成功。
 */

/** 记录某份文档可用的备份引用；没有引用时清掉旧值，不留过期入口。 */
function rememberPlanBackupRef(path, backupRef) {
  if (!AppState.planBackupRefs) AppState.planBackupRefs = {};
  if (backupRef) AppState.planBackupRefs[path] = backupRef;
  else delete AppState.planBackupRefs[path];
}

/** 把保存或恢复的结果补回文档行；修订与哈希只认服务返回值。 */
function applyPlanWriteResult(path, data) {
  const proj = getProject();
  const plan = (proj.plans || []).find(/** 按路径定位文档行。 */ (item) => item.id === path);
  rememberPlanBackupRef(path, data && data.backupRef);
  if (!plan || !data) return;
  plan.docSha256 = data.sha256 || '';
  plan.docRevision = typeof data.revision === 'number' ? data.revision : 0;
  if (typeof data.bytes === 'number') plan.bytes = data.bytes;
}

/** 取某份文档这次会话拿到的备份引用；没有就返回空串。 */
function planBackupRefOf(path) {
  return (AppState.planBackupRefs && AppState.planBackupRefs[path]) || '';
}

/** 恢复入口：有编辑能力且拿到了备份引用才出现，说明恢复的是哪一次保存前的版本。 */
function renderPlanRestoreButton(plan) {
  const ref = planBackupRefOf(plan.id);
  if (!c02HasCapability('edit') || !ref) return '';
  return `<button type="button" class="btn-secondary" id="btn-plan-restore" data-plan-action="restore"
    data-plan-id="${escapeHtml(plan.id)}" title="按本次保存留下的备份 ${escapeHtml(ref)}">恢复保存前版本</button>`;
}

/** 把保存或恢复的结果显示在阅读区；没有结果时不占位。 */
function renderPlanRestoreNote() {
  if (!AppState.planRestoreNote) return '';
  return `<div id="plan-restore-note" class="secondary-text" style="margin-top:10px;">${escapeHtml(AppState.planRestoreNote)}</div>`;
}

/** 恢复前置检查：能做恢复返回空串，不能做返回要显示在阅读区的原因。 */
function planRestoreBlocker(plan, bridge) {
  if (!plan) return '恢复没有执行：没有找到这份文档。';
  if (!bridge || typeof bridge.restoreDoc !== 'function' || !planBackupRefOf(plan.id)) {
    return '恢复没有执行：当前入口没有可用的恢复通道或备份引用。';
  }
  if (typeof plan.docRevision !== 'number') return '恢复没有执行：这份文档的已登记修订还没有读到。';
  return '';
}

/** 拼恢复参数：路径、当前摘要基线与本次会话拿到的那份备份引用。 */
function planRestoreParams(plan) {
  return { projectId: AppState.currentProjectId, path: plan.id,
    baseSha256: plan.docSha256 || null, backupRef: planBackupRefOf(plan.id) };
}

/** 按本次保存留下的备份恢复该文档，再由页面重新读服务确认正文与版本。 */
async function restorePlanFromBackup(planId) {
  const proj = getProject();
  const plan = (proj.plans || []).find(/** 按路径定位文档行。 */ (item) => item.id === planId);
  const bridge = c02Bridge();
  const blocker = planRestoreBlocker(plan, bridge);
  if (blocker) {
    AppState.planRestoreNote = blocker;
    renderCurrentView();
    return;
  }
  try {
    const data = c02Unwrap(await bridge.restoreDoc(planRestoreParams(plan), plan.docRevision));
    AppState.planRestoreNote = `已按备份恢复 ${plan.id}：服务返回新版本 r${data.revision}，`
      + `SHA-256 ${String(data.sha256 || '').slice(0, 12)}…，正文以下方回读为准。`;
    await LiveRows.refreshPlans();
    applyPlanWriteResult(plan.id, data);
  } catch (error) {
    AppState.planRestoreNote = `恢复没有成功：${String(error.message || error)}。文件没有被恢复。`;
  }
  renderCurrentView();
}
window.restorePlanFromBackup = restorePlanFromBackup;
