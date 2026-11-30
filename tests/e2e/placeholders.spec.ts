import { editorSnapshot, setEditorScroll } from './editor-helpers';
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const contentRoot = process.env.SNIPPETS_DIR || path.resolve('snippets');
const name = `__placeholder-${process.pid}`;
const file = path.resolve(contentRoot, `${name}.md`);
const route = `snippet/${name}`;
const clipboard = (page: Page) => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n'));

test.beforeEach(async ({ context }) => {
  test.skip(process.env.APP_TEST_MODE === 'production', '使用专门的临时占位符用例');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await fs.copyFile(path.resolve('docs/examples/placeholders.md'), file);
});
test.afterEach(async () => { await fs.rm(file, { force: true }); });

test('占位符参数实时替换、校验、重置和 Tab 独立保存，原始 Markdown 不变', async ({ page, request }) => {
  const raw = await fs.readFile(file, 'utf8');
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(route);
    const form = page.getByRole('region', { name: '代码参数', exact: true });
    await expect(form).toBeVisible();
    await expect(form.locator('.placeholder-hint')).toHaveCount(0);
    await expect(form.locator('.placeholder-rule').first()).toHaveText('/^[0-9]{1,5}$/');
    await expect(form.getByLabel('name', { exact: true })).toHaveCount(1);
    await expect(form.getByLabel('host', { exact: true })).toHaveValue('');
    await expect(form.getByLabel('host', { exact: true }).locator('..').locator('.placeholder-default')).toHaveText('localhost');
    await expect(form.getByLabel('host', { exact: true }).locator('..').locator('.placeholder-default')).toHaveCSS('color', 'rgb(161, 161, 170)');
    await expect(form.getByLabel('optional', { exact: true })).toHaveCSS('border-top-color', 'rgb(220, 38, 38)');
    await expect(form.getByLabel('optional', { exact: true })).toHaveCSS('background-color', 'rgb(254, 242, 242)');
    await form.getByLabel('name', { exact: true }).fill('alice');
    await form.getByLabel('host', { exact: true }).fill('example.com');
    await expect(form.getByLabel('host', { exact: true }).locator('..').locator('.placeholder-default')).toHaveCount(0);
    await form.getByLabel('port', { exact: true }).fill('9000');
    await form.getByLabel('optional', { exact: true }).fill('$& @another@');
    await page.locator('.copy-code').click();
    let code = await clipboard(page);
    expect(code).toContain('http://example.com:9000/users/alice');
    expect(code).toContain('用户：alice');
    expect(code).toContain('备注：$& @another@');
    await form.getByLabel('port', { exact: true }).fill('abcdef');
    await expect(form.getByLabel('port', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(form.locator('.placeholder-hint')).toHaveText('请输入有效数字，支持负数和小数');
    await page.locator('.copy-code').click();
    expect(await clipboard(page)).toContain('@port:number/^[0-9]{1,5}$/:8080@');
    await form.getByLabel('port', { exact: true }).fill('');
    await expect(form.locator('.placeholder-hint')).toHaveCount(0);
    await form.getByLabel('port', { exact: true }).fill('9000');
    await page.getByRole('tab', { name: '独立参数', exact: true }).click();
    await expect(form.getByLabel('name', { exact: true })).toHaveValue(viewport.width > 700 ? '' : 'other-tab');
    if (viewport.width > 700) await expect(form.getByLabel('name', { exact: true }).locator('..').locator('.placeholder-default')).toHaveText('独立值');
    await form.getByLabel('name', { exact: true }).fill('other-tab');
    await page.getByRole('tab', { name: '文本与数字', exact: true }).click();
    await expect(form.getByLabel('name', { exact: true })).toHaveValue('alice');
    await form.getByRole('button', { name: '重置参数', exact: true }).click();
    await expect(form.getByLabel('name', { exact: true })).toHaveValue('');
    await expect(form.getByLabel('name', { exact: true }).locator('..').locator('.placeholder-default')).toHaveText('demo');
    await page.getByRole('tab', { name: '独立参数', exact: true }).click();
    await expect(form.getByLabel('name', { exact: true })).toHaveValue('other-tab');
    await page.getByRole('button', { name: '复制 Markdown', exact: true }).click();
    expect(await clipboard(page)).toBe(raw.replace(/\r\n/g, '\n'));
    await page.goto('snippet/git/branch');
    await expect(page.getByRole('region', { name: '代码参数', exact: true })).toHaveCount(0);
    await page.goto(route);
    await expect(form.getByLabel('name', { exact: true })).toHaveValue('');
    await expect(form.getByLabel('name', { exact: true }).locator('..').locator('.placeholder-default')).toHaveText('demo');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/placeholders-${viewport.width}.png`, fullPage: true });
    if (viewport.width <= 700) {
      await expect.poll(() => page.locator('.code-fallback .code-source').textContent()).toContain('localhost:8080');
    }
  }
  const response = await request.get(`raw/${name}.md`);
  expect(await response.text()).toBe(raw);
  expect(errors).toEqual([]);
});

test('日期控件仅在日期 Tab 打开后加载，加载期间保留参数布局和默认值', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  let release!: () => void;
  const loading = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/DateParameterInput.tsx*', async route => { await loading; await route.continue(); });
  try {
    await page.goto(route);
    const form = page.getByRole('region', { name: '代码参数', exact: true });
    await expect(form.getByLabel('name', { exact: true })).toBeEnabled();
    expect(requests.some(url => /DateParameterInput|react-datepicker|date-fns/.test(url))).toBe(false);
    // Support both the curated prebundle and this branch's direct vendor import.
    const brands = requests.find(url => url.includes('/deps/snippet-manager_icons_brands.js'))
      ?? requests.find(url => url.includes('/src/vendor/brand-icons.ts'));
    expect(brands).toBeDefined();
    // Include the inline source map: unused brand data must not inflate dev pages.
    const brandResponse = await page.request.get(brands!);
    expect((await brandResponse.body()).byteLength).toBeLessThan(150_000);
    const dateRequest = page.waitForRequest('**/DateParameterInput.tsx*');
    await page.getByRole('tab', { name: '日期与时间', exact: true }).click();
    await dateRequest;
    const start = form.getByLabel('start 日期和时间', { exact: true });
    await expect(start).toBeDisabled();
    await expect(start).toHaveAttribute('aria-busy', 'true');
    await expect(start).toHaveValue('');
    await expect(start.locator('..').locator('.placeholder-default')).toHaveText('2026-11-10 14:30:25');
    release();
    await expect(start).toBeEnabled();
    await start.click();
    await expect(page.locator('.parameter-calendar')).toBeVisible();
    expect(requests.some(url => /\/deps\/lucide-react\.js/.test(url))).toBe(false);
    if (brands!.includes('/deps/')) expect(requests.some(url => /\/deps\/simple-icons\.js/.test(url))).toBe(false);
  } finally { release(); }
});

test('日期时间共用输入和选择弹层，支持秒、仅日期和仅时间并同步替换', async ({ page }) => {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(route);
    await page.getByRole('tab', { name: '日期与时间', exact: true }).click();
    const form = page.getByRole('region', { name: '代码参数', exact: true });
    await form.getByRole('button', { name: '重置参数', exact: true }).click();
    await expect(form.locator('.placeholder-hint')).toHaveCount(0);
    await expect(form.locator('.placeholder-rule')).toHaveCount(0);
    await expect(form.locator('input')).toHaveCount(3);
    const start = form.getByLabel('start 日期和时间', { exact: true });
    const day = form.getByLabel('day 日期', { exact: true });
    const clock = form.getByLabel('clock 时间', { exact: true });
    await expect(start).toHaveValue('');
    await expect(start.locator('..').locator('.placeholder-default')).toHaveText('2026-11-10 14:30:25');
    await start.fill('2027-01-02 03:04:05');
    await page.locator('.copy-code').click();
    const code = await clipboard(page);
    expect(code).toContain('report_20270102_030405.csv');
    expect(code).toContain('2027年1月2日 03:04:05');
    expect(code).toContain('短日期：27/1/2');
    expect(code).toContain('仅日期：2026/11/10');
    await start.click();
    const calendar = page.locator('.parameter-calendar');
    await expect(calendar).toBeVisible();
    await calendar.locator('.react-datepicker__day--003:not(.react-datepicker__day--outside-month)').click();
    await calendar.getByLabel('start 时', { exact: true }).selectOption('04');
    await calendar.getByLabel('start 分', { exact: true }).selectOption('06');
    await calendar.getByLabel('start 秒', { exact: true }).selectOption('07');
    await expect(start).toHaveValue('2027-01-03 04:06:07');
    const bounds = await calendar.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: `test-results/placeholder-calendar-${viewport.width}.png`, fullPage: true });
    await calendar.getByRole('button', { name: '完成', exact: true }).click();
    await expect(calendar).toHaveCount(0);
    await page.locator('.copy-code').click();
    expect(await clipboard(page)).toContain('report_20270103_040607.csv');
    await clock.click();
    await expect(calendar.locator('.react-datepicker__month-container')).toHaveCount(0);
    await expect(calendar.getByLabel('clock 秒', { exact: true })).toHaveCount(0);
    await calendar.getByLabel('clock 时', { exact: true }).selectOption('11');
    await calendar.getByLabel('clock 分', { exact: true }).selectOption('12');
    await expect(clock).toHaveValue('11:12');
    await page.keyboard.press('Escape');
    await expect(calendar).toHaveCount(0);
    await day.click();
    await expect(calendar.getByRole('group')).toHaveCount(0);
    await calendar.locator('.react-datepicker__day--011:not(.react-datepicker__day--outside-month)').click();
    await expect(day).toHaveValue('2026-11-11');
    await expect(calendar).toHaveCount(0);
    await start.fill('2027-02-30 03:04:05');
    await expect(start).toHaveAttribute('aria-invalid', 'true');
    await expect(form.locator('.placeholder-hint')).toHaveText('请选择有效日期');
    await page.locator('.copy-code').click();
    expect(await clipboard(page)).toContain('@start:date(YYYYMMDD_HHmmss):2026-11-10T14:30:25@');
    await start.fill('');
    await expect(start).toHaveAttribute('aria-invalid', 'false');
    await expect(start).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(start.locator('..').locator('.placeholder-default')).toHaveText('2026-11-10 14:30:25');
    await expect(form.locator('.placeholder-hint')).toHaveCount(0);
    await start.fill('2027-01-02');
    await expect(form.locator('.placeholder-hint')).toHaveCount(0);
    await page.locator('.copy-code').click();
    expect(await clipboard(page)).toContain('@start:date(YYYYMMDD_HHmmss):2026-11-10T14:30:25@');
    await form.getByRole('button', { name: '重置参数', exact: true }).click();
    await expect(start).toHaveValue('');
    await expect(start.locator('..').locator('.placeholder-default')).toHaveText('2026-11-10 14:30:25');
    await start.click();
    await calendar.getByRole('button', { name: '清空', exact: true }).click();
    await expect(start).toHaveValue('');
    await expect(form.locator('.placeholder-hint')).toHaveCount(0);
    await start.click();
    await calendar.getByLabel('start 时', { exact: true }).selectOption('03');
    await calendar.getByLabel('start 分', { exact: true }).selectOption('04');
    await calendar.getByLabel('start 秒', { exact: true }).selectOption('05');
    await expect(start).toHaveValue('2026-11-10 03:04:05');
    await page.locator('.copy-code').click();
    expect(await clipboard(page)).toContain('report_20261110_030405.csv');
    await start.click();
    for (const unit of ['时', '分', '秒']) await calendar.getByLabel(`start ${unit}`, { exact: true }).selectOption('');
    await expect(start).toHaveValue('2026-11-10 ');
    await expect(form.locator('.placeholder-hint')).toHaveCount(0);
    await calendar.getByRole('button', { name: '完成', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/placeholder-dates-${viewport.width}.png`, fullPage: true });
  }
});

