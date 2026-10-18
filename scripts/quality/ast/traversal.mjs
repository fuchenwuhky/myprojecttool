const functions = new Set([
  'FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression',
  'ClassMethod', 'ClassPrivateMethod', 'ObjectMethod'
]);

/** 识别包含实现的函数、构造方法、访问器和回调；类型签名不算可执行函数。 */
export function isFunction(node) {
  return functions.has(node.type) && Boolean(node.body);
}

/** 返回语法节点的直属子节点；位置、注释和令牌元信息不作为业务语法遍历。 */
export function children(node) {
  const result = [];
  for (const [key, value] of Object.entries(node)) {
    if (['loc', 'tokens', 'comments', 'leadingComments', 'trailingComments', 'innerComments'].includes(key)) continue;
    const entries = Array.isArray(value) ? value : [value];
    for (const entry of entries) {
      if (entry && typeof entry.type === 'string') result.push(entry);
    }
  }
  return result;
}

/** 深度遍历语法树并调用受信检查回调；不执行被检查文件中的任何代码。 */
export function walk(node, visit) {
  visit(node);
  for (const child of children(node)) walk(child, visit);
}
