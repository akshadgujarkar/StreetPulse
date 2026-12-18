import { expect, test } from '@playwright/test';

const MOCK_ZONES = {
  zones: [
    {
      id: '11111111-1111-4111-8111-000000000001',
      name: 'Demo: Zero Mile North Curb',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [79.0878, 21.1456],
            [79.0886, 21.1456],
            [79.0886, 21.1458],
            [79.0878, 21.1458],
            [79.0878, 21.1456],
          ],
        ],
      },
      openFrom: null,
      openTo: null,
      feeNote: 'Demo data: Free',
      verifiedAt: '2026-12-01',
      isDemo: true,
      capacity: [
        { group: 'TWO_WHEELER', spaces: 20, classes: ['TWO_WHEELER'] },
        { group: 'FOUR_WHEELER', spaces: 6, classes: ['HATCHBACK', 'SEDAN'] },
      ],
    },
    {
      id: '11111111-1111-4111-8111-000000000005',
      name: 'Demo: Tekdi Road Bay',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [79.0897, 21.146],
            [79.0906, 21.146],
            [79.0906, 21.1462],
            [79.0897, 21.1462],
            [79.0897, 21.146],
          ],
        ],
      },
      openFrom: null,
      openTo: null,
      feeNote: 'Demo data: Free',
      verifiedAt: '2026-12-01',
      isDemo: true,
      capacity: [
        { group: 'FOUR_WHEELER', spaces: 10, classes: ['HATCHBACK', 'SEDAN', 'SUV'] },
      ],
    },
  ],
};

const MOCK_AVAILABILITY = {
  generatedAt: '2026-12-17T12:00:00.000Z',
  items: [
    {
      zoneId: '11111111-1111-4111-8111-000000000001',
      group: 'TWO_WHEELER',
      p: 0.78,
      state: 'LIKELY_FREE',
      confidence: 'MEDIUM',
      latestReportAgeSeconds: 180,
      headingThere: 0,
    },
    {
      zoneId: '11111111-1111-4111-8111-000000000005',
      group: 'FOUR_WHEELER',
      p: 0.52,
      state: 'MAY_BE_TIGHT',
      confidence: 'LOW',
      latestReportAgeSeconds: 300,
      headingThere: 1,
    },
  ],
};

async function mockApi(page: import('@playwright/test').Page) {
  await page.route('**/api/zones?*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_ZONES),
    }),
  );
  await page.route('**/api/availability?*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_AVAILABILITY),
    }),
  );
}

