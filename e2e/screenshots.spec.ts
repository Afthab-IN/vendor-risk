import { test, type Page } from '@playwright/test';

// Writes the README screenshots. Run with `pnpm screenshots`.
const out = (name: string) => `docs/screenshots/${name}.png`;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

async function settle(page: Page) {
  await page.locator('main h1').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

test('front page', async ({ page }) => {
  await page.goto('/');
  await settle(page);
  await page.getByRole('button', { name: 'Got it, hide this' }).click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: out('front-page') });
});

test('vendor file with the BAA determination', async ({ page }) => {
  await page.goto('/vendors/V-006');
  await settle(page);
  await page.locator('.crumbs').evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 24);
  });
  await page.screenshot({ path: out('vendor-baa-determination') });
});

test('data-flow map', async ({ page }) => {
  await page.goto('/data-flow');
  await settle(page);
  await page.locator('.flow-svg').evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 90);
  });
  await page.screenshot({ path: out('data-flow-map') });
});

test('BAA tracker', async ({ page }) => {
  await page.goto('/baa');
  await settle(page);
  await page.screenshot({ path: out('baa-tracker') });
});