test('替换更新 CodeMirror 原模型，保留折叠和编辑器滚动位置', async ({ page }) => {
  const source = 'def example():\n    print("@name::original@")\n    return 1\n\n' + Array.from({ length: 160 }, (_, i) => `print("line-${i}")`).join('\n');
  await fs.writeFile(file, '---\nsnippet_name: Model Parameters\nsnippet_tags: []\n---\n\n# Long\n\n```python\n' + source + '\n```');
  await page.goto(route);
  await expect(page.locator('.code-editor')).toHaveAttribute('data-state', 'ready');
  await page.locator('.editor-fold-toggle[data-fold="open"]').first().click();
  const state = () => editorSnapshot(page);
  await setEditorScroll(page, 1200);
  const before = await state();
  await page.getByLabel('name', { exact: true }).fill('updated');
  await page.locator('.copy-code').click();
  expect(await clipboard(page)).toContain('print("updated")');
  const after = await state();
  expect(after.model).toBe(before.model);
  expect(await page.locator('.cm-editor').count()).toBe(1);
  expect(after.top).toBe(before.top);
  await setEditorScroll(page, 0);
  await expect(page.locator('.editor-fold-toggle[data-fold="closed"]:visible')).toHaveCount(1);
});

test('Markdown 预览、源码和内嵌代码块复制同步替换，并安全显示输入', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(route);
    await page.getByRole('tab', { name: 'Markdown 预览', exact: true }).click();
    const preview = page.getByRole('region', { name: 'Markdown 预览', exact: true });
    await page.getByLabel('title', { exact: true }).fill('新的报告');
    await expect(preview.getByRole('heading', { name: '新的报告', exact: true })).toBeVisible();
    await preview.getByRole('button', { name: '复制代码块 1', exact: true }).click();
    expect(await clipboard(page)).toBe('报告名称：新的报告');
    await page.locator('.copy-code').click();
    expect(await clipboard(page)).toContain('## 新的报告');
    await page.getByRole('button', { name: '查看源代码', exact: true }).click();
    await expect(page.locator('.code-editor, .code-fallback')).toBeVisible();
    await page.getByRole('button', { name: '切换到预览', exact: true }).click();
    await page.getByLabel('title', { exact: true }).fill('<script>alert("input")</script>');
    await expect(preview).toContainText('<script>alert("input")</script>');
    await expect(preview.locator('script')).toHaveCount(0);
    await expect(page.locator('.placeholder-render-error')).toHaveCount(0);
    await page.screenshot({ path: `test-results/placeholder-markdown-${width}.png`, fullPage: true });
  }
});

