/** 捕捉素材库各类别及状态抽屉，记录真实画面；用于人工逐类检查。 */
async (page) => {
  await page.setViewportSize({ width:1440, height:1000 });
  await page.goto('http://127.0.0.1:8473/?theme=clear#library');
  await page.reload();
  await page.evaluate(/** 等待本地字体完成后再采集页面。 */ async function ready() { await document.fonts.ready; });
  await page.screenshot({ path:'output/playwright/library-pages.png', fullPage:true });
  await page.locator('[data-library-tab="blocks"]').click();
  const groups = [['导航','navigation'],['工作','work'],['记录','records'],['文档','documents'],['输入','inputs'],['状态','states']];
  for (const [label, file] of groups) {
    await page.locator(`[data-category="${label}"]`).click();
    await page.evaluate(/** 将素材页归零，避免固定顶栏遮住内容。 */ function top() { window.scrollTo(0,0); });
    await page.screenshot({ path:`output/playwright/blocks-${file}.png`, fullPage:true });
  }
  await page.locator('[data-library-tab="assets"]').click();
  await page.screenshot({ path:'output/playwright/library-assets.png', fullPage:true });
  await page.getByRole('link', { name:'工作记录 1', exact:true }).click();
  await page.locator('#scenario').selectOption('empty');
  await page.screenshot({ path:'output/playwright/state-empty.png', fullPage:true });
  await page.locator('#scenario').selectOption('offline');
  await page.screenshot({ path:'output/playwright/state-offline.png', fullPage:true });
  await page.locator('[data-detail="r2"]').click();
  await page.screenshot({ path:'output/playwright/detail-pending.png', fullPage:true });
  return { categoryScreenshots:6, stateScreenshots:3, libraryPages:true, libraryAssets:true };
}
