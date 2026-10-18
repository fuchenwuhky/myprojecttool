/** 检查跳过导航、详情焦点、素材数量和主要语义颜色；结果不等于完整无障碍认证。 */
async (page) => {
  const checks = [];
  const contrasts = [];
  // 复查失败时立即停止，避免只输出成功退出码。
  function check(value, name) { if (!value) throw new Error(name); checks.push(name); }
  await page.setViewportSize({ width:1440, height:1000 });
  await page.goto('http://127.0.0.1:8473/?theme=clear#plan');
  await page.reload();
  await page.locator('.skip').focus();
  await page.keyboard.press('Enter');
  check(await page.locator('#main').evaluate(/** 读取是否实际获得焦点。 */ (node) => node === document.activeElement), '跳过导航聚焦主内容');
  check(await page.locator('h1').textContent() === '工作计划', '跳过导航不误切总览');
  await page.getByRole('link', { name:'工作记录 1', exact:true }).click();
  await page.locator('[data-detail="r1"]').click();
  for (let index = 0; index < 5; index += 1) {
    await page.keyboard.press('Tab');
    check(await page.evaluate(/** 检查原生对话框内的焦点圈定。 */ () => document.querySelector('#detail').contains(document.activeElement)), `详情焦点 ${index + 1}`);
  }
  await page.keyboard.press('Escape');
  check(await page.locator('[data-detail="r1"]').evaluate(/** 检查关闭后的返回焦点。 */ (node) => node === document.activeElement), '关闭返回原按钮');
  for (const theme of ['clear','paper','precise']) {
    await page.locator(`[data-theme-choice="${theme}"]`).click();
    const pairs = await page.evaluate(/** 计算实际主题变量的主要文字与底色对比度。 */ function inspectContrast() {
      const style = getComputedStyle(document.body);
      /** 将六位十六进制颜色换算为相对亮度，供对比度公式使用。 */
      function luminance(hex) {
        const parts = hex.trim().slice(1).match(/.{2}/g).map(/** 对 RGB 分量做线性化。 */ function linear(part) {
          const value = parseInt(part,16) / 255;
          return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
        });
        return parts[0] * .2126 + parts[1] * .7152 + parts[2] * .0722;
      }
      return [['--ink','--paper'],['--muted','--soft'],['--warning','--warning-bg']].map(/** 返回每对变量的实际对比度。 */ function ratio(pair) {
        const [a,b] = pair.map(/** 读取当前主题变量对应的亮度。 */ function read(name) { return luminance(style.getPropertyValue(name)); });
        return { pair, ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05) };
      });
    });
    contrasts.push({ theme, pairs });
    check(pairs.every(/** 正文颜色按 4.5 比 1 检查。 */ function passes(item) { return item.ratio >= 4.5; }), `${theme} 主要文字对比度`);
  }
  await page.getByRole('button', { name:'模板与素材' }).click();
  check(await page.locator('.page-tile').count() === 12, '12 个页面入口');
  await page.locator('[data-library-tab="icons"]').click();
  check(await page.locator('.icon-tile').count() === 32, '32 个本地图标');
  return { checks, contrasts };
}
