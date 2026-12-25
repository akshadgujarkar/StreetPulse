import { expect, test } from '@playwright/test';

test.describe('ParkPulse core flows', () => {
  test('runs the simulated Driver and Demo screens end-to-end', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Choose your vehicle' })).toBeVisible();
    await page.getByRole('button', { name: 'Two-wheeler' }).click();

    await expect(page.getByText('SIMULATED').first()).toBeVisible();
    // Expand panel if collapsed (mobile)
    const expandBtn = page.getByRole('button', { name: 'Expand parking recommendations' });
    if (await expandBtn.isVisible()) {
      await expandBtn.click();
    }

    // Verify How It Works guide opens cleanly
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Guide' }).click();
    await expect(page.getByRole('heading', { name: 'How ParkPulse works' })).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();

    // Verify Sitabuldi lane list and open lane sheet
    const list = page.getByRole('region', { name: 'Recommended parking lanes' });
    await expect(list.getByRole('button', { name: /Variety Square/ })).toBeVisible();
    await list.getByRole('button', { name: /Variety Square/ }).click();

    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText(/SIMULATED LANE ESTIMATE/)).toBeVisible();
    await sheet.getByText('Lane estimate & manual event simulation').click();
    await sheet.getByRole('button', { name: 'Parked', exact: true }).click();
    await expect(sheet.getByText(/Emitted PARKED event/)).toBeVisible();

    // Simulate trip -> Parked -> I am leaving
    await sheet.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: /Did you find parking at Variety Square/ }),
    ).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Parked', exact: true }).click();
    await expect(page.getByLabel('Current parked location')).toBeVisible();
    await page.getByRole('button', { name: 'I am leaving' }).click();
    await expect(page.getByText(/Emitted LEFT/).first()).toBeVisible();

    // Switch to Demo screen and check side-by-side table, adoption slider, accuracy & triggers
    await page
      .getByRole('group', { name: 'Screen mode' })
      .getByRole('button', { name: 'Demo', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: /Live Estimator vs True Occupancy Demo/ }),
    ).toBeVisible();
    await expect(page.getByLabel('App-user adoption share')).toBeVisible();
    await page.getByRole('button', { name: 'Trigger rush hour' }).click();
    await expect(page.getByText('Rush hour surge active')).toBeVisible();
    await page.getByRole('button', { name: 'Fill lane (non-app)' }).click();
  });

  test('renders privacy and terms pages', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'ParkPulse Privacy Notice' })).toBeVisible();

    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: 'ParkPulse Terms of Use' })).toBeVisible();
  });
});
