import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const pagesMode = () => Boolean(test.info().config.metadata.pagesSource);
const defaultUrl = () => {
  const configured = test.info().config.metadata.defaultSourceUrl;
  return typeof configured === 'string' && configured.trim() ? new URL(configured, test.info().project.use.baseURL).href : '';
};
const modal = (page: Page) => page.getByRole('dialog', { name: '设置', exact: true });
async function configureReply(page: Page, failing: () => boolean = () => false) {
  const url = defaultUrl();
  const bundleUrl = new URL('snippets.json', url).href;
  const markdown = await fs.readFile(path.resolve('tests/fixtures/library/python/files/read-json.md'), 'utf8');
  await page.route(url, route => failing()
    ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><html>Fallback</html>', headers: { 'Access-Control-Allow-Origin': '*' } })
    : route.fulfill({ json: { schemaVersion: 1, name: '我的发布源', version: 'configured-default', bundle: 'snippets.json' }, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.route(bundleUrl, route => route.fulfill({ json: { version: 'configured-default', snippets: [{ path: 'read-json.md', markdown }], assets: {} }, headers: { 'Access-Control-Allow-Origin': '*' } }));
}
async function cachedRecord(page: Page, update?: string) {
  return page.evaluate(({ scope, update }) => new Promise<boolean>((resolve, reject) => {
    const request = indexedDB.open('snippet-manager-sources', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('sources', update ? 'readwrite' : 'readonly');
      const store = tx.objectStore('sources');
      const key = `${scope}:network:published`;
      const read = store.get(key);
      let exists = false;
      read.onsuccess = () => {
        exists = Boolean(read.result?.url);
        if (exists && update) store.put({ ...read.result, url: update }, key);
      };
      tx.oncomplete = () => { db.close(); resolve(exists); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }), { scope: new URL(test.info().project.use.baseURL!).pathname, update });
}

test('多代码源启动提供有效 Manifest，页面可正常渲染', async ({ page, request, baseURL }) => {
  test.skip(!pagesMode(), '多代码源模式用例');
  if (defaultUrl()) await configureReply(page);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('');
  await expect(page.locator('#root > .app')).toBeVisible();
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const response = await request.get(new URL(href!, baseURL).href);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('application/manifest+json');
  const manifest = await response.json();
  expect(manifest).toMatchObject({ name: 'Snippet Manager', display: 'standalone', start_url: new URL(baseURL!).pathname, scope: new URL(baseURL!).pathname });
  expect(errors).toEqual([]);
});

test('未配置默认源时无自动请求，空状态引导添加，已有用户源可保留', async ({ page, baseURL }) => {
  test.skip(!pagesMode() || Boolean(defaultUrl()), '无默认源配置用例');
  const automatic: string[] = [];
  page.on('request', request => { if (request.url().includes('/source/version.json')) automatic.push(request.url()); });
  await page.goto('');
  await expect(page.getByText('还没有添加代码源', { exact: true })).toBeVisible();
  await expect(page.locator('.folder-row')).toHaveCount(0);
  await page.locator('.list-empty').getByRole('button', { name: '添加代码源', exact: true }).click();
  await expect(modal(page).locator('li')).toHaveCount(0);
  expect(automatic).toEqual([]);
  await page.route('**/manual/version.json', route => route.fulfill({ json: { schemaVersion: 1, name: '手动添加源', version: 'manual', bundle: 'snippets.json' } }));
  await page.route('**/manual/snippets.json', route => route.fulfill({ json: { version: 'manual', snippets: [], assets: {} } }));
  await modal(page).getByRole('tab', { name: '网络', exact: true }).click();
  await modal(page).getByLabel('网络源清单地址').fill(new URL('manual/version.json', baseURL).href);
  await modal(page).getByRole('button', { name: '添加', exact: true }).click();
  await expect(modal(page).getByRole('textbox', { name: '代码源名称：手动添加源', exact: true })).toBeVisible();
  await page.reload();
  await expect(modal(page).getByRole('textbox', { name: '代码源名称：手动添加源', exact: true })).toBeVisible();
  await expect(modal(page).locator('li')).toHaveCount(1);
  await modal(page).getByRole('button', { name: '移除', exact: true }).click();
  await page.reload();
  await expect(modal(page).locator('li')).toHaveCount(0);
  expect(automatic).toEqual([]);
});

test('默认源取清单名称，不能删除，可重命名及隐藏且刷新后保留', async ({ page }) => {
  test.skip(!pagesMode() || !defaultUrl(), '有默认源配置用例');
  await configureReply(page);
  await page.goto('');
  await expect(page.locator('.snippet-item')).toHaveCount(1);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const name = modal(page).getByRole('textbox', { name: '代码源名称：我的发布源', exact: true });
  await expect(name).toBeVisible();
  await expect(modal(page).getByRole('button', { name: '移除', exact: true })).toHaveCount(0);
  await expect(modal(page).locator('.source-address')).toHaveAttribute('title', defaultUrl());
  await name.fill('自己的默认源');
  await name.blur();
  await modal(page).getByRole('button', { name: '隐藏代码源', exact: true }).click();
  await page.reload();
  await expect(modal(page).getByRole('textbox', { name: '代码源名称：自己的默认源', exact: true })).toBeVisible();
  await expect(modal(page).getByRole('button', { name: '显示代码源', exact: true })).toBeVisible();
  await expect(page.locator('[data-folder-path="published"]')).toHaveCount(0);
  await modal(page).getByRole('button', { name: '显示代码源', exact: true }).click();
  await modal(page).getByRole('textbox', { name: '代码源名称：自己的默认源', exact: true }).fill('');
  await modal(page).getByRole('textbox', { name: '代码源名称：自己的默认源', exact: true }).blur();
  await expect(modal(page).getByRole('textbox', { name: '代码源名称：我的发布源', exact: true })).toBeVisible();
});

test('默认清单返回 HTML 时显示可读错误，保留设置管理入口', async ({ page }) => {
  test.skip(!pagesMode() || !defaultUrl(), '有默认源配置用例');
  await configureReply(page, () => true);
  await page.goto('');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(modal(page).getByRole('status')).toHaveText('代码源加载失败：该地址返回网页，请检查清单地址');
  await expect(modal(page).getByText(/Unexpected token|not valid JSON/)).toHaveCount(0);
  await expect(modal(page).getByRole('button', { name: '刷新', exact: true })).toBeEnabled();
});

test('网络故障保留匹配地址的缓存，不显示其他地址的默认源缓存', async ({ page }) => {
  test.skip(!pagesMode() || !defaultUrl(), '有默认源配置用例');
  let failing = false;
  await configureReply(page, () => failing);
  await page.goto('');
  await expect(page.locator('.snippet-item')).toHaveCount(1);
  await expect.poll(() => cachedRecord(page)).toBe(true);
  failing = true;
  await page.reload();
  await expect(page.locator('.snippet-item')).toHaveCount(1);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(modal(page).getByRole('status')).toContainText('已保留缓存。');
  await cachedRecord(page, 'https://other.example.com/source/version.json');
  await page.reload();
  await expect(modal(page).getByRole('status')).toContainText('该地址返回网页');
  await expect(modal(page).getByRole('status')).not.toContainText('已保留缓存。');
  await expect(page.locator('.snippet-item')).toHaveCount(0);
});