test.describe('ParkPulse core flows', () => {
  test('runs Nagpur Excel static simulation end-to-end with static presets, trip, expiry notification, and proxy fallback', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Choose your vehicle' })).toBeVisible();
    await page.getByRole('button', { name: 'Two-wheeler' }).click();

    await expect(page.getByText('Simulation only').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dharampeth' })).toBeVisible();

    // Verify How It Works guide opens cleanly
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Guide' }).click();
    await expect(page.getByRole('heading', { name: 'How ParkPulse works' })).toBeVisible();
    await page.getByRole('button', { name: 'Got it' }).click();

    // Switch static area preset to Dharampeth (Law College)
    await page.getByRole('button', { name: 'Dharampeth' }).click();
    await expect(page.getByRole('button', { name: /Jagat Plaza Parking Lot/ })).toBeVisible();

    // Open sheet, verify zone-polygon mapping label, submit report, and run full trip -> Parked -> End timer -> Expiry notification -> I am leaving
    await page.getByRole('button', { name: /Jagat Plaza Parking Lot/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Zone polygon only (individual spaces not mapped)')).toBeVisible();
    await sheet.getByRole('button', { name: 'Plenty' }).click();
    await expect(sheet.getByText(/Simulated report added/)).toBeVisible();

    await sheet.getByRole('button', { name: /Drive & Park here/ }).click();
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

    // Open Controls dialog and switch to static Nagpur Proxy fallback dataset
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Controls' }).click();
    await page.getByRole('button', { name: /Excel \(25 Nagpur zones\)/ }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('button', { name: /Proxy Hub:/ }).first()).toBeVisible();
  });

  test('browse in live API mode, switch vehicles, and open zone sheet', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('parkpulse:simulation-state:v2', JSON.stringify({ enabled: false }));
    });
    await mockApi(page);
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Choose your vehicle' })).toBeVisible();
    await page.getByRole('button', { name: 'Two-wheeler' }).click();

    await expect(page.getByText('Demo data').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Demo: Zero Mile North Curb/ })).toBeVisible();

    await page.getByRole('button', { name: /Demo: Zero Mile North Curb/ }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByText('Likely free')).toBeVisible();
    await expect(sheet.getByText(/last report 3 min ago/)).toBeVisible();
    await sheet.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: 'Two-wheeler' }).click();
    await page.getByRole('button', { name: 'SUV' }).click();
    await expect(page.getByRole('button', { name: /Demo: Tekdi Road Bay/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Demo: Zero Mile North Curb/ })).toHaveCount(0);
  });

  test('works when location permission is denied in live mode', async ({ context, page }) => {
    await context.clearPermissions();
    await mockApi(page);
    await page.addInitScript(() => {
      localStorage.setItem('parkpulse:simulation-state:v2', JSON.stringify({ enabled: false }));
      localStorage.setItem('parkpulse:vehicle:v1', 'TWO_WHEELER');
      Object.defineProperty(navigator, 'geolocation', {
        value: {
          watchPosition: (_ok: unknown, err: (e: { code: number; PERMISSION_DENIED: number }) => void) => {
            err({ code: 1, PERMISSION_DENIED: 1 });
            return 1;
          },
          clearWatch: () => {},
          getCurrentPosition: (_ok: unknown, err: (e: { code: number; PERMISSION_DENIED: number }) => void) => {
            err({ code: 1, PERMISSION_DENIED: 1 });
          },
        },
        configurable: true,
      });
    });

    await page.goto('/');
    await page.getByRole('button', { name: 'Allow GPS' }).click();
    await expect(page.getByText('Location denied — move the map to your area.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Demo: Zero Mile North Curb/ })).toBeVisible();
  });

  test('shows last saved zones when offline in live mode', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('parkpulse:simulation-state:v2', JSON.stringify({ enabled: false }));
      localStorage.setItem('parkpulse:vehicle:v1', 'TWO_WHEELER');
      localStorage.setItem(
        'parkpulse:zones-cache:v1',
        JSON.stringify({
          cell: 'teu3z1',
          zones: [
            {
              id: '11111111-1111-4111-8111-000000000001',
              name: 'Demo: Zero Mile North Curb',
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [79.0878, 21.1456],
                    [79.0886, 21.1456],
                    [79.0886, 21.1458],
                    [79.0878, 21.1458],
                    [79.0878, 21.1456],
                  ],
                ],
              },
              openFrom: null,
              openTo: null,
              feeNote: 'Demo data: Free',
              verifiedAt: '2026-12-01',
              isDemo: true,
              capacity: [{ group: 'TWO_WHEELER', spaces: 20, classes: ['TWO_WHEELER'] }],
            },
          ],
        }),
      );
    });
    await page.route('**/api/zones?*', (route) => route.abort());
    await page.route('**/api/availability?*', (route) => route.abort());

    await page.goto('/');
    await expect(page.getByText('Offline — showing last saved zones.')).toBeVisible();
    await expect(page.getByRole('button', { name: /Demo: Zero Mile North Curb/ })).toBeVisible();
  });

  test('shows arrival prompt within 300 m after Go and clears on Did not go in live mode', async ({
    context,
    page,
  }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 21.1457, longitude: 79.0882, accuracy: 12 });
    await mockApi(page);
    await page.addInitScript(() => {
      localStorage.setItem('parkpulse:simulation-state:v2', JSON.stringify({ enabled: false }));
      localStorage.setItem('parkpulse:vehicle:v1', 'TWO_WHEELER');
      localStorage.setItem(
        'parkpulse:active-intent:v1',
        JSON.stringify({
          zoneId: '11111111-1111-4111-8111-000000000001',
          zoneName: 'Demo: Zero Mile North Curb',
          group: 'TWO_WHEELER',
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [79.0878, 21.1456],
                [79.0886, 21.1456],
                [79.0886, 21.1458],
                [79.0878, 21.1458],
                [79.0878, 21.1456],
              ],
            ],
          },
          startedAt: Date.now() - 60_000,
        }),
      );
    });

    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Did you find parking at Demo: Zero Mile North Curb?' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Did not go' }).click();
    await expect(
      page.getByRole('heading', { name: 'Did you find parking at Demo: Zero Mile North Curb?' }),
    ).toHaveCount(0);
  });

  test('renders privacy and terms pages', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.getByRole('heading', { name: 'ParkPulse Privacy Notice' })).toBeVisible();

    await page.goto('/terms');
    await expect(page.getByRole('heading', { name: 'ParkPulse Terms of Use' })).toBeVisible();
  });
});
