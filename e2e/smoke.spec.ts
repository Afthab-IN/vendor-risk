import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Every test runs against `vite preview`, which serves the same headers as vercel.json,
// so the app is exercised under the production Content Security Policy. Any console error,
// page error or CSP violation fails the test.

type Watched = Page & { __errors: string[] };

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  (page as Watched).__errors = errors;
});

test.afterEach(async ({ page }) => {
  expect((page as Watched).__errors).toEqual([]);
});

const lead = (page: Page) => page.locator('main h1').first();

test('front page leads with the BAA gaps and explains itself', async ({ page }) => {
  await page.goto('/');
  await expect(lead(page)).toHaveText('Five vendors handle patient data without a signed BAA');
  await expect(page.getByRole('heading', { name: 'Start here' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lumen Fax Cloud' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Got it, hide this' }).click();
  await expect(page.getByRole('heading', { name: 'Start here' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Start here' })).toHaveCount(0);
  await page.getByRole('link', { name: 'What is this?' }).click();
  await expect(page.getByRole('heading', { name: 'Start here' })).toBeVisible();
});

test('a fax service that keeps an archive needs a BAA, a plain carrier does not', async ({ page }) => {
  await page.goto('/vendors/V-006');
  await expect(page.getByRole('heading', { name: 'Lumen Fax Cloud', level: 1 })).toBeVisible();
  await expect(page.getByTestId('baa-verdict')).toHaveText('Yes, a BAA is required');
  await expect(page.getByText(/conduit exception does not apply/)).toBeVisible();
  await expect(page.getByTestId('baa-position')).toHaveText('No BAA');

  await page.goto('/vendors/V-007');
  await expect(page.getByTestId('baa-verdict')).toHaveText('No BAA required');
  await expect(page.getByText(/conduit/).first()).toBeVisible();
});

test('recording a signed BAA closes the gap everywhere', async ({ page }) => {
  await page.goto('/vendors/V-006');
  await page.getByRole('button', { name: 'Send BAA for signature' }).click();
  await expect(page.getByTestId('baa-position')).toHaveText('Requested');

  await page.getByRole('button', { name: 'Record signed BAA' }).click();
  const form = page.getByRole('form', { name: 'Record signed BAA' });
  await form.getByLabel('Breach notice window (days)').fill('5');
  await form.getByRole('button', { name: 'Save signed BAA' }).click();
  await expect(page.getByTestId('baa-position')).toHaveText('In place');
  await expect(page.getByRole('list', { name: 'Clause checklist' }).getByRole('listitem')).toHaveCount(15);
  await expect(page.getByText('BAA signed').first()).toBeVisible();

  await page.getByRole('link', { name: 'Front page', exact: true }).click();
  await expect(lead(page)).toHaveText('Four vendors handle patient data without a signed BAA');
});

test('a BAA missing required clauses is flagged as a gap', async ({ page }) => {
  await page.goto('/vendors/V-009');
  await expect(page.getByTestId('baa-position')).toHaveText('Clause gaps');
  await expect(page.getByText(/Subcontractors that handle PHI.*: missing/)).toBeVisible();
  await expect(page.getByText(/Longer than the 60-day outer limit/)).toBeVisible();
});

test('answering the questionnaire changes the control score', async ({ page }) => {
  await page.goto('/vendors/V-006');
  const score = page.getByTestId('q-score');
  const before = Number(await score.textContent());
  const row = page.locator('[data-question="D5"]');
  await row.getByRole('button', { name: 'Yes' }).click();
  await expect(row.getByRole('button', { name: 'Yes' })).toHaveAttribute('aria-pressed', 'true');
  await expect(score).not.toHaveText(String(before));
  expect(Number(await score.textContent())).toBeGreaterThan(before);
});

test('a review needs a note unless approved, and clears the overdue flag', async ({ page }) => {
  await page.goto('/vendors/V-025');
  await expect(page.getByTestId('review-state')).toContainText('Overdue');
  const form = page.getByRole('form', { name: 'Record a review' });
  await form.getByLabel('Outcome').selectOption('rejected');
  await form.getByRole('button', { name: 'Record review' }).click();
  await expect(form.getByRole('alert')).toBeVisible();

  await form.getByLabel('Outcome').selectOption('approved-with-conditions');
  await form.getByLabel('Findings and conditions').fill('Sign the BAA before the next survey wave.');
  await form.getByRole('button', { name: 'Record review' }).click();
  await expect(page.getByTestId('review-state')).not.toContainText('Overdue');
  await expect(page.getByText('Sign the BAA before the next survey wave.').first()).toBeVisible();
});

test('offboarding runs its steps in order before the relationship can close', async ({ page }) => {
  await page.goto('/vendors/V-041');
  const close = page.getByRole('button', { name: 'Close the relationship' });
  await expect(close).toBeDisabled();
  await expect(
    page.getByRole('button', { name: /Mark ".*Certificate of destruction.*" done/i }),
  ).toBeDisabled();

  for (let i = 0; i < 10; i++) {
    const ready = page.locator('.steps button:enabled');
    if ((await ready.count()) === 0) break;
    await ready.first().click();
  }
  await expect(close).toBeEnabled();
  await close.click();
  await expect(page.getByTestId('offboard-progress')).toContainText('Records kept until');
  await expect(page.getByTestId('baa-position')).toHaveText('Closed');
});

test('a new vendor is checked, tiered and added to the register', async ({ page }) => {
  await page.goto('/vendors/new');
  await page.getByRole('button', { name: 'Add to the register' }).click();
  const name = page.getByLabel('Vendor name');
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toBeFocused();

  await name.fill('Riverbend Imaging Reads');
  await page.getByRole('textbox', { name: /^Service/ }).fill('Overnight radiology reads');
  await page.getByLabel('Cedarline owner').fill('Grace Nakamura');
  await expect(page.getByTestId('preview-baa')).toContainText('Not required');
  await page.getByRole('checkbox', { name: 'PHI' }).check();
  await page.getByRole('checkbox', { name: 'Receives PHI' }).check();
  await page.getByRole('checkbox', { name: 'ChartWell EHR' }).check();
  await page.getByLabel('Connection to Cedarline').selectOption('api');
  await expect(page.getByTestId('preview-baa')).toContainText('Required');
  await page.getByRole('button', { name: 'Add to the register' }).click();

  await expect(page).toHaveURL(/\/vendors\/V-043$/);
  await expect(page.getByRole('heading', { name: 'Riverbend Imaging Reads', level: 1 })).toBeVisible();
  await expect(page.getByTestId('baa-position')).toHaveText('No BAA');
  await page.goto('/vendors?q=Riverbend');
  await expect(page.getByText('Showing 1 of 43 vendors')).toBeVisible();
});

test('register filters, sorts and exports the vendor register', async ({ page }) => {
  await page.goto('/vendors?baa=gap');
  await expect(page.getByText(/Showing 5 of/)).toBeVisible();
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.getByText('Showing 41 of 42 vendors')).toBeVisible();
  await page.getByLabel('Search').fill('shred');
  await expect(page.getByText(/Showing 1 of/)).toBeVisible();
  await page.getByLabel('Search').fill('zzz nothing');
  await expect(page.getByText(/No vendor matches these filters/)).toBeVisible();
  await page.getByRole('button', { name: 'Clear' }).click();

  const [csv] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /CSV/ }).click(),
  ]);
  expect(csv.suggestedFilename()).toMatch(/^cedarline-vendor-register-\d{4}-\d{2}-\d{2}\.csv$/);
  const body = readFileSync((await csv.path()) ?? '', 'utf8');
  expect(body.split('\n')[0]).toContain('BAA required');
  expect(body.trim().split('\n').length).toBeGreaterThan(40);

  await page.goto('/vendors/V-006');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Vendor file' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('V-006-lumen-fax-cloud.json');
});

