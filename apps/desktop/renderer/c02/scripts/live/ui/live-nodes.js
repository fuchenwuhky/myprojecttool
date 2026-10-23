/**
 * C02 节点版式：节点坐标与连线，供页面注入真实节点时使用。
 */

/** 节点坐标：沿用草案的折线轨道分布，最多 5 个循环使用。 */
function c02NodePos(index) {
  var layout = [[180, 60], [420, 320], [700, 140], [900, 400], [1120, 200]];
  var spot = layout[index % layout.length];
  return { x: spot[0], y: spot[1], cardX: spot[0], cardY: spot[1] + 22 };
}

/** 按节点顺序生成连线，保证折线图有主干可见。 */
function c02NodeLines(nodes) {
  var lines = [];
  for (var i = 1; i < nodes.length; i += 1) {
    var from = nodes[i - 1].graphPos;
    var to = nodes[i].graphPos;
    var kinds = ['solid', 'future', 'branch'];
    lines.push({ type: kinds[(i - 1) % kinds.length], points: from.x + ',' + from.y + ' ' + to.x + ',' + to.y, label: '' });
  }
  return lines;
}
