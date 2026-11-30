import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

const name = `__missing-parameters-${process.pid}`;
const file = path.resolve(process.env.SNIPPETS_DIR || 'snippets', `${name}.md`);
const route = `snippet/${name}`;
const clipboard = (page: Page) => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n'));

test.beforeEach(async ({ context }) => {
  test.skip(process.env.APP_TEST_MODE === 'production');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await fs.copyFile(path.resolve('docs/examples/missing-placeholder-badges.md'), file);
});
test.afterEach(async () => { await fs.rm(file, { force: true }); });

for (const width of [1440, 390]) test(`Windows CRLF ${width}px 完整替换占位符，文字基线和行高一致`, async ({ page, request }) => {
  const source = ['echo "主机：@host:text:localhost@"', 'echo "用户：@name:text:demo@"', 'echo "倍率：@ratio:number:1.5@"', 'echo "备注：@optional@"', 'echo "后续：@tail@"'].join('\r\n');
  const raw = `---\r\nsnippet_name: CRLF Parameters\r\nsnippet_tags: []\r\n---\r\n\r\n\x60\x60\x60bash\r\n${source}\r\n\x60\x60\x60`;
  await fs.writeFile(file, raw);
  await page.setViewportSize({ width, height: 1000 });
  await page.goto(route);
  const code = page.locator(width > 700 ? '.cm-content' : '.code-fallback .code-source code');
  const lines = code.locator(width > 700 ? ':scope > .cm-line' : ':scope > .line');
  await expect(code.locator('.missing-placeholder')).toHaveCount(2);
  await expect(lines).toHaveCount(5);
  const geometry = await lines.evaluateAll(nodes => nodes.map(line => {
    const clone = line.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.missing-placeholder-raw').forEach(node => node.remove());
    const badge = line.querySelector('.missing-placeholder-label');
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
    const visible: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (!node.parentElement?.closest('.missing-placeholder-raw') && node.textContent) visible.push(node as Text);
    const top = (node: Node) => { const range = document.createRange(); range.selectNodeContents(node); return range.getBoundingClientRect().top; };
    return { text: clone.textContent, height: line.getBoundingClientRect().height, baselineDifference: badge ? top(badge.lastChild!) - top(visible.at(-1)!) : 0 };
  }));
  expect(geometry[3].text).toBe('echo "备注：optional"');
  expect(geometry[4].text).toBe('echo "后续：tail"');
  expect(geometry[3].height).toBeCloseTo(geometry[0].height, 0);
  expect(geometry[4].height).toBeCloseTo(geometry[0].height, 0);
  expect(Math.abs(geometry[3].baselineDifference)).toBeLessThan(0.5);
  expect(Math.abs(geometry[4].baselineDifference)).toBeLessThan(0.5);
  await page.locator('.copy-code').click();
  expect(await clipboard(page)).toContain('echo "备注：@optional@"');
  expect(await (await request.get(`raw/${name}.md`)).text()).toBe(raw);
  await page.getByRole('region', { name: '代码参数', exact: true }).getByLabel('host', { exact: true }).fill('changed-host-length');
  await expect.poll(() => lines.nth(3).evaluate(line => {
    const clone = line.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('.missing-placeholder-raw').forEach(node => node.remove());
    return clone.textContent;
  })).toBe('echo "备注：optional"');
  await page.screenshot({ path: `test-results/missing-placeholder-crlf-${width}.png` });
});

