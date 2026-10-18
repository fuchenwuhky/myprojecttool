import { children, isFunction } from './traversal.mjs';

const loops = new Set(['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement']);

/** 计算单个节点增加的分支数；遵循路线的 if、循环、catch、case、三元及短路口径。 */
function branchCost(node) {
  if (node.type === 'IfStatement' || loops.has(node.type)) return 1;
  if (node.type === 'CatchClause' || node.type === 'ConditionalExpression') return 1;
  if (node.type === 'SwitchCase' && node.test !== null) return 1;
  if (node.type === 'LogicalExpression' && ['&&', '||', '??'].includes(node.operator)) return 1;
  return 0;
}

/** 汇总当前函数的控制嵌套与分支；嵌套函数单独检查，连续 else if 保持同层。 */
function visitBody(node, depth, result) {
  if (isFunction(node)) return;
  result.complexity += branchCost(node);
  const controls = node.type === 'IfStatement' || node.type === 'SwitchStatement' || loops.has(node.type);
  const nextDepth = controls ? depth + 1 : depth;
  result.depth = Math.max(result.depth, nextDepth);
  for (const child of children(node)) {
    const chainedIf = node.type === 'IfStatement' && child === node.alternate && child.type === 'IfStatement';
    visitBody(child, chainedIf ? depth : nextDepth, result);
  }
}

/** 根据保留的令牌位置统计函数体实际代码行；排除空行和纯注释行。 */
function effectiveLines(body, tokens, source) {
  const occupied = new Set();
  const lines = source.split(/\r?\n/);
  for (const token of tokens) {
    if (typeof token.type === 'string' || token.type.label === 'eof') continue;
    if (token.end <= body.start || token.start >= body.end) continue;
    const first = Math.max(body.loc.start.line, token.loc.start.line);
    const last = Math.min(body.loc.end.line, token.loc.end.line);
    for (let line = first; line <= last; line += 1) {
      if (lines[line - 1].trim()) occupied.add(line);
    }
  }
  return occupied.size;
}

/** 从单个函数体得到有效行、嵌套、分支和参数数；说明准确性仍须人工复核。 */
export function measureFunction(node, tokens, source) {
  const result = { complexity: 1, depth: 0, parameters: node.params.length };
  visitBody(node.body, 0, result);
  return { ...result, lines: effectiveLines(node.body, tokens, source) };
}
