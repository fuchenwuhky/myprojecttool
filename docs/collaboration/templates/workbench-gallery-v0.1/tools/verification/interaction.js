/** 验证本地预览的筛选、详情、历史版本、贴图开关和区块入口；失败立即报错。 */
async (page) => {
  const passed = [];
  // 断言只接受真实观察值；任一失败阻止产生成功结果。
  function check(value, name) { if (!value) throw new Error(name); passed.push(name); }
  await page.goto('http://127.0.0.1:8473/?theme=clear#records');
  await page.reload();
  check(await page.locator('#record-body tr').count() === 5, '全部 5 条记录');
  await page.locator('[data-record-tab="pending"]').click();
  check(await page.locator('#record-body tr').count() === 1, '待确认筛选 1 条');
  await page.locator('#record-search').fill('不存在');
  check(await page.locator('#no-results').isVisible(), '无结果提示');
  await page.locator('[data-clear-search]').click();
  check(await page.locator('#record-body tr').count() === 1, '清空保留待确认筛选');
  await page.locator('[data-detail="r2"]').click();
  check(await page.locator('#detail').isVisible(), '待确认详情可打开');
  await page.getByRole('button', { name: '确认关联', exact: true }).click();
  check((await page.locator('#toast').textContent()).includes('没有保存真实关联'), '确认动作说明未连接后台');
  await page.keyboard.press('Escape');
  check(!await page.locator('#detail').isVisible(), 'Escape 关闭详情');
  await page.locator('#scenario').selectOption('empty');
  check(await page.getByRole('heading', { name: '还没有工作记录' }).isVisible(), '空状态');
  await page.locator('#scenario').selectOption('offline');
  check(await page.getByText('现在显示上次保存的记录，进度可能还没更新。').isVisible(), '离线保留旧记录说明');
  await page.locator('[data-reset-scenario]').click();
  await page.getByRole('link', { name: '文档与证明', exact: true }).click();
  await page.locator('[data-detail="d1"]').click();
  await page.locator('[data-version="v0.1"]').click();
  check(await page.getByText('历史内容只读，不覆盖当前版本。').isVisible(), '历史版本只读');
  await page.keyboard.press('Escape');
  await page.locator('#art-toggle').uncheck();
  check(await page.locator('.art-fallback').first().isVisible(), '关闭贴图保留图标');
  await page.getByRole('link', { name: '工作计划', exact: true }).click();
  await page.locator('[data-detail="t1"]').first().click();
  await page.getByRole('button', { name: '查看开发证明' }).click();
  check(await page.locator('#detail-title').textContent() === '安装检查结果', '详情内跳转更新标题');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '模板与素材' }).click();
  await page.locator('[data-library-tab="blocks"]').click();
  check(await page.locator('.block-card').count() === 24, '24 个区块');
  await page.locator('[data-category="状态"]').click();
  check(await page.locator('.block-card').count() === 4, '状态分类 4 个');
  await page.locator('[data-block="empty"]').click();
  check((await page.locator('.code-sample').textContent()).includes('mini-empty'), '区块代码按文本展示');
  return { passed };
}
