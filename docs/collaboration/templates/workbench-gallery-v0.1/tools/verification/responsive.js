/** 验证三种窗口的 36 个页面组合，记录实际溢出与字号；仅允许表格内部滚动。 */
async (page) => {
  const result = [];
  for (const size of [{ width:1280, height:720 }, { width:900, height:700 }, { width:390, height:844 }]) {
    await page.setViewportSize(size);
    for (const theme of ['clear', 'paper', 'precise']) {
      for (const view of ['overview', 'plan', 'records', 'documents']) {
        await page.goto(`http://127.0.0.1:8473/?theme=${theme}#${view}`);
        // 读取完成布局后的页面宽度，记录内层表格滚动，避免掩盖页面溢出。
        const state = await page.evaluate(/** 读取真实页面布局与资源状态，不修改业务数据。 */ async function inspect() {
          await document.fonts.ready;
          window.scrollTo(0,0);
          return { width:innerWidth, contentWidth:document.documentElement.scrollWidth,
            titleSize:getComputedStyle(document.querySelector('h1')).fontSize };
        });
        result.push({ theme, view, ...state });
      }
      if (size.width === 390) {
        await page.goto(`http://127.0.0.1:8473/?theme=${theme}#overview`);
        await page.screenshot({ path:`output/playwright/${theme}-narrow.png`, fullPage:true });
      }
    }
  }
  await page.goto('http://127.0.0.1:8473/?theme=clear#library');
  for (const tab of ['pages','blocks','icons','assets','references']) {
    await page.locator(`[data-library-tab="${tab}"]`).click();
    // 检查素材库在窄窗口下没有推宽整页。
    const width = await page.evaluate(/** 返回整页实际宽度，检查是否被内容推宽。 */ function measure() { return document.documentElement.scrollWidth; });
    result.push({ library:tab, width:390, contentWidth:width });
  }
  // 完整结果包含失败项；调用者必须按内容判定，而不只检查命令退出码。
  const issues = result.filter(/** 比较视口与内容宽度，返回是否存在整页溢出。 */ function overflow(item) { return item.contentWidth > item.width; });
  return { measurements:result, issues };
}
