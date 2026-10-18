/**
 * @file loader.mjs
 * @description ESM 测试加载器：将 TypeScript 规范要求的 .js 扩展名解析至对应的 .ts 源码文件。
 */

/**
 * 自定义 ESM 解析钩子。
 * @param {string} specifier 导入模块标识
 * @param {object} context 解析上下文
 * @param {function} nextResolve 下一级默认解析器
 * @returns {object} 解析结果
 */
export function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('.js') && (specifier.startsWith('./') || specifier.startsWith('../'))) {
    try {
      return nextResolve(specifier.slice(0, -3) + '.ts', context);
    } catch {
      // 忽略找不到 .ts 的异常，交由默认解析器处理
    }
  }
  return nextResolve(specifier, context);
}
