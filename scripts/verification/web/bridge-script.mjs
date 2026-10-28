/**
 * C02 本地浏览器测试壳的浏览器端桥：按服务端白名单生成 `window.myprojecttool`，
 * 与 preload 同形（每个方法返回 OperationResult），并把生产页面原样注入壳标记。
 */

/** 生成一个桥方法的源码行；名称与方法名在同一处固定，页面拿不到额外方法。 */
function methodLine(name) {
  return `    ${JSON.stringify(name)}: function (params, expectedRevision) { return call(${JSON.stringify(name)}, params, expectedRevision); }`;
}

/** 生成完整桥脚本；调用失败一律返回稳定失败结果，不把网络异常抛给页面。 */
export function renderBridgeScript(names) {
  const lines = names.map(methodLine).join(",\n");
  return `/**
 * C02 本地浏览器测试壳桥：由测试壳按白名单生成，只在 127.0.0.1 的测试页里使用。
 */
(function () {
  /** 发一次受限调用并返回原始 OperationResult；HTTP 与网络异常都按 SERVICE_UNAVAILABLE 处理。 */
  async function call(method, params, expectedRevision) {
    const body = { method: method, params: params && typeof params === "object" ? params : {} };
    if (typeof expectedRevision === "number") body.expectedRevision = expectedRevision;
    try {
      const response = await fetch("/rpc", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(body), credentials: "omit", cache: "no-store"
      });
      if (!response.ok) {
        return { ok: false, error: "SERVICE_UNAVAILABLE", message: "测试壳拒绝了这次调用（HTTP " + response.status + "）。" };
      }
      return await response.json();
    } catch (error) {
      return { ok: false, error: "SERVICE_UNAVAILABLE", message: String(error && error.message ? error.message : error) };
    }
  }
  window.myprojecttool = Object.freeze({
${lines}
  });
})();
`;
}

/** 壳标记：让复核者一眼看出这是合成测试数据与本地测试壳，不冒充生产界面。 */
function badge(port) {
  const style = "position:fixed;right:12px;bottom:12px;z-index:99999;padding:6px 10px;" +
    "border:1px solid #d0d5dd;border-radius:6px;background:#fffbe6;color:#664d03;" +
    "font:12px/1.4 system-ui,sans-serif;box-shadow:0 1px 3px rgba(16,24,40,.12);pointer-events:none";
  return `<div id="web-shell-badge" style="${style}">本地浏览器测试壳 · 合成测试数据 · 仅 127.0.0.1:${port}</div>`;
}

/** 把桥脚本插到页面第一个脚本之前，并在 body 末尾加壳标记；生产文件本身不改。 */
export function injectShell(html, port) {
  const script = '<script src="/web-bridge.js"></script>\n  ';
  const head = /<script\s+src=/i;
  const withBridge = head.test(html)
    ? html.replace(head, /** 把桥脚本贴在原有首个脚本前。 */ (match) => `${script}${match}`)
    : html.replace(/<\/head>/i, `  ${script}</head>`);
  return withBridge.replace(/<\/body>/i, `${badge(port)}\n</body>`);
}
