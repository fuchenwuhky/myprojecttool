/**
 * 关系图核对的汇总入口：工序图侧（角色轨道、阶段列、顺序线与任务依赖、默认当天与空日）与
 * Git 父关系侧一起跑，并把三处的数值、反例与未通过项汇总成一份文本结论。
 */

import { layoutEvidence } from './process-layout.mjs';
import { scopeEvidence } from './process-scope.mjs';
import { negativeControl } from './negative-control.mjs';

/** Git 用例的完整提交编号：前七位有两条相同（C、D），专门验证短编号前缀不误连。 */
const GIT_FULL = {
  a: '1111111' + 'a'.repeat(33), b: '2222222' + 'b'.repeat(33), c: '3333333a' + '0'.repeat(32),
  d: '3333333b' + '0'.repeat(32), e: '4444444' + 'c'.repeat(33), f: '5555555' + 'd'.repeat(33),
  g: '6666666' + 'e'.repeat(33), out: '9999999' + 'f'.repeat(33)
};

/** Git 用例：链式、合并、根提交、未知父关系、窗口外父提交与短编号前缀相同六种情形。 */
function gitFixture(today) {
  const at = `${today}T10:00:00Z`;
  return [
    { hash: GIT_FULL.a, author: '甲', committedAt: at, subject: '提交甲挂在根上', parents: [GIT_FULL.c] },
    { hash: GIT_FULL.b, author: '乙', committedAt: at, subject: '提交乙是根', parents: [] },
    { hash: GIT_FULL.c, author: '丙', committedAt: at, subject: '提交丙是根', parents: [] },
    { hash: GIT_FULL.d, author: '丙', committedAt: at, subject: '提交丁短编号与丙相同', parents: [GIT_FULL.e] },
    { hash: GIT_FULL.e, author: '丁', committedAt: at, subject: '提交戊父提交在窗口外', parents: [GIT_FULL.out] },
    { hash: GIT_FULL.f, author: '戊', committedAt: at, subject: '提交己父关系未提供', parents: null },
    { hash: GIT_FULL.g, author: '己', committedAt: at, subject: '提交庚是合并提交', parents: [GIT_FULL.a, GIT_FULL.b] }
  ];
}

/** 从页面里取每条父边的起点行号、终点行号与是否合并边；行高固定 104px，只读渲染结果里的路径坐标。 */
function graphEdges(page) {
  const edges = [];
  const pattern = /class="git-edge([^"]*)" d="M ([\d.]+) ([\d.]+) C ([\d.]+) ([\d.]+), ([\d.]+) ([\d.]+), ([\d.]+) ([\d.]+)"/g;
  for (const match of page.matchAll(pattern)) {
    edges.push({ from: Number(match[3]) / 104 - 0.5, to: Number(match[9]) / 104 - 0.5,
      merge: match[1].includes('git-edge-merge') });
  }
  return edges;
}

/** 在页面里按短编号选中一条提交，读它的详情原文。 */
async function detailOf(tools, harness, hash) {
  tools.run(harness.context, `AppState.gitSelectedHash = ${JSON.stringify(hash)};`);
  const page = await tools.capturePage(harness, 'git');
  const match = page.match(/<dt>前序提交<\/dt><dd>([^<]*)</);
  return match ? match[1] : '';
}

/** 跑 Git 用例：读提交、切到节点图、逐条读根提交与未知父关系提交的详情。 */
async function captureGit(tools) {
  const commits = gitFixture(tools.today);
  const harness = tools.createHarness(tools.buildBridge({ readGit: /** 真实父编号。 */ async () => tools.ok({
    isRepo: true, current: 'main', branches: ['main'], nextCursor: null, commits }) }));
  const scenario = await tools.boot(harness.context);
  tools.run(harness.context, "AppState.gitViewMode = 'graph';");
  const page = await tools.capturePage(harness, 'git');
  const rootDetail = await detailOf(tools, harness, '2222222');
  const unknownDetail = await detailOf(tools, harness, '5555555');
  return { scenario, page, rootDetail, unknownDetail, errors: harness.errors };
}

/** 统计 Git 侧：父边、合并边、窗口外父提交、未知父关系与两条详情原文。 */
function gitNumbers(page, rootDetail, unknownDetail) {
  const edges = graphEdges(page);
  return {
    edges: edges.map(/** 记录起止行。 */ (edge) => [edge.from, edge.to]).sort(/** 按起点再终点排。 */ (a, b) => a[0] - b[0] || a[1] - b[1]),
    merge: edges.filter(/** 取合并边。 */ (edge) => edge.merge).map(/** 记录起止行。 */ (edge) => [edge.from, edge.to]),
    outside: page.includes('窗口外父提交 1 条未连线'),
    unknown: page.includes('父关系未提供'),
    rootDetail,
    unknownDetail
  };
}

/** 核对 Git 侧：四条父边、一条合并边、窗口外一条、未知不画边、短编号前缀相同不误连。 */
function gitFailures(numbers) {
  const failures = [];
  const expected = [[0, 2], [3, 4], [6, 0], [6, 1]];
  if (numbers.edges.length !== 4 || JSON.stringify(numbers.edges) !== JSON.stringify(expected)) failures.push('git:edges');
  if (numbers.merge.length !== 1 || JSON.stringify(numbers.merge[0]) !== '[6,1]') failures.push('git:merge');
  if (!numbers.outside) failures.push('git:outside');
  if (!numbers.unknown) failures.push('git:unknown');
  if (!numbers.rootDetail.includes('无前序')) failures.push('git:rootDetail');
  if (!numbers.unknownDetail.includes('未知（未提供，不猜测）')) failures.push('git:unknownDetail');
  return failures;
}

/** 汇总四处关系图证据：工序布局、单日口径、旧规则负向对照与 Git 父关系的数值、反例结果和未通过项。 */
export async function relationsEvidence(tools) {
  const layout = await layoutEvidence(tools);
  const scope = await scopeEvidence(tools);
  const control = await negativeControl(tools);
  const git = await captureGit(tools);
  const gitStat = gitNumbers(git.page, git.rootDetail, git.unknownDetail);
  return {
    report: { layout: layout.report, scope: scope.report, control: control.report, git: gitStat,
      scenarios: { layout: layout.report.scenario, emptyDay: scope.report.scenario, git: git.scenario } },
    failures: layout.failures.concat(scope.failures, control.failures, gitFailures(gitStat)),
    errors: layout.errors.concat(scope.errors, control.errors, git.errors)
  };
}
