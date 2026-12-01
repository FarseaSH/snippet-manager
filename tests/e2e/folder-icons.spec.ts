import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const pagesMode = () => Boolean(test.info().config.metadata.pagesSource);
const row = (page: Page, folder: string) => page.locator(`[data-folder-path="${folder}"]`);
const popup = (page: Page) => page.locator('.folder-icon-popover');
async function stored(page: Page, folder: string) {
  return page.evaluate(folder => new Promise<unknown>(resolve => {
    const request = indexedDB.open('snippet-manager-folder-appearance', 1);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('folders');
      const read = tx.objectStore('folders').getAll();
      read.onsuccess = () => resolve(read.result.find(item => item.path === folder)?.value);
      tx.oncomplete = () => db.close();
    };
    request.onerror = () => resolve(undefined);
  }), folder);
}

test('Logo 下方打开非模态面板，图标颜色立即同步到列表并持久化，恢复默认不改源配置', async ({ page }) => {
  test.skip(pagesMode(), '普通模式用例');
  await page.goto('folder/git');
  const trigger = row(page, 'git').locator('.folder-icon-trigger');
  const originalUrl = page.url();
  await trigger.click();
  await expect(popup(page)).toBeVisible();
  expect((await popup(page).boundingBox())!.y).toBeCloseTo((await trigger.boundingBox())!.y + (await trigger.boundingBox())!.height + 8, 0);
  await expect(page).toHaveURL(originalUrl);
  await expect(page.getByRole('textbox', { name: '搜索代码片段' })).toBeVisible();
  await popup(page).getByRole('button', { name: '选择图标：书本', exact: true }).click();
  await popup(page).getByRole('button', { name: '颜色：蓝色', exact: true }).click();
  await expect(trigger.locator('[data-folder-custom-icon="book-open"]')).toHaveCSS('color', 'rgb(37, 99, 235)');
  await page.screenshot({ path: 'test-results/folder-icons-desktop.png' });
  await expect(page.locator('.snippet-folder [data-folder-custom-icon="book-open"]')).toHaveCount(2);
  expect((await popup(page).locator('.folder-icon-colors').boundingBox())!.y).toBeGreaterThan((await popup(page).locator('.folder-icon-grid').boundingBox())!.y);
  await expect.poll(() => stored(page, 'git')).toEqual({ type: 'icon', name: 'book-open', color: '#2563eb' });
  await page.reload();
  await expect(trigger.locator('[data-folder-custom-icon="book-open"]')).toHaveCSS('color', 'rgb(37, 99, 235)');
  await trigger.click();
  await popup(page).getByRole('tab', { name: 'Emoji', exact: true }).click();
  await expect(trigger.locator('[data-folder-custom-icon="book-open"]')).toBeVisible();
  await popup(page).getByLabel('自定义 Emoji', { exact: true }).fill('👨‍👩‍👧‍👦');
  await popup(page).getByRole('button', { name: '使用', exact: true }).click();
  await expect(trigger.locator('[data-folder-emoji]')).toHaveText('👨‍👩‍👧‍👦');
  await expect(popup(page).locator('.folder-icon-colors')).toHaveCount(0);
  await popup(page).getByRole('tab', { name: '代码语言', exact: true }).click();
  await popup(page).getByLabel('搜索图标', { exact: true }).fill('Python');
  await popup(page).getByRole('button', { name: '代码语言：Python', exact: true }).click();
  await expect(trigger.locator('[data-language-icon]')).toHaveAttribute('data-language-icon', 'python');
  await popup(page).getByLabel('搜索图标', { exact: true }).fill('Java');
  await popup(page).getByRole('button', { name: '代码语言：Java', exact: true }).click();
  const javaLogo = trigger.locator('[data-language-icon="java"]');
  await expect(javaLogo).toHaveAttribute('viewBox', '0 0 128 128');
  await expect(javaLogo).toHaveCSS('fill', 'rgb(234, 45, 46)');
  await trigger.hover();
  await expect(javaLogo).toHaveCSS('fill', 'rgb(63, 63, 70)');
  await popup(page).getByLabel('搜索图标', { exact: true }).hover();
  await expect(javaLogo).toHaveCSS('fill', 'rgb(234, 45, 46)');
  await expect.poll(() => stored(page, 'git')).toEqual({ type: 'language', language: 'java' });
  for (const [name, language, paint] of [['C#', 'csharp', 'fill'], ['PowerShell', 'powershell', 'fill'], ['SQL', 'sql', 'stroke']]) {
    await popup(page).getByLabel('搜索图标', { exact: true }).fill(name);
    await popup(page).getByRole('button', { name: `代码语言：${name}`, exact: true }).click();
    const logo = trigger.locator(`[data-language-icon="${language}"]`);
    await expect(logo).toBeVisible();
    await expect.poll(() => stored(page, 'git')).toEqual({ type: 'language', language });
    await trigger.hover();
    await expect(logo).toHaveCSS(paint, 'rgb(63, 63, 70)');
    await popup(page).getByLabel('搜索图标', { exact: true }).hover();
    await expect(logo).not.toHaveCSS(paint, 'rgb(63, 63, 70)');
  }
  await popup(page).getByRole('button', { name: '恢复默认', exact: true }).click();
  await expect(trigger.locator('[data-folder-icon="default"]')).toBeVisible();
  await expect.poll(() => stored(page, 'git')).toBeUndefined();
  await page.keyboard.press('Escape');
  await expect(popup(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('选择面板可再次点击关闭，点击外部继续导航；父目录覆盖不影响子目录，Esc 不退出代码全屏', async ({ page }) => {
  test.skip(pagesMode(), '普通模式用例');
  await page.goto('snippet/python/http/requests');
  await page.getByRole('button', { name: '展开代码', exact: true }).click();
  const python = row(page, 'python');
  const trigger = python.locator('.folder-icon-trigger');
  await trigger.click();
  await expect(popup(page)).toBeVisible();
  await expect(python.locator('.tree-toggle')).toHaveAttribute('aria-expanded', 'true');
  await trigger.click();
  await expect(popup(page)).toHaveCount(0);
  await trigger.click();
  await popup(page).getByRole('tab', { name: '图标', exact: true }).click();
  await popup(page).getByRole('button', { name: '选择图标：星标', exact: true }).click();
  await expect(row(page, 'python/files').locator('[data-language-icon]')).toHaveAttribute('data-language-icon', 'python');
  await popup(page).getByRole('button', { name: '恢复默认', exact: true }).click();
  await expect(trigger.locator('[data-language-icon]')).toHaveAttribute('data-language-icon', 'python');
  await page.keyboard.press('Escape');
  await expect(popup(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '恢复正文', exact: true })).toBeVisible();
  await trigger.click();
  await page.getByRole('navigation', { name: '活动栏', exact: true }).getByRole('button', { name: '全部片段', exact: true }).click();
  await expect(popup(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/folder$/);
});

test('小屏面板不越界，搜索、Emoji 校验与键盘切换可用', async ({ page }) => {
  test.skip(pagesMode(), '普通模式用例');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('folder/git');
  const trigger = row(page, 'git').locator('.folder-icon-trigger');
  await trigger.click();
  await popup(page).getByRole('tab', { name: '图标', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(popup(page).getByRole('tab', { name: 'Emoji', exact: true })).toHaveAttribute('aria-selected', 'true');
  await popup(page).getByLabel('自定义 Emoji', { exact: true }).fill('hello');
  await expect(popup(page).getByRole('button', { name: '使用', exact: true })).toBeDisabled();
  await popup(page).getByLabel('搜索图标', { exact: true }).fill('火箭');
  await popup(page).getByRole('button', { name: 'Emoji：火箭', exact: true }).click();
  await expect(trigger.locator('[data-folder-emoji]')).toHaveText('🚀');
  await page.screenshot({ path: 'test-results/folder-icons-mobile.png' });
  await page.setViewportSize({ width: 390, height: 480 });
  const bounds = (await popup(page).boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(8);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(382);
  expect(bounds.y).toBeGreaterThanOrEqual(8);
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(472);
  await popup(page).getByRole('button', { name: '关闭图标选择' }).click();
  await expect(trigger).toBeFocused();
});

test('本地存储不可用时仍可选择图标，不阻塞内容库', async ({ page }) => {
  test.skip(pagesMode(), '普通模式用例');
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => Object.defineProperty(indexedDB, 'open', { value: () => { throw new Error('storage unavailable'); } }));
  await page.goto('folder/git');
  const trigger = row(page, 'git').locator('.folder-icon-trigger');
  await trigger.click();
  await popup(page).getByRole('button', { name: '选择图标：火箭', exact: true }).click();
  await expect(trigger.locator('[data-folder-custom-icon="rocket"]')).toBeVisible();
  await expect(page.locator('.snippet-item')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('多代码源同名目录隔离保存，代码源根节点可设置并恢复数据库图标', async ({ page, baseURL }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  const snippets = [{ path: 'python/sample.md', markdown: await fs.readFile(path.resolve('tests/fixtures/library/python/files/read-json.md'), 'utf8') }];
  await page.addInitScript(({ scope, url }) => localStorage.setItem(`snippet-manager:sources:${scope}`, JSON.stringify([{ id: 'other', kind: 'network', url, name: '另一个源' }])), { scope: new URL(baseURL!).pathname, url: new URL('other/version.json', baseURL).href });
  for (const source of ['source', 'other']) {
    await page.route(`**/${source}/version.json`, route => route.fulfill({ json: { schemaVersion: 1, name: source, version: 'icons-test', bundle: 'bundle.json' } }));
    await page.route(`**/${source}/bundle.json`, route => route.fulfill({ json: { version: 'icons-test', snippets, assets: {} } }));
  }
  await page.goto('?folder=published%2Fpython');
  const target = row(page, 'published/python').locator('.folder-icon-trigger');
  await target.click();
  await popup(page).getByRole('tab', { name: 'Emoji', exact: true }).click();
  await popup(page).getByRole('button', { name: 'Emoji：火箭', exact: true }).click();
  await popup(page).getByRole('button', { name: '关闭图标选择' }).click();
  await expect(row(page, 'other').locator('[data-source-icon]')).toBeVisible();
  await row(page, 'other').locator('.tree-toggle').click();
  await expect(row(page, 'other/python').locator('[data-folder-icon="default"]')).toBeVisible();
  await expect(row(page, 'other/python').locator('[data-folder-emoji]')).toHaveCount(0);
  await row(page, 'published').locator('.folder-icon-trigger').click();
  await popup(page).getByRole('button', { name: '选择图标：星标', exact: true }).click();
  await expect(row(page, 'published').locator('[data-folder-custom-icon="star"]')).toBeVisible();
  await popup(page).getByRole('button', { name: '恢复默认', exact: true }).click();
  await expect(row(page, 'published').locator('[data-source-icon]')).toBeVisible();
});
