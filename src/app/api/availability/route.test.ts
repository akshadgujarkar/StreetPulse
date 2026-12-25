import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.fn();

vi.mock('@/lib/supabase/clients', () => ({
  createServiceClient: () => ({ rpc: rpcMock }),
}));

import { GET } from './route';

describe('GET /api/availability', () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it('rejects bad center geohash with 400', async () => {
    const res = await GET(new Request('http://localhost/api/availability?center=123'));
    expect(res.status).toBe(400);
  });

  it('returns computed estimates, s-maxage=15 cache header, and no user data', async () => {
    rpcMock.mockResolvedValue({
      data: [
        {
          zone_id: 'z1',
          vehicle_group: 'FOUR_WHEELER',
          capacity: 12,
          survey_p: 0.35,
          hist_yes: 0,
          hist_total: 0,
          intents: 1,
          observations: [
            { kind: 'PASSED_WITHOUT_PARKING', ageSeconds: 120 },
            { kind: 'PASSED_WITHOUT_PARKING', ageSeconds: 180 },
            { kind: 'PASSED_WITHOUT_PARKING', ageSeconds: 240 },
          ],
        },
        {
          zone_id: 'z2',
          vehicle_group: 'TWO_WHEELER',
          capacity: 20,
          survey_p: 0.8,
          hist_yes: 0,
          hist_total: 0,
          intents: 0,
          observations: [],
        },
      ],
      error: null,
    });

    const res = await GET(new Request('http://localhost/api/availability?center=teu3z1'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=15');

    const body = await res.json();
    expect(typeof body.generatedAt).toBe('string');
    expect(body.items).toHaveLength(2);
    expect(body.items[0]).toMatchObject({
      zoneId: 'z1',
      group: 'FOUR_WHEELER',
      latestReportAgeSeconds: 120,
      headingThere: 1,
      state: 'UNLIKELY',
    });
    expect(body.items[1]).toMatchObject({
      zoneId: 'z2',
      group: 'TWO_WHEELER',
      state: 'LIKELY',
      confidence: 'low',
      latestReportAgeSeconds: null,
      headingThere: 0,
    });
    expect(JSON.stringify(body)).not.toContain('userId');
    expect(JSON.stringify(body)).not.toContain('user_id');
  });
});
