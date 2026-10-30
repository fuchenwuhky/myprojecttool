/**
 * 工序图核对的共用夹具与取值：角色清单、按本机日历造的时间戳、桥接覆盖、
 * 当前页面上的布局结果与页面文字计数。全部跑页面自己的函数，不另造一套几何。
 */

/** 四类角色：轨道标签就取这里的名称与升序编号。 */
const RELATION_ROLES = [
  { id: 'role-pm', name: '计划方' },
  { id: 'role-be', name: '后端' },
  { id: 'role-fe', name: '前端' },
  { id: 'role-qa', name: '验收' }
];

/** 本机日历日 YYYY-MM-DD。 */
function localDayOf(date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** 以本机正午构造 ISO 时间戳：无论本机时区，落回的都是同一天。 */
function noonIso(day) {
  return new Date(`${day}T12:00:00`).toISOString();
}

/** 在给定日期上加减天数，返回本机日历日。 */
function shiftDay(day, offset) {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + offset);
  return localDayOf(date);
}

/** 覆盖节点树与角色清单，其余桥面沿用真实形状夹具。 */
function stageBridge(tools, tree) {
  return tools.buildBridge({
    nodeTree: /** 工序树带阶段事实与依赖。 */ async () => tools.ok(tree),
    listRoles: /** 角色清单。 */ async () => ({ ok: true, data: { items: RELATION_ROLES, nextCursor: null } })
  });
}

/** 在沙箱里按指定筛选跑页面自己的布局并取纯值；返回可直接内联的表达式文本，供多处组合复用。 */
function layoutProbe(filter) {
  return `(function () {
    Object.assign(AppState.nodeTreeFilter, ${JSON.stringify(filter)});
    const row = getProject();
    const layout = c02BuildProcessLayout(row);
    const facts = {};
    for (const fact of row.stageFacts || []) {
      facts[fact.nodeId] = { taskId: fact.taskId, revisionId: fact.revisionId, ordinal: fact.ordinal };
    }
    return {
      nodes: layout.nodes.map(function (node) { return { id: node.id, x: node.graphPos.x, y: node.graphPos.y,
        stageId: node.stageId, stageName: node.stageName, stageOrdinal: node.stageOrdinal, cardText: node.cardText,
        roleId: node.role }; }),
      columns: layout.columns.map(function (column) { return { id: column.id, ordinal: column.ordinal,
        label: column.label, x: column.x, count: column.nodeIds.length, nodeIds: column.nodeIds }; }),
      tracks: layout.tracks.map(function (track) { return { roleId: track.roleId, roleName: track.roleName,
        y: track.y, count: track.nodeIds.length }; }),
      orderLines: layout.orderLines, dependencyLines: layout.dependencyLines, notice: layout.notice,
      canvas: layout.canvas, today: layout.today, nearestDay: layout.nearestDay, filterTime: layout.filterTime,
      depTotal: layout.dependencyTotal, depUnconnected: layout.dependencyUnconnected, facts: facts,
      time: AppState.nodeTreeFilter.time, day: AppState.nodeTreeFilter.day
    };
  })()`;
}

/** 按给定筛选取一次布局；筛选写进页面状态，与用户点下拉同一条路径。 */
function layoutModel(context, run, filter) {
  try {
    return JSON.parse(run(context, `JSON.stringify(${layoutProbe(filter)})`));
  } catch (error) {
    return { error: String(error && error.message ? error.message : error) };
  }
}

/** 逐项比对期望值：取到的值与期望不同就记下该项名称，用于把多条核对写成一张表。 */
function compareRows(rows) {
  const failures = [];
  for (const row of rows) {
    if (JSON.stringify(row.value) !== JSON.stringify(row.expect)) failures.push(row.name);
  }
  return failures;
}

/** 把一条旧规则写回沙箱再跑同一段取值：同时返回写出旧规则时与恢复后的两组数，用于负向对照。 */
function patchedProbe(context, run, spec, filter) {
  const expression = `JSON.stringify((function () {
    const original = ${spec.fn};
    let patched = null;
    ${spec.fn} = ${spec.patch};
    try { patched = ${layoutProbe(filter)}; } finally { ${spec.fn} = original; }
    return { patched: patched, clean: ${layoutProbe(filter)} };
  })())`;
  try {
    return JSON.parse(run(context, expression));
  } catch (error) {
    return { error: String(error && error.message ? error.message : error) };
  }
}

