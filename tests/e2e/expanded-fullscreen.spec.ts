import { test, expect, type Locator, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const name = `__expanded-fullscreen-${process.pid}`;
const file = path.resolve(process.env.SNIPPETS_DIR || 'snippets', `${name}.md`);
const route = `snippet/${name}`;
const snippet = (language: string, code: string) => `---\nsnippet_name: Expanded Fullscreen\nsnippet_tags: []\n---\n\n# Example\n\n\`\`\`\`${language}\n${code}\n\`\`\`\``;
async function expandedClick(page: Page, button: Locator, modifier = 'Control') {
  await page.keyboard.down(modifier);
  await button.click();
  await page.keyboard.up(modifier);
}
async function fillsWorkspace(page: Page, target: Locator) {
  await expect(page.locator('.app-body')).toHaveClass(/is-expanded-fullscreen/);
  await expect.poll(async () => {
    const bounds = (await page.locator('.app-body').boundingBox())!;
    const code = (await target.boundingBox())!;
    return Math.max(Math.abs(code.x - bounds.x), Math.abs(code.y - bounds.y), Math.abs(code.width - bounds.width), Math.abs(code.height - bounds.height));
  }).toBeLessThan(2);
  await expect(page.locator('.activity-bar')).toBeVisible();
  await expect(page.locator('.activity-bar')).not.toHaveAttribute('inert');
}
test.beforeEach(async ({ context }) => { await context.grantPermissions(['clipboard-read', 'clipboard-write']); });
test.afterEach(async () => { await fs.rm(file, { force: true }); });

test('Ctrl 按钮变橙色，三种范围可切换，编辑器、分栏与剪贴板保持原状', async ({ page }) => {
  await fs.writeFile(file, snippet('js', 'function demo() {\n  return 1;\n}\n' + '// line\n'.repeat(180)));
  await page.goto(route);
  const editor = page.locator('.code-editor');
  await expect(editor).toHaveAttribute('data-state', 'ready');
  await editor.evaluate(node => node.setAttribute('data-retained-editor', 'true'));
  const scroller = editor.locator('.cm-scroller');
  await scroller.evaluate(node => { node.scrollTop = 140; });
  const initialScroll = await scroller.evaluate(node => node.scrollTop);
  const sidebar = (await page.locator('.sidebar').boundingBox())!;
  const list = (await page.locator('.snippet-panel').boundingBox())!;
  await page.evaluate(() => navigator.clipboard.writeText('keep clipboard'));
  const button = page.locator('.code-expand');
  await page.keyboard.down('Control');
  await expect(button).toHaveAttribute('aria-label', '扩大全屏');
  await expect(button).toHaveCSS('color', 'rgb(194, 65, 12)');
  await expect(button).toHaveCSS('background-color', 'rgb(255, 243, 232)');
  await button.click();
  await expect(button).toHaveAttribute('aria-label', '缩回正文区域');
  await page.keyboard.up('Control');
  await fillsWorkspace(page, page.locator('#code-panel'));
  await page.screenshot({ path: 'test-results/expanded-fullscreen-desktop.png' });
  await expect(page.locator('.sidebar')).toBeHidden();
  await expect(page.locator('.snippet-panel')).toBeHidden();
  await expect(page.getByRole('separator')).toHaveCount(0);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('keep clipboard');
  await page.getByRole('button', { name: '复制当前代码', exact: true }).click();
  await expect(page.locator('.toast')).toHaveClass(/visible/);
  await expect.poll(async () => {
    const bubble = (await page.locator('.toast').boundingBox())!;
    const workspace = (await page.locator('.app-body').boundingBox())!;
    return Math.abs(bubble.x + bubble.width / 2 - workspace.x - workspace.width / 2);
  }).toBeLessThan(1);
  await expandedClick(page, button);
  await expect(page.locator('.app-body')).not.toHaveClass(/is-expanded-fullscreen/);
  await expect(page.locator('.snippet-detail-layout')).toHaveClass(/code-focused/);
  await expandedClick(page, button);
  await fillsWorkspace(page, page.locator('#code-panel'));
  await button.click();
  await expect(page.locator('.snippet-detail-layout')).not.toHaveClass(/code-focused/);
  expect((await page.locator('.sidebar').boundingBox())!.width).toBe(sidebar.width);
  expect((await page.locator('.snippet-panel').boundingBox())!.width).toBe(list.width);
  await expect(page.locator('[data-retained-editor]')).toHaveCount(1);
  await expect.poll(() => scroller.evaluate(node => node.scrollTop)).toBe(initialScroll);
});

test('Markdown 预览和源码均可扩大全屏，Esc 优先关闭查找，快捷键直接退出', async ({ page }) => {
  await fs.writeFile(file, snippet('md', '# Retained heading\n\n' + 'line\n\n'.repeat(120)));
  await page.goto(route);
  await expandedClick(page, page.locator('.code-expand'));
  await fillsWorkspace(page, page.locator('#code-panel'));
  await expect(page.getByRole('heading', { name: 'Retained heading', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '查看源代码', exact: true }).click();
  const content = page.locator('.cm-content');
  await content.focus();
  await page.keyboard.press('Control+f');
  const find = page.getByRole('textbox', { name: 'Find', exact: true });
  await find.fill('heading');
  await page.keyboard.press('Escape');
  await expect(find).toHaveCount(0);
  await expect(page.locator('.app-body')).toHaveClass(/is-expanded-fullscreen/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.app-body')).not.toHaveClass(/is-expanded-fullscreen/);
  await expect(page.getByRole('button', { name: '切换到预览', exact: true })).toBeVisible();
  await expandedClick(page, page.locator('.code-expand'));
  await page.keyboard.press('Control+Shift+F');
  await expect(page.locator('.snippet-detail-layout')).not.toHaveClass(/code-focused/);
  await expect(page.locator('.app-body')).not.toHaveClass(/is-expanded-fullscreen/);
});

test('HTML 保留 iframe 交互，扩大全屏时活动栏设置仍可打开', async ({ page }) => {
  await fs.writeFile(file, snippet('html', '<button id="counter" onclick="this.textContent=Number(this.textContent)+1">0</button><input aria-label="留言">'));
  await page.goto(route);
  const frame = page.frameLocator('iframe[title="Example HTML 预览"]');
  await frame.locator('#counter').click();
  await frame.getByRole('textbox').fill('keep me');
  await expandedClick(page, page.locator('.code-expand'));
  await fillsWorkspace(page, page.locator('#code-panel'));
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '设置', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await fillsWorkspace(page, page.locator('#code-panel'));
  await expect(frame.locator('#counter')).toHaveText('1');
  await expect(frame.getByRole('textbox')).toHaveValue('keep me');
  await frame.getByRole('textbox').focus();
  await page.keyboard.press('Control+Shift+F');
  await expect(page.locator('.app-body')).not.toHaveClass(/is-expanded-fullscreen/);
  await expect(frame.getByRole('textbox')).toHaveValue('keep me');
});

test('转换输入、Markdown 输出和转换源码共用范围规则，退出后保留输入和结果', async ({ page }) => {
  await fs.copyFile('docs/examples/transform-dynamic-language.md', file);
  await page.goto(route);
  await page.getByRole('textbox', { name: '转换输入', exact: true }).fill('md\n# Expanded output');
  const output = page.locator('#transform-output');
  await expect(output.getByRole('heading', { name: 'Expanded output' })).toBeVisible();
  await expandedClick(page, page.locator('[data-transform-pane="input"] .code-expand'));
  await fillsWorkspace(page, page.locator('.transform-input-editor'));
  await expect(page.getByRole('textbox', { name: '转换输入', exact: true })).toHaveText('md# Expanded output');
  await page.keyboard.press('Escape');
  await expandedClick(page, output.locator('.code-expand'));
  await fillsWorkspace(page, output);
  await expect(output.getByRole('heading', { name: 'Expanded output' })).toBeVisible();
  await page.keyboard.press('Control+Shift+F');
  await page.getByRole('tab', { name: '转换代码', exact: true }).click();
  await expandedClick(page, page.locator('#panel-transform-code .code-expand'));
  await fillsWorkspace(page, page.locator('#panel-transform-code .code-card'));
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: '转换', exact: true }).click();
  await expect(output.getByRole('heading', { name: 'Expanded output' })).toBeVisible();
});

test('内嵌 HTML 扩展不遮住活动栏，嵌套退出后保留外层范围和运行状态', async ({ page }) => {
  await fs.copyFile('docs/examples/markdown-html-preview.md', file);
  await page.goto(route);
  const main = page.locator('#code-panel > .code-window-bar .code-expand');
  const block = page.locator('[data-preview-html="1"]');
  const button = block.locator('.html-block-expand');
  const counter = page.frameLocator('iframe[title="代码块 2 HTML 预览"]').locator('#counter');
  await counter.click();
  await button.click();
  const dialog = block.locator('.html-code-dialog');
  await expect.poll(async () => {
    const pane = (await page.locator('.detail-region').boundingBox())!;
    const preview = (await dialog.boundingBox())!;
    return Math.abs(pane.width - preview.width);
  }).toBeLessThan(2);
  await expandedClick(page, button);
  await fillsWorkspace(page, dialog);
  await expandedClick(page, button);
  await expect(page.locator('.app-body')).not.toHaveClass(/is-expanded-fullscreen/);
  await button.click();
  await expandedClick(page, main);
  await expandedClick(page, button);
  await expect(dialog).toHaveClass(/is-workspace-fullscreen/);
  await fillsWorkspace(page, dialog);
  await page.screenshot({ path: 'test-results/expanded-fullscreen-html-block.png' });
  await expect(dialog).not.toHaveAttribute('aria-modal');
  await expect(counter).toHaveText('点击次数：1');
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '设置', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveClass(/is-workspace-fullscreen/);
  expect(await dialog.evaluate(node => node.matches(':popover-open'))).toBe(true);
  await button.click();
  await expect(dialog).not.toHaveClass(/is-fullscreen/);
  await fillsWorkspace(page, page.locator('#code-panel'));
  await expect(counter).toHaveText('点击次数：1');
  await main.click();
  await expect(page.locator('.app-body')).not.toHaveClass(/is-expanded-fullscreen/);
});

test('Mac 使用 Cmd，小屏保留活动栏，失焦恢复按钮样式，导航后清除扩展范围', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }));
  await page.setViewportSize({ width: 390, height: 844 });
  await fs.writeFile(file, snippet('js', 'console.log("mobile")'));
  await page.goto(route);
  const button = page.locator('.code-expand');
  await expandedClick(page, button, 'Meta');
  await fillsWorkspace(page, page.locator('#code-panel'));
  await page.keyboard.down('Meta');
  await page.screenshot({ path: 'test-results/expanded-fullscreen-mobile.png' });
  await expect(button).toHaveClass(/is-expanded-action/);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(button).not.toHaveClass(/is-expanded-action/);
  await page.keyboard.up('Meta');
  await page.getByRole('button', { name: '全部片段', exact: true }).first().click();
  await expect(page.locator('.app-body')).not.toHaveClass(/is-expanded-fullscreen/);
  await expect(page.locator('.sidebar')).toBeVisible();
});
