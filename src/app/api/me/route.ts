import { NextResponse } from 'next/server';
import { createAnonClient, createServiceClient } from '@/lib/supabase/clients';

export async function DELETE(request: Request) {
  const authHeader = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  const token = match?.[1]?.trim();

  if (!token) {
    return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
  }

  const anon = createAnonClient();
  const { data: userData, error: userErr } = await anon.auth.getUser(token);
  if (userErr || !userData.user) {
    return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 });
  }

  const service = createServiceClient();
  const { error: deleteErr } = await service.auth.admin.deleteUser(userData.user.id);
  if (deleteErr) {
    return NextResponse.json(
      { error: 'DELETE_FAILED', message: 'Could not delete account right now.' },
      { status: 500 },
    );
  }

  return NextResponse.json({ deleted: true });
}
