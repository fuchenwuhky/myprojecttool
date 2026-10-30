/**
 * 工序图阶段顺序连线与 Git 父子边的文本核对：用真实形状的读模型跑页面同一条映射链，
 * 逐值记录阶段列数、连线条数、父边条数、窗口外父提交数与未提供计数，并用反例证明没有凭空造关系。
 */

/** 阶段用例的节点树：三条链（含一条隔号链）与一个库内没有阶段的节点；事实只来自「阶段」表。 */
const STAGE_TREE = {
  nodes: [
    { id: 'n1', name: '立项', ownerRoleId: 'role-pm', status: 'in_progress', updatedAt: '' },
    { id: 'n2', name: '设计', ownerRoleId: 'role-pm', status: 'pending', updatedAt: '' },
    { id: 'n3', name: '开发', ownerRoleId: 'role-be', status: 'pending', updatedAt: '' },
    { id: 'n10', name: '复开工', ownerRoleId: 'role-be', status: 'pending', updatedAt: '' },
    { id: 'n4', name: '立项', ownerRoleId: 'role-pm', status: 'pending', updatedAt: '' },
    { id: 'n5', name: '设计', ownerRoleId: 'role-pm', status: 'pending', updatedAt: '' },
    { id: 'n8', name: '验收', ownerRoleId: 'role-qa', status: 'pending', updatedAt: '' },
    { id: 'n9', name: '回顾', ownerRoleId: 'role-qa', status: 'pending', updatedAt: '' },
    { id: 'n7', name: '无阶段节点', ownerRoleId: 'role-be', status: 'pending', updatedAt: '' }
  ],
  stages: [
    { nodeId: 'n1', taskId: 'T1', revisionId: 'R1', ordinal: 1, name: '立项' },
    { nodeId: 'n2', taskId: 'T1', revisionId: 'R1', ordinal: 2, name: '设计' },
    { nodeId: 'n3', taskId: 'T1', revisionId: 'R1', ordinal: 3, name: '开发' },
    { nodeId: 'n10', taskId: 'T1', revisionId: 'R3', ordinal: 2, name: '复开工' },
    { nodeId: 'n4', taskId: 'T2', revisionId: 'R2', ordinal: 1, name: '立项' },
    { nodeId: 'n5', taskId: 'T2', revisionId: 'R2', ordinal: 2, name: '设计' },
    { nodeId: 'n8', taskId: 'T3', revisionId: 'R4', ordinal: 2, name: '验收' },
    { nodeId: 'n9', taskId: 'T3', revisionId: 'R4', ordinal: 4, name: '回顾' }
  ]
};

/** 阶段用例的期望值：列序号、列名、连线端点与无阶段节点；逐值比对，不做包含式断言。 */
const STAGE_EXPECT = { ordinals: [1, 2, 3, 4, null], names: ['立项', '设计', '开发', '回顾', '阶段未提供'],
  pairs: ['n1>n2', 'n2>n3', 'n4>n5'], unmatchedId: 'n7' };

/** Git 用例的完整提交编号：前七位有两条相同（C、D），专门验证短编号前缀不误连。 */
const GIT_FULL = {
  a: '1111111' + 'a'.repeat(33), b: '2222222' + 'b'.repeat(33), c: '3333333a' + '0'.repeat(32),
  d: '3333333b' + '0'.repeat(32), e: '4444444' + 'c'.repeat(33), f: '5555555' + 'd'.repeat(33),
  g: '6666666' + 'e'.repeat(33), out: '9999999' + 'f'.repeat(33)
};

/** 在沙箱里按页面同一条映射链算出阶段列、顺序连线与提示；返回普通 JSON。缺映射时记成模型缺失。 */
function stageModel(context, run) {
  const expression = `JSON.stringify((function () {
    const tree = ${JSON.stringify(STAGE_TREE)};
    const nodes = c02MapNodes(tree, [], []);
    const layout = c02StageLayout(nodes, tree.stages);
    return { stages: layout.stages, graphLines: layout.graphLines, notice: layout.notice,
      nodes: nodes.map(function (node) { return { id: node.id, stageId: node.stageId, stageName: node.stageName,
        point: node.graphPos.x + ',' + node.graphPos.y }; }) };
  })())`;
  try {
    return JSON.parse(run(context, expression));
  } catch (error) {
    return { error: String(error && error.message ? error.message : error) };
  }
}

/** 把一条连线的两个端点换回节点编号；任一端对不上节点都返回 null，代表这条线凭空来的。 */
function linePair(line, byPoint) {
  const parts = String(line.points || '').split(' ');
  const left = byPoint[parts[0]];
  const right = byPoint[parts[1]];
  return left && right ? `${left.id}>${right.id}` : null;
}

