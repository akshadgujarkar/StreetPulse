import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUserMock = vi.fn();
const deleteUserMock = vi.fn();

vi.mock('@/lib/supabase/clients', () => ({
  createAnonClient: () => ({ auth: { getUser: getUserMock } }),
  createServiceClient: () => ({ auth: { admin: { deleteUser: deleteUserMock } } }),
}));

import { DELETE } from './route';

describe('DELETE /api/me', () => {
  beforeEach(() => {
    getUserMock.mockReset();
    deleteUserMock.mockReset();
  });

  it('rejects requests without a valid Bearer token', async () => {
    const res = await DELETE(new Request('http://localhost/api/me', { method: 'DELETE' }));
    expect(res.status).toBe(401);
  });

  it('deletes the verified auth user using the service role', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null });
    deleteUserMock.mockResolvedValue({ data: {}, error: null });

    const res = await DELETE(
      new Request('http://localhost/api/me', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer valid-jwt' },
      }),
    );
    expect(res.status).toBe(200);
    expect(deleteUserMock).toHaveBeenCalledWith('user-123');
  });
});
