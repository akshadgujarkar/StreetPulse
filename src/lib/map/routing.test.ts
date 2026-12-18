import { describe, expect, it } from 'vitest';
import { fetchDrivingRoute, pointAlongRoute } from './routing';

describe('driving route helpers', () => {
  it('reads a road geometry from the routing response', async () => {
    const coordinates = [
      [79.08, 21.14],
      [79.081, 21.141],
      [79.082, 21.142],
    ] as const;
    const route = await fetchDrivingRoute(
      { lng: 79.08, lat: 21.14 },
      { lng: 79.082, lat: 21.142 },
      async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          code: 'Ok',
          routes: [{ geometry: { coordinates } }],
        }),
      }),
    );

    expect(route).toEqual(coordinates);
  });

  it('moves along the route polyline instead of a straight endpoint line', () => {
    const route = [
      [0, 0],
      [0, 10],
      [10, 10],
    ] as const;

    expect(pointAlongRoute(route, 0)).toEqual({ lng: 0, lat: 0 });
    expect(pointAlongRoute(route, 0.5)).toEqual({ lng: 0, lat: 10 });
    expect(pointAlongRoute(route, 0.75)).toEqual({ lng: 5, lat: 10 });
    expect(pointAlongRoute(route, 1)).toEqual({ lng: 10, lat: 10 });
  });
});
