/** 采集修订后的真实模板画面和加载情况；不访问后台或真实项目资料。 */
async (page) => {
  const pages = [];
  const errors = [];
  page.on('pageerror', /** 收集脚本错误供本轮复查，不隐藏失败。 */ function collect(error) { errors.push(error.message); });
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const theme of ['clear', 'paper', 'precise']) {
    for (const view of ['overview', 'plan', 'records', 'documents']) {
      await page.goto(`http://127.0.0.1:8474/?theme=${theme}#${view}`);
      await page.evaluate(/** 字体就绪且图片解码完成后再记录实际画面。 */ async function ready() {
        await document.fonts.ready;
        await Promise.all([...document.images].map(/** 等待每张图片解码；失败由下方检查记录。 */ function decode(img) { return img.decode().catch(/** 保留失败图供检查，不影响其余资源。 */ function failed() {}); }));
      });
      await page.screenshot({ path: `output/playwright/a-${theme}-${view}.png`, fullPage: true });
      const state = await page.evaluate(/** 读取最终布局、图片地址与故障，不修改内容。 */ function inspect() {
        return { title: document.title, overflow: document.documentElement.scrollWidth > innerWidth,
          broken: [...document.images].filter(/** 找出未解码的实际图片。 */ function broken(img) { return !img.complete || !img.naturalWidth; }).map(/** 返回相对路径以便定位。 */ function path(img) { return img.getAttribute('src'); }),
          art: [...document.querySelectorAll('#main img.section-art')].map(/** 记录业务样例中的贴图消费，不含素材库。 */ function path(img) { return img.getAttribute('src'); }) };
      });
      pages.push({ theme, view, ...state });
    }
  }
  await page.goto('http://127.0.0.1:8474/?theme=clear#library');
  await page.getByRole('button', { name: '贴图与字体', exact: true }).click();
  await page.evaluate(/** 等待素材图片后记录完整展示页。 */ async function ready() {
    await Promise.all([...document.images].map(/** 解码本地图片，失败交由数量检查。 */ function decode(img) { return img.decode().catch(/** 允许后续检查列出坏图。 */ function failed() {}); }));
  });
  await page.screenshot({ path: 'output/playwright/a-assets.png', fullPage: true });
  // 素材网格局部截图不包含浮动评审条，避免截图自动滚动后条带遮住第一行。
  await page.locator('.asset-grid').screenshot({ path: 'output/playwright/a-assets-grid.png', style: '.review-bar { visibility: hidden }' });
  return { pages, errors, assets: await page.locator('.asset-card').count() };
}
