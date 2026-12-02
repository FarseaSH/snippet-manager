import { test, expect, type Page } from '@playwright/test';

async function centered(page: Page, anchor = '.detail-region') {
  await expect(page.locator('.toast')).toHaveClass(/visible/);
  await expect.poll(async () => {
    const bubble = (await page.locator('.toast').boundingBox())!;
    const area = anchor ? (await page.locator(anchor).boundingBox())! : { x: 0, width: page.viewportSize()!.width };
    return Math.abs(bubble.x + bubble.width / 2 - area.x - area.width / 2);
  }).toBeLessThan(1);
}
test.beforeEach(async ({ context }) => { await context.grantPermissions(['clipboard-read', 'clipboard-write']); });
test('消息对齐正文栏，分栏调整与全屏后跟随，离开正文回退窗口中心', async ({ page }) => {
  await page.goto('snippet/python/files/read-json');
  const copy = page.getByRole('button', { name: '复制当前代码', exact: true });
  await copy.click(); await centered(page);
  await page.getByRole('separator', { name: '调整片段列表宽度', exact: true }).press('ArrowRight');
  await centered(page);
  await expect(page.locator('.toast')).toHaveCSS('bottom', '28px');
  await page.getByRole('button', { name: '展开代码', exact: true }).click();
  await copy.click(); await centered(page);
  await page.getByRole('button', { name: 'Snippet Manager 首页', exact: true }).click();
  await centered(page, '');
});
test('窄屏详情与手机安全区保持居中，长文案限制在正文范围内', async ({ page }) => {
  for (const width of [900, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('snippet/python/files/read-json');
    await page.getByRole('button', { name: '复制当前代码', exact: true }).click();
    await centered(page);
    await page.locator('.toast > span').evaluate(node => { node.textContent = '这是很长的消息文案'.repeat(20); });
    const bubble = (await page.locator('.toast').boundingBox())!;
    const detail = (await page.locator('.detail-region').boundingBox())!;
    expect(bubble.x).toBeGreaterThanOrEqual(detail.x + 15);
    expect(bubble.x + bubble.width).toBeLessThanOrEqual(detail.x + detail.width - 15);
    await expect(page.locator('.toast')).toHaveCSS('pointer-events', 'none');
    await expect(page.locator('.toast')).toHaveAttribute('aria-live', 'polite');
  }
});

test('提示向下淡出时保留文字、图标和尺寸，结束后才清空内容', async ({ page }) => {
  await page.goto('snippet/python/files/read-json');
  await page.getByRole('button', { name: '复制当前代码', exact: true }).click();
  const toast = page.locator('.toast');
  await expect(toast).toHaveCSS('opacity', '1');
  const fading = await toast.evaluate(node => new Promise<{ text: string; icons: number; sameSize: boolean; opacity: number; offsetY: number }>(resolve => {
    const before = node.getBoundingClientRect();
    const leaving = (event: Event) => {
      const transition = event as TransitionEvent;
      if (event.target !== node || transition.propertyName !== 'opacity' || node.classList.contains('visible')) return;
      node.removeEventListener('transitionrun', leaving);
      setTimeout(() => {
        const during = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        resolve({ text: node.textContent ?? '', icons: node.querySelectorAll('svg').length,
          sameSize: during.width === before.width && during.height === before.height,
          opacity: Number(style.opacity), offsetY: new DOMMatrixReadOnly(style.transform).m42 });
      }, 70);
    };
    node.addEventListener('transitionrun', leaving);
  }));
  expect(fading.text).toBe('代码已复制');
  expect(fading.icons).toBe(1);
  expect(fading.sameSize).toBe(true);
  expect(fading.opacity).toBeGreaterThan(0);
  expect(fading.opacity).toBeLessThan(1);
  expect(fading.offsetY).toBeGreaterThan(0);
  expect(fading.offsetY).toBeLessThan(8);
  await expect(toast).toHaveCSS('opacity', '0');
  await expect(toast).toBeEmpty();
});

test('退场时再次复制恢复提示并重新计时，旧清理不会清空新提示', async ({ page }) => {
  await page.goto('snippet/python/files/read-json');
  const copy = page.getByRole('button', { name: '复制当前代码', exact: true });
  const toast = page.locator('.toast');
  await copy.click();
  await expect(toast).toHaveClass(/visible/);
  await page.waitForFunction(() => {
    const node = document.querySelector('.toast');
    return node && !node.classList.contains('visible') && node.textContent === '代码已复制';
  });
  await copy.click();
  await expect(toast).toHaveClass(/visible/);
  // Wait beyond the old exit cleanup while remaining inside the new display period.
  await page.waitForTimeout(350);
  await expect(toast).toHaveClass(/visible/);
  await expect(toast.locator('span')).toHaveText('代码已复制');
  await expect(toast).toBeEmpty({ timeout: 4000 });
});

test('减少动态效果时不平移，停留结束直接隐藏并清空', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('snippet/python/files/read-json');
  await page.getByRole('button', { name: '复制当前代码', exact: true }).click();
  const toast = page.locator('.toast');
  await expect(toast).toHaveClass(/visible/);
  await expect(toast).toHaveCSS('transition-duration', '0s');
  await expect(toast).toBeEmpty({ timeout: 4000 });
  await expect(toast).toHaveCSS('opacity', '0');
});
