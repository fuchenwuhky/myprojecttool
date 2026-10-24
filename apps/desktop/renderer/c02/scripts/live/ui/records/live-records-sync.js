/**
 * C02 记录同步：把服务观察摘要写进当前项目行，让 P08 按已认可结构渲染真实记录。
 */

/** 把服务观察摘要映射成 P08 记录行；步骤只用账本阶段名或“未知”，不拿编号顶替。 */
function c02DraftRecords(items) {
  var state = c02PageRecordsState();
  return (items || []).map(/** 逐条映射。 */ function map(item) {
    return {
      id: item.id, observationId: item.id, type: item.kind,
      content: item.summary || '', displaySummary: item.summary || '',
      tool: item.sourceId || '未提供来源', session: item.sessionRef || '未提供会话',
      occurredAt: item.occurredAt || '', receivedAt: item.receivedAt || '',
      visibleAt: c02VisibleAtOf(state, item.id),
      stepName: item.attributedStageName || '未知',
      associatedNode: '', status: item.pendingReview ? 'pending' : 'confirmed'
    };
  });
}

/** 读取最近观察并写入当前项目行；读取失败时保留空列表，由页面显示空态。 */
async function c02SyncDraftRecords() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return 0;
  var rows = c02DraftRows(projectId);
  if (rows.length === 0) return 0;
  var generation = c02Generation();
  try {
    var page = await bridge.listObservations({ projectId: projectId, limit: 200 });
    if (c02Stale(generation)) return 0;
    var list = c02DraftRecords(c02ItemsOf(page));
    rows.forEach(/** 写入当前项目行。 */ function write(row) { row.rawRecords = list; });
    return list.length;
  } catch {
    return 0;
  }
}
