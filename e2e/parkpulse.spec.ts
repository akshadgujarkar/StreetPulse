import { expect, test } from '@playwright/test';

test.describe('ParkPulse core flows', () => {
  test('runs the Nagpur demo end-to-end with area presets, trip, and expiry notification', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Choose your vehicle' })).toBeVisible();
    await page.getByRole('button', { name: 'Two-wheeler' }).click();

    await expect(page.getByText('Demo data').first()).toBeVisible();
    // Phones open map-first with the list collapsed
    await page.getByRole('button', { name: 'Expand parking recommendations' }).click();
    await expect(page.getByRole('button', { name: 'Dharampeth' })).toBeVisible();

    // Verify How It Works guide opens cleanly
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Guide' }).click();
    await expect(page.getByRole('heading', { name: 'How ParkPulse works' })).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();

    // Switch static area preset to Dharampeth (Law College)
    await page.getByRole('button', { name: 'Dharampeth' }).click();
    const list = page.getByRole('region', { name: 'Recommended parking zones' });
    await expect(list.getByRole('button', { name: /Jagat Plaza Parking Lot/ })).toBeVisible();
    // Same zone is also a chip on the map
    await expect(
      page.getByLabel('Nagpur parking map').locator('..').getByRole('button', { name: /Jagat Plaza Parking Lot/ }),
    ).toBeVisible();

    // Open sheet, verify zone-polygon mapping label, submit report, and run full trip -> Parked -> End timer -> Expiry notification -> I am leaving
    await list.getByRole('button', { name: /Jagat Plaza Parking Lot/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText(/^Legal parking/)).toBeVisible();
    await sheet.getByText('More about this zone').click();
    await expect(sheet.getByText('Zone polygon only (individual spaces not mapped)')).toBeVisible();
    await sheet.getByRole('button', { name: 'Plenty' }).click();
    await expect(sheet.getByText(/Report added/)).toBeVisible();

    await sheet.getByRole('button', { name: 'Go', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Did you find parking at Jagat Plaza Parking Lot?' }),
    ).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: 'Parked', exact: true }).click();
    await expect(page.getByLabel('Current parked location')).toBeVisible();

    // Trigger stay timer expiration immediately and verify notification banner + leaving update
    await page.getByRole('button', { name: 'End timer now' }).click();
    await expect(page.getByText(/Stay timer ended at/).first()).toBeVisible();
    await page.getByRole('button', { name: 'I am leaving' }).click();
    await expect(page.getByText(/zone availability updated in the live Nagpur feed/).first()).toBeVisible();

  });

  test('renders privacy and terms pages', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'ParkPulse Privacy Notice' })).toBeVisible();

    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: 'ParkPulse Terms of Use' })).toBeVisible();
  });
});
