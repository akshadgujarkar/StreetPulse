import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpcMock = vi.fn();

vi.mock('@/lib/supabase/clients', () => ({
  createAnonClient: () => ({ rpc: rpcMock }),
}));

import { GET } from './route';

describe('GET /api/zones', () => {
  beforeEach(() => {
    rpcMock.mockReset();
  });

  it('rejects missing or invalid 6-char geohash center with 400', async () => {
    const res1 = await GET(new Request('http://localhost/api/zones'));
    expect(res1.status).toBe(400);

    const res2 = await GET(new Request('http://localhost/api/zones?center=bad!'));
    expect(res2.status).toBe(400);
  });

  it('returns verified zones and long cache headers for a valid center cell', async () => {
    rpcMock.mockResolvedValue({
      data: [{ id: 'z1', name: 'Demo Zone', isDemo: true }],
      error: null,
    });

    const res = await GET(new Request('http://localhost/api/zones?center=teu3z1'));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, s-maxage=300, stale-while-revalidate=3600');
    const body = await res.json();
    expect(body.zones).toHaveLength(1);
    expect(rpcMock).toHaveBeenCalledWith('zones_in_cells', {
      p_cells: expect.arrayContaining(['teu3z1']),
    });
    expect(rpcMock.mock.calls[0][1].p_cells).toHaveLength(9);
  });
});
