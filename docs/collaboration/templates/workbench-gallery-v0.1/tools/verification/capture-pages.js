/** 用独立浏览器采集 3×4 页面与 5 组素材页；返回布局和资源结果，不访问业务后台。 */
async (page) => {
  const result = [];
  const errors = [];
  // 只记录本预览的脚本异常，方便识别截图之外的失败。
  page.on('pageerror', /** 收集页面脚本异常，供复查结果判断。 */ function collectError(error) { errors.push(error.message); });
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const theme of ['clear', 'paper', 'precise']) {
    for (const view of ['overview', 'plan', 'records', 'documents']) {
      await page.goto(`http://127.0.0.1:8473/?theme=${theme}#${view}`);
      // 字体完成加载后再截图，避免把系统回退字体当最终结果。
      await page.evaluate(/** 等待本地字体可用并将页面滚动归零。 */ async function ready() { await document.fonts.ready; window.scrollTo(0, 0); });
      await page.screenshot({ path: `output/playwright/${theme}-${view}.png`, fullPage: true });
      // 检查真实图片加载、页面宽度与标题；表格自身滚动允许存在。
      const state = await page.evaluate(/** 读取真实页面布局与资源状态，不修改业务数据。 */ function inspect() {
        const broken = [...document.images].filter(/** 检查图片是否加载完成且具有有效尺寸。 */ function failed(img) { return !img.complete || img.naturalWidth === 0; });
        return { title: document.title, width: innerWidth, contentWidth: document.documentElement.scrollWidth,
          broken: broken.map(/** 返回图片的相对资源地址，用于定位失败。 */ function source(img) { return img.getAttribute('src'); }) };
      });
      result.push({ theme, view, ...state });
    }
  }
  await page.goto('http://127.0.0.1:8473/?theme=clear#library');
  for (const tab of ['pages', 'blocks', 'icons', 'assets', 'references']) {
    await page.locator(`[data-library-tab="${tab}"]`).click();
    // 归零滚动后记录完整素材目录；大页面截图只用于审阅。
    await page.evaluate(/** 将页面滚动归零，避免截图中固定区域错位。 */ function top() { window.scrollTo(0, 0); });
    await page.screenshot({ path: `output/playwright/library-${tab}.png`, fullPage: true });
  }
  return { pages: result, errors, libraryScreenshots: 5 };
}
