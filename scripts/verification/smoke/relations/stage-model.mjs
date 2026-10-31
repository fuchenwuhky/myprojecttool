/**
 * 工序图核对的共用夹具与取值：角色清单、按本机日历造的时间戳、桥接覆盖、
 * 当前页面上的布局结果与页面文字计数。全部跑页面自己的函数，不另造一套几何。
 */

/** 五类角色：行标签就取这里的名称；总体计划方负责长期不变的文档。 */
const RELATION_ROLES = [
  { id: 'role-global', name: '总体计划方' },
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

/** 计划步序列标签的期望文字：第 N 步 · 阶段名，未匹配列写「阶段未提供」。 */
function stepLabel(step, stageName) {
  if (!step) return '阶段未提供';
  return stageName ? `第 ${step} 步 · ${stageName}` : `第 ${step} 步`;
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
        cardX: node.cardPos ? node.cardPos.x : node.graphPos.x,
        cardY: node.cardPos ? node.cardPos.y : node.graphPos.y + 16,
        stageId: node.stageId, stageName: node.stageName, stageOrdinal: node.stageOrdinal, cardText: node.cardText,
        roleId: node.role, period: node.period || '', context: Boolean(node.isContext) }; }),
      columns: layout.columns.map(function (column) { return { id: column.id, step: column.step || null,
        day: column.day, label: column.label, x: column.x, count: column.nodeIds.length, nodeIds: column.nodeIds }; }),
      tracks: layout.tracks.map(function (track) { return { roleId: track.roleId, roleName: track.roleName,
        y: track.y, height: track.height, count: track.nodeIds.length }; }),
      orderLines: layout.orderLines, revisionLines: layout.revisionLines, dependencyLines: layout.dependencyLines,
      notice: layout.notice, canvas: layout.canvas, today: layout.today, nearestDay: layout.nearestDay,
      filterTime: layout.filterTime, depTotal: layout.dependencyTotal, depUnconnected: layout.dependencyUnconnected,
      primaryCount: layout.primaryCount, contextCount: layout.contextCount, facts: facts,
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

/** 从页面文字里数出计划列标签、角色道标签、三类折线、卡片、图例与统计原文。 */
function pageGraphNumbers(page) {
  const stageLabels = [...page.matchAll(/class="process-stage( is-today)?" style="left:([\d.]+)px[^"]*">([^<]*)</g)]
    .map(/** 取是否今天、横坐标与标签文字。 */ (match) => ({ today: Boolean(match[1]), x: Number(match[2]), text: match[3] }));
  const trackLabels = [...page.matchAll(
    /class="role-track-band( alt)?" style="top:([-\d.]+)px;height:([\d.]+)px"\s*><span class="role-track-label">([^<]*)</g)]
    .map(/** 取是否隔行、纵坐标、行高与角色名。 */ (match) =>
      ({ alt: Boolean(match[1]), y: Number(match[2]), height: Number(match[3]), name: match[4] }));
  const lines = [...page.matchAll(
    /<polyline points="([\d.]+),([\d.]+) ([\d.]+),([\d.]+)" class="graph-polyline ([a-z]+)( ghost)?"/g)]
    .map(/** 取线型、是否范围外与两端坐标。 */ (match) => ({ kind: match[5], ghost: Boolean(match[6]),
      from: [Number(match[1]), Number(match[2])], to: [Number(match[3]), Number(match[4])] }));
  const cardIds = [...page.matchAll(/id="line-card-([^"]+)"/g)].map(/** 取卡片编号。 */ (match) => match[1]);
  const cardTexts = [...page.matchAll(/class="process-node-title">([\s\S]*?)<\/span>/g)]
    .map(/** 取卡片文字并还原折行标记。 */ (match) => match[1].replace(/<br\s*\/?>/g, ''));
  const stats = page.match(/阶段线 (\d+) 条 · 修订自连 (\d+) 条 · 任务依赖线 (\d+) 条（共 (\d+) 条，未连线 (\d+) 条） · 范围外参照 (\d+) 项/);
  return {
    stageLabels, trackLabels, lines,
    cards: cardIds.map(/** 编号与文字配对。 */ (id, index) => ({ id, text: cardTexts[index] })),
    legendStage: page.includes('class="process-legend-line" aria-hidden="true"></i>阶段顺序'),
    legendRevision: page.includes('class="process-legend-line revision" aria-hidden="true"></i>修订自连'),
    legendDependency: page.includes('class="process-legend-line dependency" aria-hidden="true"></i>任务依赖'),
    legendContext: page.includes('class="process-legend-dot" aria-hidden="true"></i>范围外参照'),
    stats: stats ? { stage: Number(stats[1]), revision: Number(stats[2]), dependency: Number(stats[3]),
      total: Number(stats[4]), unconnected: Number(stats[5]), context: Number(stats[6]) } : null
  };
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

/** 三类文字块的几何框：角色道标签（左端上下居中）、计划列标签与无框节点文字（120 宽居中）。 */
function textBoxes(model) {
  const boxes = [];
  for (const track of model.tracks) {
    const midY = track.y + Math.round((track.height || 96) / 2);
    boxes.push({ kind: `track:${track.roleName}`, x: 12, y: midY - 11, width: 116, height: 22 });
  }
  for (const column of model.columns) boxes.push({ kind: `stage:${column.label}`, x: column.x - 88, y: 8, width: 176, height: 20 });
  for (const node of model.nodes) {
    const cx = typeof node.cardX === 'number' ? node.cardX : node.x;
    const cy = typeof node.cardY === 'number' ? node.cardY : node.y + 16;
    const h = String(node.cardText || '').length > 10 ? 44 : 30;
    boxes.push({ kind: `card:${node.id}`, x: cx - 60, y: cy, width: 120, height: h });
  }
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

export { RELATION_ROLES, localDayOf, noonIso, shiftDay, stepLabel, stageBridge, layoutModel, patchedProbe,
  compareRows, pageGraphNumbers, pairIds, textBoxes, overlapPairs };