/** 页面上阶段标签、折线与提示的命中情况；模型缺失时也照实记录这几项。 */
function stagePageNumbers(page) {
  return {
    pageStages: (page.match(/class="process-stage"/g) || []).length,
    pageLines: (page.match(/class="graph-polyline/g) || []).length,
    legend: page.includes('阶段顺序，非依赖关系'),
    noticeHit: page.includes('1 个节点在库内没有对应阶段') && page.includes('第 2 列存在不同名称')
  };
}

/** 统计阶段用例：列、连线、坐标唯一性、无阶段节点与页面上阶段标签和折线数量。 */
function stageNumbers(model, page) {
  const pageNumbers = stagePageNumbers(page);
  if (model.error) return { ...pageNumbers, error: model.error };
  const byPoint = {};
  for (const node of model.nodes) byPoint[node.point] = node;
  const unmatched = model.nodes.find(/** 取库内没有阶段的节点。 */ (node) => node.id === STAGE_EXPECT.unmatchedId) || {};
  const variant = (model.notice.variants || [])[0] || null;
  return {
    ...pageNumbers,
    columns: model.stages.map(/** 取列序号、列名与成员数。 */ (stage) => ({ ordinal: stage.stageOrdinal,
      name: stage.name, count: stage.nodeIds.length })),
    pairs: model.graphLines.map(/** 换回节点编号。 */ (line) => linePair(line, byPoint)),
    kinds: [...new Set(model.graphLines.map(/** 取线型。 */ (line) => line.type))],
    uniquePoints: new Set(model.nodes.map(/** 收集坐标。 */ (node) => node.point)).size,
    nodeCount: model.nodes.length,
    unmatched: { id: unmatched.id, stageId: unmatched.stageId, stageName: unmatched.stageName },
    noticeUnmatched: model.notice.unmatched,
    variant: variant ? { ordinal: variant.ordinal, names: variant.names } : null
  };
}

/** 阶段模型侧逐项核对，返回「是否成立 + 失败编号」表；每项只比较一次，便于逐条报出。 */
function stageModelChecks(numbers) {
  const ordinals = numbers.columns.map(/** 取序号。 */ (column) => column.ordinal);
  const names = numbers.columns.map(/** 取列名。 */ (column) => column.name);
  const sortedPairs = numbers.pairs.slice().sort().join(',');
  const expectedPairs = STAGE_EXPECT.pairs.slice().sort().join(',');
  return [
    [ordinals.join(',') === STAGE_EXPECT.ordinals.join(','), 'stage:ordinals'],
    [names.join(',') === STAGE_EXPECT.names.join(','), 'stage:names'],
    [sortedPairs === expectedPairs, 'stage:pairs'],
    [numbers.kinds.join(',') === 'solid', 'stage:kinds'],
    [numbers.uniquePoints === numbers.nodeCount, 'stage:duplicatePoints'],
    [numbers.unmatched.stageId === 'stage-unmatched' && numbers.unmatched.stageName === '阶段未提供',
      'stage:unmatchedNode'],
    [numbers.noticeUnmatched === 1 && !!numbers.variant && numbers.variant.ordinal === 2, 'stage:notice']
  ];
}

/** 核对阶段侧：列的序号与列名、连线端点、无阶段节点不参与、坐标唯一、页面标签与折线数量。 */
function stageFailures(numbers) {
  const checks = [];
  if (numbers.error) checks.push([false, 'stage:model']);
  else checks.push(...stageModelChecks(numbers));
  checks.push([numbers.pageStages === 5, 'stage:pageStages'],
    [numbers.pageLines === 3, 'stage:pageLines'],
    [numbers.legend === true, 'stage:legend'],
    [numbers.noticeHit === true, 'stage:noticePage']);
  return checks.filter(/** 只留未成立项。 */ (entry) => !entry[0]).map(/** 取失败编号。 */ (entry) => entry[1]);
}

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

/** 汇总两处关系图的文本证据：阶段侧与 Git 侧的数值、反例结果与未通过项。 */
export async function relationsEvidence(tools) {
  const stageHarness = tools.createHarness(tools.buildBridge({ nodeTree: /** 节点树带阶段事实。 */ async () => tools.ok(STAGE_TREE) }));
  await tools.boot(stageHarness.context);
  const stagePage = await tools.capturePage(stageHarness, 'nodetree');
  const stage = stageNumbers(stageModel(stageHarness.context, tools.run), stagePage);
  const git = await captureGit(tools);
  const gitStat = gitNumbers(git.page, git.rootDetail, git.unknownDetail);
  return {
    report: { stage, git: gitStat, scenarios: { stage: 'normal', git: git.scenario } },
    failures: stageFailures(stage).concat(gitFailures(gitStat)),
    errors: stageHarness.errors.concat(git.errors)
  };
}