for (const width of [1440, 390]) test(`未填写标记 ${width}px 显示类型与名称，填写清空和复制保留原始占位符`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.goto(route);
  const code = page.locator(width > 700 ? '.cm-content' : '.code-fallback .code-source code');
  const badges = code.locator('.missing-placeholder');
  const form = page.getByRole('region', { name: '代码参数', exact: true });
  await expect(badges).toHaveCount(5);
  await expect(badges.first()).toHaveCSS('color', 'rgb(185, 28, 28)');
  await expect(badges.first()).toHaveCSS('background-color', 'rgb(254, 242, 242)');
  await expect(badges.first().locator('svg')).toHaveCount(1);
  await expect(badges.first().locator('.missing-placeholder-label')).toHaveText('name');
  await expect(code.locator('.missing-placeholder[data-placeholder-name="zero"]')).toHaveCount(0);
  await expect(code.locator('.missing-placeholder[data-placeholder-name="empty"]')).toHaveCount(0);
  await page.locator('.copy-code').click();
  const baseline = await clipboard(page);
  expect(baseline).toContain('const name = "@name:text[填写名称]@";');
  expect(baseline).toContain('const preset = "ready";');
  expect(baseline).toContain('const empty = "";');
  expect(baseline).toContain('const zero = "0";');
  // Ordinary selection copy must use the code, not the badge's visual name.
  if (width > 700) {
    await code.click();
    await page.keyboard.press('Control+a');
  } else {
    await code.click();
    await code.evaluate(node => {
      const range = document.createRange(); range.selectNodeContents(node);
      const selection = document.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
    });
  }
  await page.keyboard.press('Control+c');
  expect(await clipboard(page)).toBe(baseline);
  if (width <= 700) {
    await badges.first().locator('.missing-placeholder-label').evaluate(node => {
      const range = document.createRange(); range.selectNodeContents(node);
      const selection = document.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
    });
    await page.keyboard.press('Control+c');
    expect(await clipboard(page)).toBe('@name:text[填写名称]@');
  }
  await form.getByLabel('preset', { exact: true }).fill('a much longer replacement');
  await form.getByLabel('name', { exact: true }).fill('alice');
  await expect(code.locator('.missing-placeholder[data-placeholder-name="name"]')).toHaveCount(0);
  await form.getByLabel('n', { exact: true }).fill('0');
  await expect(code.locator('.missing-placeholder[data-placeholder-name="n"]')).toHaveCount(0);
  await form.getByLabel('check', { exact: true }).fill('bad');
  await expect(form.getByLabel('check', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(code.locator('.missing-placeholder[data-placeholder-name="check"]')).toHaveCount(0);
  await form.getByLabel('literal', { exact: true }).fill('@other@');
  await expect(code.locator('.missing-placeholder[data-placeholder-name="other"]')).toHaveCount(0);
  await form.getByLabel('name', { exact: true }).fill('');
  await expect(code.locator('.missing-placeholder[data-placeholder-name="name"]')).toHaveCount(2);
  await page.locator('.copy-code').click();
  expect(await clipboard(page)).toContain('const name = "@name:text[填写名称]@";');
  await form.getByRole('button', { name: '重置参数' }).click();
  await expect(badges).toHaveCount(5);
  await page.keyboard.down('Control');
  await page.locator('.code-copy-overlay').click();
  await page.keyboard.up('Control');
  expect(await clipboard(page)).toBe(baseline);
  await page.getByRole('button', { name: '展开代码', exact: true }).click();
  await expect(badges).toHaveCount(5);
  await page.getByRole('button', { name: '开启自动换行', exact: true }).click();
  await expect(badges).toHaveCount(5);
  await code.click({ position: { x: 5, y: 5 } });
  await page.screenshot({ path: `test-results/missing-placeholder-${width}.png` });
});

for (const width of [1440, 390]) test(`Markdown 预览同步标记，HTML 预览不注入，多行声明 ${width}px 保持原始复制`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.goto(route);
  await page.getByRole('tab', { name: 'Markdown', exact: true }).click();
  const preview = page.locator('.markdown-preview');
  await expect(preview.getByRole('heading', { name: 'title', exact: true })).toBeVisible();
  await expect(preview.locator('.missing-placeholder')).toHaveCount(5);
  const inline = preview.locator('code').filter({ hasText: '.xlsx' });
  await expect(inline.locator('.missing-placeholder')).toHaveCount(2);
  await page.keyboard.down('Control');
  await inline.click();
  await page.keyboard.up('Control');
  expect(await clipboard(page)).toBe('@date:date(YYYYMMDD)[e.g. 2026-10-10]@_@model:text[e.g. XGB248-88eac]@.xlsx');
  await preview.locator('.preview-copy').click();
  expect(await clipboard(page)).toBe('@inside:text@');
  await preview.locator('pre code').evaluate(node => {
    const range = document.createRange(); range.selectNodeContents(node);
    const selection = document.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
  });
  await page.keyboard.press('Control+c');
  expect(await clipboard(page)).toBe('@inside:text@');
  await inline.evaluate(node => {
    const label = node.querySelector('.missing-placeholder-label')!;
    const range = document.createRange(); range.selectNodeContents(label);
    const selection = document.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
  });
  await page.keyboard.press('Control+c');
  expect(await clipboard(page)).toBe('@date:date(YYYYMMDD)[e.g. 2026-10-10]@');
  await page.getByRole('region', { name: '代码参数', exact: true }).getByLabel('model', { exact: true }).fill('XGB');
  await expect(inline.locator('[data-placeholder-name="model"]')).toHaveCount(0);
  await page.getByRole('region', { name: '代码参数', exact: true }).getByLabel('model', { exact: true }).fill('');
  await expect(inline.locator('[data-placeholder-name="model"]')).toHaveCount(1);
  await page.screenshot({ path: `test-results/markdown-missing-placeholder-${width}.png` });
  await page.getByRole('button', { name: '查看源代码', exact: true }).click();
  await expect(page.locator('.code-view:not(.is-inactive) .missing-placeholder')).toHaveCount(5);
  await page.getByRole('tab', { name: 'HTML', exact: true }).click();
  const frame = page.frameLocator('.html-preview iframe');
  await expect(frame.getByText('@caption:text@', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '查看源代码', exact: true }).click();
  await expect(page.locator('.code-view:not(.is-inactive) .missing-placeholder')).toHaveCount(1);
  await page.getByRole('tab', { name: '多行声明', exact: true }).click();
  await expect(page.locator('.code-view:not(.is-inactive) .missing-placeholder')).toHaveCount(1);
  await expect(page.locator(width > 700 ? '.cm-content > .cm-line' : '.code-fallback .line-numbers > span')).toHaveCount(2);
  await page.locator('.copy-code').click();
  expect(await clipboard(page)).toBe('before @multi:text[第一行说明\n第二行说明]@ after');
  const code = page.locator(width > 700 ? '.cm-content' : '.code-fallback .code-source code');
  await code.click();
  if (width > 700) await page.keyboard.press('Control+a');
  else await code.evaluate(node => {
    const range = document.createRange(); range.selectNodeContents(node);
    const selection = document.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
  });
  await page.keyboard.press('Control+c');
  expect(await clipboard(page)).toBe('before @multi:text[第一行说明\n第二行说明]@ after');
});
