import { parse } from '@babel/parser';
import { extname } from 'node:path';
import { walk, isFunction } from './ast/traversal.mjs';
import { measureFunction } from './ast/metrics.mjs';
import { hasDescription } from './ast/comments.mjs';

/** 将确定函数的数字指标按批准限制转成错误或目标提醒；不输出源代码。 */
export function checkMetrics(metrics, location, policy) {
  const issues = [];
  const limits = { lines: policy.maxFunctionLines, depth: policy.maxDepth,
    complexity: policy.maxComplexity, parameters: policy.maxParameters };
  for (const [name, limit] of Object.entries(limits)) {
    if (metrics[name] > limit) issues.push({ ...location, rule: `function-${name}`, actual: metrics[name], limit });
  }
  return issues;
}

/** 用固定 Babel 解析 TS、TSX 和 JavaScript；任何语法错误直接失败，不降级正则统计。 */
export function inspectJavaScript(file, source, policy) {
  const extension = extname(file);
  const plugins = [];
  if (['.ts', '.tsx'].includes(extension)) plugins.push('typescript');
  if (['.jsx', '.tsx'].includes(extension)) plugins.push('jsx');
  let ast;
  try {
    ast = parse(source, { sourceType: 'unambiguous', plugins, tokens: true, attachComment: true });
  } catch {
    return { functions: 0, issues: [{ file, rule: 'syntax' }], warnings: [] };
  }
  const result = { functions: 0, issues: [], warnings: [] };
  walk(ast.program, /** 检查每个实现及回调，只留位置、规则和数值。 */ (node) => {
    if (!isFunction(node)) return;
    result.functions += 1;
    const location = { file, line: node.loc.start.line };
    const metrics = measureFunction(node, ast.tokens, source);
    result.issues.push(...checkMetrics(metrics, location, policy));
    if (!hasDescription(node, ast.comments, source)) result.issues.push({ ...location, rule: 'description' });
    if (metrics.lines > policy.targetFunctionLines) result.warnings.push({ ...location, rule: 'function-target', actual: metrics.lines });
  });
  return result;
}
