/**
 * 问答答复入口的冒烟取证：在伪沙箱里核对诊断页把「写答复」交给主进程窗口，
 * 三条路径各自如实显示——已打开、主进程说没打开、本页没有通道。
 * 只读文本，不连接真实服务，也不写任何库。
 */

/** 登记答复入口结果行，供页面函数按编号取到。 */
function resultBox() {
  return { id: 'question-answer-entry-result', textContent: '' };
}

/** 跑一条路径：渲染问答页取页面文字，再调入口函数取结果行文字。 */
async function runEntry(tools, bridge, calls) {
  const box = resultBox();
  const harness = tools.createHarness(bridge, { 'question-answer-entry-result': box });
  const scenario = await tools.boot(harness.context);
  const page = await tools.capturePage(harness, 'questions');
  await tools.run(harness.context, 'window.openAnswerInMainWindow("q-real-1")');
  await tools.settle();
  return { scenario, page, result: box.textContent, sent: calls, errors: harness.errors };
}

/** 三条路径取证：正常打开、主进程拒绝打开、本页没有打开通道。 */
export async function captureAnswerEntry(tools) {
  const calls = [];
  const connected = await runEntry(tools, tools.buildBridge({
    openAnswerSurface: /** 记录页面送来的项目与问题编号，并报告已打开。 */ async (params) => {
      calls.push(params);
      return { opened: true, reason: null };
    }
  }), calls);
  const refused = await runEntry(tools, tools.buildBridge({
    openAnswerSurface: /** 主进程报告来源不符，没有打开窗口。 */ async () => ({ opened: false, reason: '调用来源不是本应用主窗口' })
  }), []);
  const missing = await runEntry(tools, tools.buildBridge({ openAnswerSurface: undefined }), []);
  return { connected, refused, missing };
}

/** 把三条路径压成报告字段，便于直接看懂哪条成立。 */
export function answerEntryReport(entry) {
  return {
    connectedEntryVisible: entry.connected.page.includes('在主进程窗口答复'),
    connectedOldClaimGone: !entry.connected.page.includes('保存答复（未接通）'),
    connectedResult: entry.connected.result,
    connectedSent: entry.connected.sent,
    refusedResult: entry.refused.result,
    missingEntryVisible: entry.missing.page.includes('答复未接通'),
    scopes: [entry.connected.scenario, entry.refused.scenario, entry.missing.scenario]
  };
}

/** 核对三条路径的原文与送参：任一不符即记未通过项。 */
export function answerEntryFailures(report) {
  const failures = [];
  if (!report.connectedEntryVisible) failures.push('answerEntry:connectedVisible');
  if (!report.connectedOldClaimGone) failures.push('answerEntry:oldClaimGone');
  if (!report.connectedResult.includes('已在主进程答复窗口打开')) failures.push('answerEntry:connectedResult');
  if (report.connectedSent.length !== 1) failures.push('answerEntry:called');
  else if (report.connectedSent[0].projectId !== 'proj-real-1') failures.push('answerEntry:projectId');
  else if (report.connectedSent[0].questionId !== 'q-real-1') failures.push('answerEntry:questionId');
  if (!report.refusedResult.includes('调用来源不是本应用主窗口')) failures.push('answerEntry:refusedResult');
  if (!report.missingEntryVisible) failures.push('answerEntry:missingVisible');
  return failures;
}

/** 跑答复入口三条路径并汇总：报告、未通过项与沙箱错误一次交出。 */
export async function answerEntryEvidence(tools) {
  const entry = await captureAnswerEntry(tools);
  const report = answerEntryReport(entry);
  const errors = entry.connected.errors.concat(entry.refused.errors, entry.missing.errors);
  return { report, failures: answerEntryFailures(report), errors };
}
