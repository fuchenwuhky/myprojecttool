/**
 * C02 设置页扫描入口的冒烟取证：在冒烟沙箱里调用真实入口函数 rescanDirectory，
 * 核对点击前后的账本与页面文字、弹窗原文；成功与缺表失败两条路径各一组。
 * 只读文本，不连接真实服务，也不写任何库。
 */

/** 设置页扫描入口夹具：账本初始为空，点击扫描后写入一个项目结构批次，并记录调用入参。 */
function scanEntryFixture(today, ledgerOf, ok) {
  const ledger = ledgerOf(today);
  const state = { batches: [], entries: [], calls: [] };
  return {
    state,
    batchId: ledger.batch.id,
    scanProject: /** 记录入参并写入账本。 */ async (params = {}) => {
      state.calls.push(params);
      state.batches = [ledger.batch];
      state.entries = ledger.entries;
      return ok({ root: 'D:/work/real-project', issues: ['.c01/roles.json: 缺少角色登记'],
        nodeCount: 0, batchId: ledger.batch.id, checks: ledger.entries });
    },
    scanList: /** 按当前账本状态返回批次清单或逐项结果。 */ async (params = {}) => (params.batchId
      ? ok({ batchId: params.batchId, batch: ledger.batch, batches: [], items: state.entries, nextCursor: null })
      : ok({ batchId: null, batch: null, batches: state.batches, items: [], nextCursor: null }))
  };
}

/** 缺表失败夹具：账本始终为空，扫描调用返回服务在缺表的库上给出的同一份稳定失败原文。 */
function failureBridge(ok) {
  return {
    scanProject: /** 服务缺表时返回失败结果。 */ async () => ({ ok: false, error: 'STORAGE_UNAVAILABLE',
      message: '保存不可用或写入未完成。', impact: '没有回复成功，已确认记录可能保持不变。', retryable: true,
      nextStep: '保留现场，用原请求编号查询结果后再重试；数据目录与数据库文件保持原样。' }),
    scanList: /** 账本为空。 */ async () => ok({ batchId: null, batch: null, batches: [], items: [], nextCursor: null })
  };
}

/** 点一次真实入口：返回启动场景、点击前页面、点击后页面、弹窗文字与加载错误。 */
async function clickScanEntry(tools, overrides) {
  const harness = tools.createHarness(tools.buildBridge(overrides));
  const scenario = await tools.boot(harness.context);
  const before = await tools.capturePage(harness, 'settings');
  await tools.run(harness.context, 'rescanDirectory()');
  await tools.settle();
  return { scenario, before, after: harness.container.innerHTML, modal: harness.modal.innerHTML, errors: harness.errors };
}

/** 成功路径：空账本 → 点击 → 批次入账 → 页面与弹窗显示新批次。 */
export async function captureScanEntry(tools) {
  const fixture = scanEntryFixture(tools.today, tools.scanLedgerFixture, tools.ok);
  const shot = await clickScanEntry(tools, { scanProject: fixture.scanProject, scanList: fixture.scanList });
  return { ...shot, calls: fixture.state.calls, batchId: fixture.batchId };
}

/** 失败路径：账本为空且扫描失败 → 弹窗照录原文，页面仍为空态。 */
export async function captureScanFailure(tools) {
  return clickScanEntry(tools, failureBridge(tools.ok));
}

/** 逐项核对两路径：入参、点击前空态、点击后账本、弹窗文字与失败原文。 */
export function scanEntryReport(entry, failure) {
  return {
    success: {
      calledOnce: entry.calls.length === 1,
      projectId: entry.calls[0] !== undefined && entry.calls[0].projectId === 'proj-real-1',
      emptyBefore: entry.before.includes('本项目还没有项目结构扫描批次'),
      batchAfter: entry.after.includes(`批次 ${entry.batchId}`),
      entryRow: entry.after.includes('角色登记'),
      modalTitle: entry.modal.includes('扫描完成（账本已刷新）'),
      modalBatch: entry.modal.includes(entry.batchId)
    },
    failure: {
      modalTitle: failure.modal.includes('扫描失败（服务原文）'),
      code: failure.modal.includes('STORAGE_UNAVAILABLE'),
      message: failure.modal.includes('保存不可用或写入未完成。'),
      nextStep: failure.modal.includes('下一步'),
      stillEmpty: failure.after.includes('本项目还没有项目结构扫描批次')
    }
  };
}

/** 把未通过的核对项写成失败名单；不影响任何既有断言。 */
export function scanEntryFailures(report) {
  const failures = [];
  for (const [path, checks] of Object.entries(report)) {
    for (const [name, passed] of Object.entries(checks)) {
      if (!passed) failures.push(`scanEntry:${path}:${name}`);
    }
  }
  return failures;
}