test('灰色默认值不占据输入内容，直接输入、方向键补全、清空回退和示例填入一致', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(route);
    await page.getByRole('tab', { name: '填写提示与默认值', exact: true }).click();
    const form = page.getByRole('region', { name: '代码参数', exact: true });
    const username = form.getByLabel('username', { exact: true });
    const note = form.getByLabel('note', { exact: true });
    const ghost = username.locator('..').locator('.placeholder-default');
    await expect(username).toHaveValue('');
    await expect(ghost).toHaveText('demo');
    await expect(note).toHaveValue('');
    await expect(note).not.toHaveAttribute('placeholder');
    await expect(note).toHaveCSS('background-color', 'rgb(254, 242, 242)');
    await expect(form.locator('.placeholder-hint')).toHaveCount(0);
    await username.click();
    expect(await username.evaluate(node => (node as HTMLInputElement).selectionStart)).toBe(0);
    await expect(ghost).toBeVisible();
    await username.press('x');
    await expect(username).toHaveValue('x');
    await expect(ghost).toHaveCount(0);
    await username.fill('');
    await expect(ghost).toBeVisible();
    await expect(username).toHaveAttribute('aria-invalid', 'false');
    await page.locator('.copy-code').click();
    expect(await clipboard(page)).toContain('用户名：demo');

    await username.focus();
    await username.press('Shift+ArrowRight');
    await expect(username).toHaveValue('');
    await username.dispatchEvent('compositionstart', { data: '' });
    await username.press('ArrowRight');
    await expect(username).toHaveValue('');
    await username.dispatchEvent('compositionend', { data: '' });
    await username.press('ArrowRight');
    await expect(username).toHaveValue('demo');
    expect(await username.evaluate(node => (node as HTMLInputElement).selectionStart)).toBe(4);
    await expect(ghost).toHaveCount(0);
    await username.press('-');
    await username.press('x');
    await expect(username).toHaveValue('demo-x');
    await username.fill('demo');
    await page.getByRole('heading', { name: '占位符替换功能测试', exact: true }).click();
    await expect(ghost).toHaveCount(0);
    const example = form.getByRole('button', { name: '填入 username 示例：alice-smith', exact: true });
    if (width > 700) {
      await example.hover();
      await expect(example).toHaveCSS('color', 'rgb(154, 52, 18)');
      await expect(example).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(example).toHaveCSS('text-decoration-line', 'none');
    }
    await example.click();
    await expect(username).toHaveValue('alice-smith');
    await expect(username).toBeFocused();
    expect(await username.evaluate(node => (node as HTMLInputElement).selectionStart)).toBe(11);
    await form.getByRole('button', { name: '填入 note 示例：alpha  beta', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(note).toHaveValue('alpha  beta');
    await form.getByRole('button', { name: '填入 contact 示例：user@example.com', exact: true }).click();
    await expect(form.getByLabel('contact', { exact: true })).toHaveValue('user@example.com');
    await page.locator('.copy-code').click();
    const code = await clipboard(page);
    expect(code).toContain('用户名：alice-smith');
    expect(code).toContain('备注：alpha  beta');
    expect(code).toContain('邮件：user@example.com');
    await form.getByRole('button', { name: '重置参数', exact: true }).click();
    await expect(username).toHaveValue('');
    await expect(ghost).toHaveText('demo');
    await page.screenshot({ path: `test-results/placeholder-help-${width}.png` });
  }
});

