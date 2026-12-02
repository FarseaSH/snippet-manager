import { test, expect } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const pagesMode = () => Boolean(test.info().config.metadata.pagesSource);
const folderRoute = () => pagesMode() ? '?folder=published%2Fpython' : 'folder/python';
const snippetRoute = () => pagesMode() ? '?snippet=published%2Fpython%2Fhttp%2Frequests.md' : 'snippet/python/http/requests';

test('多代码源正文支持扩大全屏，设置弹窗保留范围，活动栏导航后恢复分栏', async ({ page }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  await page.goto(snippetRoute());
  const expand = page.locator('.code-expand');
  await page.keyboard.down('Control');
  await expand.click();
  await page.keyboard.up('Control');
  await expect(page.locator('.app-body')).toHaveClass(/is-expanded-fullscreen/);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '设置', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.app-body')).toHaveClass(/is-expanded-fullscreen/);
  await page.getByRole('button', { name: '全部片段', exact: true }).first().click();
  await expect(page.locator('.app-body')).not.toHaveClass(/is-expanded-fullscreen/);
  await expect(page.locator('.sidebar')).toBeVisible();
});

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
  await expect(modal).toHaveCSS('width', '680px');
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
  if (pagesMode()) {
    await modal.getByRole('button', { name: '添加代码源', exact: true }).click();
    await modal.getByRole('tab', { name: '网络', exact: true }).click();
    await modal.getByLabel('网络源清单地址').fill('https://example.com/draft/version.json');
  }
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
  await expect(modal.getByRole('textbox', { name: '本地文件夹', exact: true })).toBeFocused();
  await modal.getByRole('tab', { name: '网络', exact: true }).click();
  await modal.getByLabel('网络源清单地址').fill(new URL('extra-source/version.json', test.info().project.use.baseURL).href);
  await modal.getByRole('button', { name: '添加', exact: true }).click();
  const source = modal.locator('li').filter({ has: page.getByRole('textbox', { name: '代码源名称：额外来源', exact: true }) });
  await expect(source).toBeVisible();
  await expect(source.locator('.source-address')).toHaveAttribute('title', new URL('extra-source/version.json', test.info().project.use.baseURL).href);
  await expect(modal.getByRole('button', { name: '添加代码源', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await source.getByRole('button', { name: '隐藏代码源', exact: true }).click();
  await expect(page.locator('.folder-row[data-folder-path^="web-"]')).toHaveCount(0);
  await source.getByRole('button', { name: '显示代码源', exact: true }).click();
  await expect(page.locator('.folder-row[data-folder-path^="web-"]')).toHaveCount(1);
  await source.getByRole('textbox').fill('重命名来源');
  await source.getByRole('textbox').blur();
  await expect(source).toHaveCount(0);
  const renamed = modal.locator('li').filter({ has: page.getByRole('textbox', { name: '代码源名称：重命名来源', exact: true }) });
  await expect(renamed.locator('.source-address')).toHaveAttribute('title', new URL('extra-source/version.json', test.info().project.use.baseURL).href);
  await renamed.getByRole('button', { name: '刷新', exact: true }).click();
  await expect(renamed.getByRole('button', { name: '刷新', exact: true })).toBeEnabled();
  await renamed.getByRole('button', { name: '移除', exact: true }).click();
  await expect(renamed).toHaveCount(0);
  await modal.getByRole('button', { name: '关闭设置' }).click();
  await expect(page.locator('.snippet-item')).toHaveCount(3);
});

test('眼睛按钮在刷新右侧切换代码源树可见性，设置保留入口并在重启后恢复', async ({ page }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  await page.goto(snippetRoute());
  await expect(page.getByRole('tab', { name: 'GET Request', exact: true })).toBeVisible();
  const originalUrl = page.url();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  const source = modal.locator('li').filter({ has: page.getByRole('textbox', { name: '代码源名称：已发布片段', exact: true }) });
  await expect(source).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(source.locator('.source-address')).toHaveCSS('text-overflow', 'ellipsis');
  expect(await source.locator('.source-address').evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
  expect(await modal.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(source.locator('.source-settings-actions button')).toHaveCount(2);
  await expect(source.locator('.source-settings-actions button').nth(0)).toHaveAttribute('aria-label', '刷新');
  const eye = source.getByRole('button', { name: '隐藏代码源', exact: true });
  await expect(eye).toHaveAttribute('aria-pressed', 'true');
  await eye.click();
  await expect(page.locator('[data-folder-path="published"]')).toHaveCount(0);
  await expect(source.getByRole('button', { name: '显示代码源', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(source.locator('svg.lucide-eye-off')).toHaveCount(1);
  await modal.getByRole('button', { name: '关闭设置', exact: true }).click();
  await expect(page).toHaveURL(originalUrl);
  await expect(page.getByRole('tab', { name: 'GET Request', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'GET Request', exact: true })).toBeVisible();
  await expect(page.locator('[data-folder-path="published"]')).toHaveCount(0);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await source.getByRole('button', { name: '显示代码源', exact: true }).click();
  await expect(page.locator('[data-folder-path="published"]')).toHaveCount(1);
  await expect(source.locator('svg.lucide-eye')).toHaveCount(1);
  await modal.getByRole('button', { name: '关闭设置', exact: true }).click();
  await page.reload();
  await expect(page.locator('[data-folder-path="published"]')).toHaveCount(1);
});

test('设置弹窗保留本地文件夹导入和移除功能', async ({ page }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  await page.addInitScript(() => Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true }));
  await page.goto(folderRoute());
  await page.getByRole('button', { name: '添加代码源', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  await expect(modal.getByRole('button', { name: '添加', exact: true })).toBeDisabled();
  await modal.locator('input[type="file"]').setInputFiles(path.resolve('tests/fixtures/library/python'));
  const local = modal.locator('li').filter({ has: page.getByRole('textbox', { name: '代码源名称：python', exact: true }) });
  await expect(modal.getByRole('textbox', { name: '本地文件夹', exact: true })).toHaveValue('python');
  await expect(local).toHaveCount(0);
  await expect(modal.getByRole('button', { name: '添加', exact: true })).toHaveCSS('background-color', 'rgb(255, 243, 232)');
  await modal.getByRole('tab', { name: '网络', exact: true }).click();
  await modal.getByRole('tab', { name: '本地', exact: true }).click();
  await expect(modal.getByRole('textbox', { name: '本地文件夹', exact: true })).toHaveValue('python');
  const browseInside = await modal.locator('.source-directory-field').evaluate(node => {
    const input = node.querySelector('input')!.getBoundingClientRect();
    const browse = node.querySelector('button')!.getBoundingClientRect();
    return browse.left >= input.left && browse.right <= input.right && browse.top >= input.top && browse.bottom <= input.bottom;
  });
  expect(browseInside).toBe(true);
  await page.setViewportSize({ width: 320, height: 700 });
  await expect(modal).toHaveCSS('opacity', '1');
  expect(await modal.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/source-local-staged-mobile.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(modal).toHaveCSS('opacity', '1');
  const rowAligned = await modal.locator('.source-add-layout').evaluate(node => {
    const segment = node.querySelector('.source-mode-switch')!.getBoundingClientRect();
    const input = node.querySelector('.source-add-input')!.getBoundingClientRect();
    const button = node.querySelector('button[type="submit"]')!.getBoundingClientRect();
    return segment.right < input.left && input.right < button.left && Math.abs(segment.y + segment.height / 2 - input.y - input.height / 2) < 1;
  });
  expect(rowAligned).toBe(true);
  await expect(modal.locator('.source-add-layout label')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/source-local-staged-desktop.png' });
  await modal.getByRole('button', { name: '添加', exact: true }).click();
  await expect(local.getByText('本地 · 3 个片段', { exact: true })).toBeVisible();
  await expect(modal.getByRole('button', { name: '添加代码源', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(local.getByRole('button', { name: '重新选择' })).toHaveCount(0);
  const geometry = await local.evaluate(node => {
    const input = node.querySelector('input')!.getBoundingClientRect();
    const button = node.querySelector('button[aria-label="移除"]')!.getBoundingClientRect();
    return { width: input.width, centers: input.y + input.height / 2 - button.y - button.height / 2, metadataAbove: node.querySelector('small')!.getBoundingClientRect().y < input.y };
  });
  expect(geometry.width).toBeLessThanOrEqual(320);
  expect(geometry.centers).toBeCloseTo(0, 0);
  expect(geometry.metadataAbove).toBe(true);
  await local.getByRole('button', { name: '移除', exact: true }).click();
  await expect(local).toHaveCount(0);
  await modal.getByRole('button', { name: '关闭设置' }).click();
  await expect(page.locator('.snippet-item')).toHaveCount(3);
});

test('原生选择器仅暂存文件夹，点击添加后才注册并读取代码源', async ({ page }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  await page.addInitScript(() => {
    Object.defineProperty(window, '__directoryPicks', { value: 0, writable: true });
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => {
      (window as typeof window & { __directoryPicks: number }).__directoryPicks++;
      return { name: '暂存目录', kind: 'directory', queryPermission: async () => 'granted', requestPermission: async () => 'granted', async *values() {} };
    } });
  });
  await page.goto(folderRoute());
  await page.getByRole('button', { name: '添加代码源', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  const pathInput = modal.getByRole('textbox', { name: '本地文件夹', exact: true });
  await pathInput.click();
  await pathInput.fill('C:\\demo\\my snippets');
  await pathInput.press('End');
  await pathInput.press('Space');
  await expect(pathInput).toHaveValue('C:\\demo\\my snippets ');
  await pathInput.press('Enter');
  expect(await page.evaluate(() => (window as typeof window & { __directoryPicks: number }).__directoryPicks)).toBe(0);
  await expect(modal.getByRole('button', { name: '添加', exact: true })).toBeDisabled();
  await modal.getByRole('tab', { name: '网络', exact: true }).click();
  await modal.getByRole('tab', { name: '本地', exact: true }).click();
  await expect(pathInput).toHaveValue('C:\\demo\\my snippets ');
  await modal.getByRole('button', { name: '选择本地文件夹', exact: true }).click();
  expect(await page.evaluate(() => (window as typeof window & { __directoryPicks: number }).__directoryPicks)).toBe(1);
  await expect(modal.getByRole('textbox', { name: '本地文件夹', exact: true })).toHaveValue('暂存目录');
  await pathInput.fill('其他目录');
  await expect(modal.getByRole('button', { name: '添加', exact: true })).toBeDisabled();
  await pathInput.fill('暂存目录');
  await expect(modal.getByRole('button', { name: '添加', exact: true })).toBeEnabled();
  await expect(modal.getByRole('textbox', { name: '代码源名称：暂存目录', exact: true })).toHaveCount(0);
  const savedCount = () => page.evaluate(scope => JSON.parse(localStorage.getItem(`snippet-manager:sources:${scope}`) || '[]').length, new URL(test.info().project.use.baseURL!).pathname);
  expect(await savedCount()).toBe(0);
  await modal.getByRole('button', { name: '添加', exact: true }).click();
  await expect(modal.getByRole('textbox', { name: '代码源名称：暂存目录', exact: true })).toBeVisible();
  await expect(modal.getByRole('button', { name: '添加代码源', exact: true })).toHaveAttribute('aria-expanded', 'false');
  expect(await savedCount()).toBe(1);
  await modal.getByRole('textbox', { name: '代码源名称：暂存目录', exact: true }).fill('自定义显示名称');
  await modal.getByRole('textbox', { name: '代码源名称：暂存目录', exact: true }).blur();
  const renamedLocal = modal.locator('li').filter({ has: page.getByRole('textbox', { name: '代码源名称：自定义显示名称', exact: true }) });
  await expect(renamedLocal.locator('.source-address')).toHaveText('/.../暂存目录');
  await page.reload();
  await expect(renamedLocal.locator('.source-address')).toHaveAttribute('title', '/.../暂存目录');
});

test('添加区域平滑展开，切换与收起保留草稿，小屏与减少动画设置可用', async ({ page }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  await page.goto(folderRoute());
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  const toggle = modal.getByRole('button', { name: '添加代码源', exact: true });
  const list = modal.locator('.source-settings > ul');
  await expect(modal.locator('.source-add-panel')).toBeHidden();
  const listOffset = () => list.evaluate(node => node.getBoundingClientRect().y - node.closest('dialog')!.getBoundingClientRect().y);
  const listTop = await listOffset();
  await toggle.click();
  await expect(modal.locator('.source-add-panel')).toHaveCSS('transition-duration', '0.25s, 0.25s, 0s');
  await expect(modal.getByRole('textbox', { name: '本地文件夹', exact: true })).toBeEditable();
  await modal.getByRole('tab', { name: '网络', exact: true }).click();
  await expect.poll(listOffset).toBeGreaterThan(listTop + 30);
  await expect(modal.getByRole('button', { name: '添加', exact: true })).toBeDisabled();
  const address = modal.getByLabel('网络源清单地址');
  const submit = modal.getByRole('button', { name: '添加', exact: true });
  for (const invalid of ['abc', 'https://', 'https:example.com/version.json', 'ftp://example.com/version.json', 'http://example.com/version.json', 'https://user:pass@example.com/version.json']) {
    await address.fill(invalid);
    await expect(submit).toBeDisabled();
  }
  const disabledStyle = await submit.evaluate(node => ({ color: getComputedStyle(node).color, background: getComputedStyle(node).backgroundColor }));
  await submit.hover({ force: true });
  expect(await submit.evaluate(node => ({ color: getComputedStyle(node).color, background: getComputedStyle(node).backgroundColor }))).toEqual(disabledStyle);
  await address.hover();
  await address.fill('https://example.com/draft/version.json');
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveCSS('background-color', 'rgb(255, 243, 232)');
  await expect(submit).toHaveCSS('color', 'rgb(154, 52, 18)');
  await modal.getByRole('tab', { name: '网络', exact: true }).press('ArrowLeft');
  await expect(modal.getByRole('tab', { name: '本地', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(address).toHaveValue('https://example.com/draft/version.json');
  await toggle.click();
  await expect(address).not.toBeVisible();
  await expect.poll(listOffset).toBeCloseTo(listTop, 0);
  await toggle.click();
  await expect(address).toHaveValue('https://example.com/draft/version.json');
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await modal.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(modal.locator('.source-add-panel')).toHaveCSS('transition-duration', '0s');
  await page.screenshot({ path: 'test-results/source-add-mobile.png' });
  await modal.getByRole('button', { name: '关闭设置' }).click();
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('dialog', { name: '设置', exact: true }).getByRole('button', { name: '添加代码源', exact: true }).click();
  await page.getByRole('tab', { name: '网络', exact: true }).click();
  await expect(page.getByLabel('网络源清单地址')).toHaveValue('');
});

test('网络源添加失败保留地址并允许重试，本地选择取消保持展开', async ({ page }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  await page.addInitScript(() => Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: async () => { throw new DOMException('cancelled', 'AbortError'); } }));
  let attempts = 0;
  await page.route('**/retry-source/version.json', async route => {
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 500, body: 'failed' });
    await route.fulfill({ json: { schemaVersion: 1, name: '重试来源', version: 'retry', bundle: 'bundle.json' } });
  });
  await page.route('**/retry-source/bundle.json', route => route.fulfill({ json: { version: 'retry', snippets: [], assets: {} } }));
  await page.goto(folderRoute());
  await page.getByRole('button', { name: '添加代码源', exact: true }).click();
  const modal = page.getByRole('dialog', { name: '设置', exact: true });
  const toggle = modal.getByRole('button', { name: '添加代码源', exact: true });
  await modal.getByRole('button', { name: '选择本地文件夹' }).click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(modal.getByRole('button', { name: '选择本地文件夹' })).toBeEnabled();
  await expect(modal.getByRole('alert')).toHaveCount(0);
  await modal.getByRole('tab', { name: '网络', exact: true }).click();
  const url = new URL('retry-source/version.json', test.info().project.use.baseURL).href;
  await modal.getByLabel('网络源清单地址').fill(url);
  await modal.getByRole('button', { name: '添加', exact: true }).click();
  await expect(modal.getByRole('alert')).toBeVisible();
  await expect(modal.getByLabel('网络源清单地址')).toHaveValue(url);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await modal.getByLabel('网络源清单地址').press('Enter');
  await expect(modal.getByRole('textbox', { name: '代码源名称：重试来源', exact: true })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(attempts).toBe(2);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/source-add-desktop.png' });
});
