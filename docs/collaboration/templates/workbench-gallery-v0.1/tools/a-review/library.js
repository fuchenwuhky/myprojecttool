/** 快照归档后复查模板入口与全部素材能加载，避免目录缩略图引用旧位置。 */
async (page) => {
  const result = [];
  await page.goto('http://127.0.0.1:8474/?theme=clear#library');
  await page.reload();
  for (const tab of ['pages', 'assets']) {
    await page.locator(`[data-library-tab="${tab}"]`).click();
    const state = await page.evaluate(/** 等待当前所有图片，然后列出任何缺失资源。 */ async function inspect() {
      await document.fonts.ready;
      await Promise.all([...document.images].map(/** 解码完整图片；错误由后续结果保留。 */ function ready(img) { return img.decode().catch(/** 不打断其余图检查。 */ function failed() {}); }));
      return { broken: [...document.images].filter(/** 检测实际加载失败。 */ function failed(img) { return !img.naturalWidth; }).map(/** 返回可复查的资源路径。 */ function source(img) { return img.getAttribute('src'); }),
        thumbnails: document.querySelectorAll('.page-thumbnail').length, assets: document.querySelectorAll('.asset-card').length };
    });
    result.push({ tab, ...state });
  }
  await page.goto('http://127.0.0.1:8474/?theme=clear#documents');
  return result;
}