test('长正则气泡支持 hover、聚焦、Esc 和窄屏点击，日期接受默认值及示例仍能编辑', async ({ page }) => {
  await page.goto(route);
  await page.getByRole('tab', { name: '填写提示与默认值', exact: true }).click();
  const form = page.getByRole('region', { name: '代码参数', exact: true });
  const rule = form.getByRole('button', { name: '查看 username 的完整规则', exact: true });
  const tooltip = page.getByRole('tooltip');
  await expect(rule).toHaveText('/ … /');
  await rule.hover();
  await expect(tooltip).toHaveText('/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/');
  await tooltip.hover();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveCSS('user-select', 'text');
  await page.mouse.move(10, 10);
  await expect(tooltip).toHaveCount(0);
  await rule.focus();
  await expect(tooltip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 1000 });
  await rule.click();
  await expect(tooltip).toBeVisible();
  const bounds = (await tooltip.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await form.getByLabel('username', { exact: true }).click();
  await expect(tooltip).toHaveCount(0);

  const meeting = form.getByLabel('meeting 日期和时间', { exact: true });
  await meeting.click();
  await expect(meeting).toHaveValue('');
  await expect(meeting.locator('..').locator('.placeholder-default')).toHaveText('2026-11-10 14:30');
  await meeting.press('ArrowRight');
  await expect(meeting).toHaveValue('2026-11-10 14:30');
  expect(await meeting.evaluate(node => (node as HTMLInputElement).selectionStart)).toBe(16);
  await meeting.fill('');
  await meeting.press('Escape');
  await expect(meeting).toHaveAttribute('aria-invalid', 'false');
  await form.getByRole('button', { name: '填入 meeting 示例：2027-01-02 03:04', exact: true }).click();
  await expect(meeting).toHaveValue('2027-01-02 03:04');
  await expect(meeting).toBeFocused();
  await meeting.press('Escape');
  await page.locator('.copy-code').click();
  expect(await clipboard(page)).toContain('开始时间：2027-01-02 03:04');
});
