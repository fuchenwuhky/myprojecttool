/**
 * C02 按页取切片的冒烟取证：把文档索引读取挂住，模拟服务刚起时重建索引的窗口，
 * 核对工作台不等索引照常出数据、档案馆在索引未到时画读取中而不是空态。
 * 只读文本，不连接真实服务，也不写任何库。
 */

/** 永不结算的承诺：模拟服务刚起时重建数千份文档索引的窗口。 */
function neverSettles() {
  return new Promise(/** 永不结算。 */ () => {});
}

/** 文档索引挂起时的工作台与档案馆页面；索引读取永不结算。 */
export async function captureScoped(tools) {
  const harness = tools.createHarness(tools.buildBridge({ indexDocs: neverSettles }));
  return {
    scenario: await tools.boot(harness.context),
    workbench: await tools.capturePage(harness, 'workbench'),
    plans: await tools.capturePage(harness, 'plans'),
    errors: harness.errors
  };
}

/** 把两项观察压成报告字段，便于直接看懂哪条成立。 */
export function scopedReport(scoped, markers) {
  return {
    scenario: scoped.scenario,
    workbenchHasData: scoped.workbench.includes(markers.data.workbench),
    workbenchHasLoadingPanel: scoped.workbench.includes(markers.loading),
    workbenchHasFalseEmpty: scoped.workbench.includes(markers.empty.workbench),
    plansHasLoadingPanel: scoped.plans.includes(markers.loading),
    plansHasFalseEmpty: scoped.plans.includes(markers.empty.plans)
  };
}

/** 核对分片读取：工作台不等文档索引，档案馆在索引未到时画读取中。 */
export function scopedFailures(scoped, markers) {
  const failures = [];
  if (!scoped.workbench.includes(markers.data.workbench)) failures.push('scoped:workbenchData');
  if (scoped.workbench.includes(markers.empty.workbench)) failures.push('scoped:workbenchFalseEmpty');
  if (scoped.workbench.includes(markers.loading)) failures.push('scoped:workbenchStillLoading');
  if (!scoped.plans.includes(markers.loading)) failures.push('scoped:plansLoading');
  if (scoped.plans.includes(markers.empty.plans)) failures.push('scoped:plansFalseEmpty');
  return failures;
}