/** 从页面文字里数出阶段标签、轨道标签、两类折线、卡片与图例原文。 */
function pageGraphNumbers(page) {
  const stageLabels = [...page.matchAll(/class="process-stage" style="left:([\d.]+)px[^"]*">([^<]*)</g)]
    .map(/** 取横坐标与标签文字。 */ (match) => ({ x: Number(match[1]), text: match[2] }));
  const trackLabels = [...page.matchAll(/class="role-track-guide" style="top:([\d.]+)px"><span class="role-track-label">([^<]*)</g)]
    .map(/** 取纵坐标与角色名。 */ (match) => ({ y: Number(match[1]), name: match[2] }));
  const lines = [...page.matchAll(/<polyline points="([\d.]+),([\d.]+) ([\d.]+),([\d.]+)" class="graph-polyline ?(dependency)?"/g)]
    .map(/** 取线型与两端坐标。 */ (match) => ({ kind: match[5] ? 'dependency' : 'order',
      from: [Number(match[1]), Number(match[2])], to: [Number(match[3]), Number(match[4])] }));
  const cardIds = [...page.matchAll(/id="line-card-([^"]+)"/g)].map(/** 取卡片编号。 */ (match) => match[1]);
  const cardTexts = [...page.matchAll(/class="process-node-title">([^<]*)</g)].map(/** 取卡片文字。 */ (match) => match[1]);
  const stats = page.match(/顺序线 (\d+) 条 · 任务依赖线 (\d+) 条（共 (\d+) 条，未连线 (\d+) 条）/);
  return { stageLabels, trackLabels, lines, cards: cardIds.map(/** 编号与文字配对。 */ (id, index) => ({ id, text: cardTexts[index] })),
    legendOrder: page.includes('同一计划版本内相邻阶段（阶段顺序，非依赖关系）'),
    legendDependency: page.includes('任务依赖（来自 task_dependency）'),
    stats: stats ? { order: Number(stats[1]), dependency: Number(stats[2]), total: Number(stats[3]),
      unconnected: Number(stats[4]) } : null };
}

/** 端点坐标文字：模型给的是 {x,y}，页面解析出的是 [x,y]，两种都按「x,y」取键。 */
function pointKey(point) {
  return Array.isArray(point) ? point.join(',') : `${point.x},${point.y}`;
}

/** 把坐标换回节点编号；端点对不上节点的返回 null，代表这条线是凭空来的。 */
function pairIds(line, model) {
  const byPoint = {};
  for (const node of model.nodes) byPoint[`${node.x},${node.y}`] = node.id;
  const from = byPoint[pointKey(line.from)];
  const to = byPoint[pointKey(line.to)];
  return from && to ? `${from}>${to}` : null;
}

/** 三类文字块的几何框：轨道标签（左端 150 宽）、阶段标签与卡片（236 宽居中）。 */
function textBoxes(model) {
  const boxes = [];
  for (const track of model.tracks) boxes.push({ kind: `track:${track.roleName}`, x: 0, y: track.y - 10, width: 150, height: 20 });
  for (const column of model.columns) boxes.push({ kind: `stage:${column.label}`, x: column.x - 118, y: 8, width: 236, height: 20 });
  for (const node of model.nodes) boxes.push({ kind: `card:${node.id}`, x: node.x - 118, y: node.y + 22, width: 236, height: 24 });
  return boxes;
}

/** 统计互相重叠的文字块对；空数组表示标签不压卡片、也不互相压。 */
function overlapPairs(boxes) {
  const hits = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) {
        hits.push([a.kind, b.kind]);
      }
    }
  }
  return hits;
}

export { RELATION_ROLES, localDayOf, noonIso, shiftDay, stageBridge, layoutModel, patchedProbe, compareRows,
  pageGraphNumbers, pairIds, textBoxes, overlapPairs };
