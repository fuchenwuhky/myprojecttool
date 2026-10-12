/** 检查函数前紧邻且非空的说明；不把不相邻的其他函数说明当作本函数说明。 */
export function hasDescription(node, comments, source) {
  for (let index = comments.length - 1; index >= 0; index -= 1) {
    const comment = comments[index];
    if (comment.end > node.start) continue;
    if (node.loc.start.line - comment.loc.end.line > 2) return false;
    const gap = source.slice(comment.end, node.start);
    return /^\s*(?:export\s+(?:default\s+)?)?$/.test(gap) && comment.value.replace(/[\s*#]/g, '').length >= 4;
  }
  return false;
}
