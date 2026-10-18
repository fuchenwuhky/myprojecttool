/** 核对本轮贴图专用、无图与窄窗，以及卡片仍能查看内容。 */
async (page) => {
  const checks = [];
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('http://127.0.0.1:8474/?theme=clear#documents');
  await page.reload();
  await page.locator('[data-detail="d3"]').click();
  checks.push({ name: '规则卡片仍打开正确详情', pass: await page.locator('#detail-title').innerText() === '协作约定' });
  await page.keyboard.press('Escape');
  await page.getByRole('checkbox', { name: '显示贴图' }).uncheck();
  const noArt = await page.evaluate(/** 检查整组图均隐藏，图标替代保持一致。 */ function inspect() {
    return [...document.querySelectorAll('.doc-card')].every(/** 三张卡片同样使用无图模式。 */ function visible(card) {
      return getComputedStyle(card.querySelector('.section-art')).display === 'none' && getComputedStyle(card.querySelector('.art-fallback')).display !== 'none';
    });
  });
  checks.push({ name: '关闭贴图三卡片统一回退', pass: noArt });
  await page.screenshot({ path: 'output/playwright/a-no-art.png', fullPage: true });
  await page.getByRole('checkbox', { name: '显示贴图' }).check();
  await page.getByRole('link', { name: '工作记录 1', exact: true }).click();
  await page.locator('#scenario').selectOption('empty');
  checks.push({ name: '记录空态使用专属 records', pass: (await page.locator('.empty > img').getAttribute('src')) === 'assets/images/records.png' });
  await page.screenshot({ path: 'output/playwright/a-records-empty.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:8474/?theme=clear#documents');
  checks.push({ name: '窄窗文档页无整页溢出', pass: await page.evaluate(/** 只读测量整页宽度。 */ function width() { return document.documentElement.scrollWidth <= innerWidth; }) });
  checks.push({ name: '窄窗表格局部滚动且保留列宽', pass: await page.locator('.table-wrap').evaluate(/** 读取滚动容器与表格宽度，不以整页溢出代替局部滚动。 */ function width(node) { return node.scrollWidth > node.clientWidth && node.querySelector('table').getBoundingClientRect().width >= 620; }) });
  await page.screenshot({ path: 'output/playwright/a-documents-narrow.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route('**/assets/images/*.png', /** 模拟装饰图请求失败，确认业务文字和入口仍保留。 */ function block(route) { return route.abort(); });
  await page.reload();
  checks.push({ name: '图片失败仍显示三卡片名称', pass: await page.locator('.doc-title').count() === 3 && await page.locator('[data-detail="d3"]').isVisible() });
  await page.unroute('**/assets/images/*.png');
  await page.reload();
  return { checks, failed: checks.filter(/** 将失败单独列出，不改成跳过。 */ function failed(check) { return !check.pass; }) };
}
