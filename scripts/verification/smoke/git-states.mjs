/**
 * Git 四态里两种真实状态的冒烟取证：仓库在但一条提交都没有、目录不是仓库。
 * 只读文本，不连接真实服务，也不写任何库。
 */

/** 按给定的仓库读取结果渲染一次 Git 页。 */
async function renderGit(tools, readGit) {
  const harness = tools.createHarness(tools.buildBridge({ readGit }));
  return { scenario: await tools.boot(harness.context), pages: { git: await tools.capturePage(harness, 'git') },
    errors: harness.errors };
}

/** 造两个 Git 状态场景：仓库在但无提交、目录不是仓库；只核对页面给出的原文。 */
export async function captureGitStates(tools) {
  const emptyRepo = await renderGit(tools, /** 仓库存在但一条提交都没有。 */ async () => tools.ok({ isRepo: true,
    current: 'main', branches: ['main'], commits: [], nextCursor: null }));
  const notRepo = await renderGit(tools, /** 目录不是 Git 仓库。 */ async () => tools.ok({ isRepo: false,
    current: '', branches: [], commits: [], nextCursor: null }));
  return { gitEmptyRepo: emptyRepo, gitNotRepo: notRepo, errors: emptyRepo.errors.concat(notRepo.errors) };
}
