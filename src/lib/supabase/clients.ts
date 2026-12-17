import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicSupabaseEnv, getServiceRoleKey } from './env';

export function createAnonClient(): SupabaseClient {
  const { url, anonKey } = getPublicSupabaseEnv();
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createAuthenticatedClient(accessToken: string): SupabaseClient {
  const { url, anonKey } = getPublicSupabaseEnv();
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  });
}

export function createServiceClient(): SupabaseClient {
  const { url } = getPublicSupabaseEnv();
  const serviceKey = getServiceRoleKey();
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