test('demo date moves forward and back, and reset restores the seed', async ({ page }) => {
  await page.goto('/vendors/V-006');
  await page.getByRole('button', { name: 'Send BAA for signature' }).click();
  await expect(page.getByTestId('baa-position')).toHaveText('Requested');

  await page.getByRole('button', { name: '+30 days' }).click();
  await expect(page.getByText('(demo date, 30 days ahead)')).toBeVisible();
  await page.getByRole('button', { name: 'Back to today' }).click();
  await expect(page.getByText(/demo date/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Click again to reset' }).click();
  await expect(page.getByText('Demo data reset to the seeded Cedarline register.')).toBeVisible();
  await expect(page.getByTestId('baa-position')).toHaveText('No BAA');
});

test('BAA page, calendar and data-flow map tell the same story', async ({ page }) => {
  await page.goto('/baa');
  await expect(page.getByRole('heading', { name: 'When is a BAA required?' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'PHI shared without a current BAA' })).toBeVisible();
  await expect(page.getByText(/24 vendors need a BAA/)).toBeVisible();

  await page.goto('/calendar');
  await expect(lead(page)).toHaveText('Reviews and renewals');
  await expect(page.getByRole('heading', { name: 'Offboarding in progress' })).toBeVisible();

  await page.goto('/data-flow');
  await expect(page.locator('.flow-svg')).toBeVisible();
  await expect(page.locator('.flow-edge.gap').first()).toBeVisible();
  await page.getByRole('link', { name: /^Lumen Fax Cloud:/ }).focus();
  await expect(page.locator('.flow-edge.lit').first()).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/vendors\/V-006$/);
});

test('board report prints without controls', async ({ page }) => {
  await page.goto('/board');
  await expect(page.getByRole('heading', { name: 'Actions for the committee' })).toBeVisible();
  await expect(page.getByText(/Harborview Shredding: re-paper the BAA/)).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: /Print/ })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Third-party risk at Cedarline Health' })).toBeVisible();
});

test('unknown routes and vendors show a friendly page', async ({ page }) => {
  await page.goto('/no-such-place');
  await expect(lead(page)).toHaveText('This page is not in the register');
  await page.getByRole('link', { name: 'Back to the front page' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto('/vendors/V-999');
  await expect(lead(page)).toHaveText('No vendor with the ID V-999');
});

test.describe('phone width', () => {
  test.use({ viewport: { width: 375, height: 812 } });
  for (const path of [
    '/',
    '/vendors',
    '/vendors/V-006',
    '/vendors/new',
    '/baa',
    '/calendar',
    '/data-flow',
    '/board',
  ]) {
    test(`no sideways page scroll on ${path}`, async ({ page }) => {
      await page.goto(path);
      await lead(page).waitFor();
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(375);
    });
  }
});

test('the preview server sends the production CSP and the app runs under it', async ({ page }) => {
  const res = await page.goto('/');
  const headers = res?.headers() ?? {};
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['content-security-policy']).toContain("style-src 'self'");
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('no-referrer');
  await expect(lead(page)).toBeVisible();
  for (const path of ['/vendors/V-006', '/data-flow', '/board', '/vendors/new']) {
    await page.goto(path);
    await expect(lead(page)).toBeVisible();
  }
});

test('built HTML has no inline scripts or styles, so the strict CSP holds', () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/g)];
  expect(inline).toEqual([]);
  expect(html).not.toMatch(/\sstyle="/);
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    headers: { headers: { key: string; value: string }[] }[];
  };
  const csp = vercel.headers[0]?.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
  expect(csp).toContain("frame-ancestors 'none'");
});
