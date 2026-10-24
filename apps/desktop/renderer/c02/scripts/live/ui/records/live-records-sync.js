/**
 * C02 记录同步：把服务观察摘要写进当前项目行，让 P08 按已认可结构渲染真实记录。
 */

/** 把服务观察摘要映射成 P08 记录行；未归属工序时留空，不按任务编号冒充工序。 */
function c02DraftRecords(items) {
  return (items || []).map(/** 逐条映射。 */ function map(item) {
    return {
      id: item.id, observationId: item.id, type: item.kind,
      content: item.summary || '', displaySummary: item.summary || '',
      tool: item.sourceId || '未提供来源', session: item.sessionRef || '未提供会话',
      occurredAt: item.occurredAt || '未提供', receivedAt: item.receivedAt || '未提供',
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
  try {
    var page = await bridge.listObservations({ projectId: projectId, limit: 200 });
    var list = c02DraftRecords(c02ItemsOf(page));
    rows.forEach(/** 写入当前项目行。 */ function write(row) { row.rawRecords = list; });
    return list.length;
  } catch {
    return 0;
  }
}
