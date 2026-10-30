/**
 * Git 四态里两种真实状态的冒烟取证：仓库在但一条提交都没有、目录不是仓库。
 * 只读文本，不连接真实服务，也不写任何库。
 */

/** Git 四态中另有真实文案的两种；各自单独核对，不合并成一条。 */
export const GIT_STATE_MARKERS = { gitEmptyRepo: '暂无 Git 提交记录', gitNotRepo: '当前项目目录不是 Git 仓库' };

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

/** 记录每种 Git 状态核对到的原文与命中结果；输出里可直接看到这两态确实跑过。 */
export function gitStateReport(scenarios) {
  const report = {};
  for (const [name, marker] of Object.entries(GIT_STATE_MARKERS)) {
    report[name] = { marker, hit: scenarios[name].pages.git.includes(marker) };
  }
  return report;
}

/** 核对 Git 四态里「仓库存在但无提交」与「目录不是仓库」两种真实文案。 */
export function gitStateFailures(report) {
  const failures = [];
  for (const [name, state] of Object.entries(report)) {
    if (!state.hit) failures.push(`${name}:marker`);
  }
  return failures;
}
