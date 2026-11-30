import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const pagesMode = () => Boolean(test.info().config.metadata.pagesSource);
const folderRoute = () => pagesMode() ? '?folder=published%2Fpython' : 'folder/python';
const snippetRoute = () => pagesMode() ? '?snippet=published%2Fpython%2Fhttp%2Frequests.md' : 'snippet/python/http/requests';

test.beforeEach(async ({ page }) => {
  if (!pagesMode()) return;
  const snippets = await Promise.all(['python/http/requests.md', 'python/files/read-json.md', 'python/files/json/format.md'].map(async file => ({ path: file, markdown: await fs.readFile(path.resolve('tests/fixtures/library', file), 'utf8') })));
  await page.route('**/source/version.json', route => route.fulfill({ json: { schemaVersion: 1, name: '已发布片段', version: 'settings-test', bundle: 'bundle.json' } }));
  await page.route('**/source/bundle.json', route => route.fulfill({ json: { version: 'settings-test', snippets, assets: {} } }));
});

test('桌面设置保留代码 Tab、编辑器和查找状态，Esc 只关闭设置并恢复焦点', async ({ page }) => {
  await page.goto(snippetRoute());
  await page.getByRole('tab', { name: 'POST Request', exact: true }).click();
  const editor = page.locator('.code-view:not(.is-inactive) .cm-editor');
  await expect(editor).toBeVisible();
  await editor.evaluate(node => node.setAttribute('data-preserved-settings-editor', 'true'));
  await page.getByRole('button', { name: '展开代码', exact: true }).click();
  await editor.locator('.cm-content').click();
  await page.keyboard.press('Control+f');
  await editor.locator('.cm-search input[name="search"]').fill('json');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  await expect(modal).toBeVisible();
  await expect(modal).toHaveCSS('width', '840px');
  await expect(page).toHaveURL(/\/settings$/);
  await page.keyboard.press('Control+Shift+F');
  await page.keyboard.press('/');
  await expect(modal.getByRole('button', { name: '关闭设置' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  expect(await modal.evaluate(node => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(page.getByRole('button', { name: '恢复正文', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'POST Request', exact: true, includeHidden: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-preserved-settings-editor]')).toHaveCount(1);
  await expect(editor.locator('.cm-search input[name="search"]')).toHaveValue('json');
  await expect(page.getByRole('button', { name: '设置', exact: true })).toBeFocused();
  await page.screenshot({ path: `test-results/settings-closed-${pagesMode() ? 'pages' : 'local'}.png` });
});

test('设置支持返回、前进、遮罩关闭和直接访问，保留原搜索范围', async ({ page }) => {
  await page.goto(folderRoute());
  await expect(page.locator('.snippet-item')).toHaveCount(3);
  const originalUrl = page.url();
  await page.getByLabel('搜索代码片段').fill('json');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  await expect(modal).toBeVisible();
  await page.goBack();
  await expect(modal).toHaveCount(0);
  await expect(page).toHaveURL(originalUrl);
  await expect(page.getByLabel('搜索代码片段')).toHaveValue('json');
  await page.goForward();
  await expect(modal).toBeVisible();
  await expect(modal).toHaveCSS('opacity', '1');
  await page.screenshot({ path: `test-results/settings-desktop-${pagesMode() ? 'pages' : 'local'}.png` });
  await page.mouse.click(8, 8);
  await expect(modal).toHaveCount(0);
  await expect(page).toHaveURL(originalUrl);
  await page.goto('settings');
  await page.reload();
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: '关闭设置' }).click();
  await expect(page).toHaveURL(test.info().project.use.baseURL!);
});

test('小屏和矮屏设置铺满窗口，调整尺寸保留表单草稿，刷新可关闭回原目录', async ({ page }) => {
  if (pagesMode()) await page.addInitScript(scope => {
    localStorage.setItem(`snippet-manager:sources:${scope}`, JSON.stringify(Array.from({ length: 12 }, (_, index) => ({ id: `local-${index}`, kind: 'local', name: `测试目录 ${index + 1}` }))));
  }, new URL(test.info().project.use.baseURL!).pathname);
  await page.goto(folderRoute());
  await expect(page.locator('.snippet-item')).toHaveCount(3);
  const originalUrl = page.url();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  await expect(modal).toBeVisible();
  await modal.evaluate(node => node.setAttribute('data-preserved-settings-dialog', 'true'));
  if (pagesMode()) {
    const body = modal.locator('.settings-dialog-body');
    await expect(modal).toHaveCSS('opacity', '1');
    expect(await body.evaluate(node => node.scrollHeight > node.clientHeight)).toBe(true);
    const headerTop = (await modal.locator('header').boundingBox())!.y;
    await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
    expect((await modal.locator('header').boundingBox())!.y).toBeCloseTo(headerTop, 0);
    await expect(modal.getByRole('button', { name: '关闭设置' })).toBeInViewport();
    await body.evaluate(node => { node.scrollTop = 0; });
  }
  if (pagesMode()) await modal.getByLabel('网络源清单地址').fill('https://example.com/draft/version.json');
  for (const viewport of [{ width: 390, height: 844 }, { width: 900, height: 500 }]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => modal.boundingBox()).toEqual({ x: 0, y: 0, ...viewport });
    await expect(modal).toHaveCSS('border-radius', '0px');
    expect(await modal.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `test-results/settings-mobile-${pagesMode() ? 'pages' : 'local'}.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(modal).toHaveAttribute('data-preserved-settings-dialog', 'true');
  if (pagesMode()) await expect(modal.getByLabel('网络源清单地址')).toHaveValue('https://example.com/draft/version.json');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(modal).toHaveCSS('animation-name', 'none');
  expect(await modal.evaluate(node => getComputedStyle(node, '::backdrop').animationName)).toBe('none');
  await page.reload();
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: '关闭设置' }).click();
  await expect(page).toHaveURL(originalUrl);
  await expect(page.locator('.snippet-item')).toHaveCount(3);
});

test('代码源加号定位添加入口，网络源可添加、重命名、刷新和移除', async ({ page }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  await page.route('**/extra-source/version.json', route => route.fulfill({ json: { schemaVersion: 1, name: '额外来源', version: 'extra', bundle: 'bundle.json' } }));
  await page.route('**/extra-source/bundle.json', route => route.fulfill({ json: { version: 'extra', snippets: [], assets: {} } }));
  await page.goto(folderRoute());
  await page.getByRole('button', { name: '添加代码源', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  await expect(modal.getByRole('button', { name: '选择本地文件夹' })).toBeFocused();
  await modal.getByLabel('网络源清单地址').fill(new URL('extra-source/version.json', test.info().project.use.baseURL).href);
  await modal.getByRole('button', { name: '添加网络源' }).click();
  const source = modal.locator('li').filter({ has: page.getByRole('textbox', { name: '代码源名称：额外来源', exact: true }) });
  await expect(source).toBeVisible();
  await source.getByRole('textbox').fill('重命名来源');
  await source.getByRole('textbox').blur();
  await expect(source).toHaveCount(0);
  const renamed = modal.locator('li').filter({ has: page.getByRole('textbox', { name: '代码源名称：重命名来源', exact: true }) });
  await renamed.getByRole('button', { name: '刷新', exact: true }).click();
  await expect(renamed.getByRole('button', { name: '刷新', exact: true })).toBeEnabled();
  await renamed.getByRole('button', { name: '移除', exact: true }).click();
  await expect(renamed).toHaveCount(0);
  await modal.getByRole('button', { name: '关闭设置' }).click();
  await expect(page.locator('.snippet-item')).toHaveCount(3);
});

test('设置弹窗保留本地文件夹导入和移除功能', async ({ page }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  await page.addInitScript(() => Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true }));
  await page.goto(folderRoute());
  await page.getByRole('button', { name: '添加代码源', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  await modal.locator('input[type="file"]').setInputFiles(path.resolve('tests/fixtures/library/python'));
  const local = modal.locator('li').filter({ has: page.getByRole('textbox', { name: '代码源名称：python', exact: true }) });
  await expect(local.getByText('本地 · 3 个片段', { exact: true })).toBeVisible();
  await local.getByRole('button', { name: '移除', exact: true }).click();
  await expect(local).toHaveCount(0);
  await modal.getByRole('button', { name: '关闭设置' }).click();
  await expect(page.locator('.snippet-item')).toHaveCount(3);
});
