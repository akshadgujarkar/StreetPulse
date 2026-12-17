'use client';

import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';
import { hasPublicSupabaseEnv } from '@/lib/supabase/env';
import type { VehicleClass } from '@/lib/zones/types';

export type UserRole = 'DRIVER' | 'ATTENDANT' | 'ADMIN';

export interface AuthState {
  user: User | null;
  role: UserRole;
  loading: boolean;
  signInWithGoogle: () => Promise<string | null>;
  signOut: () => Promise<void>;
  syncVehicleToProfile: (vehicle: VehicleClass) => Promise<void>;
}

export function useAuth(
  localVehicle: VehicleClass | null,
  onSyncVehicleFromProfile: (vehicle: VehicleClass) => void,
): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<UserRole>('DRIVER');
  const [loading, setLoading] = useState(() => hasPublicSupabaseEnv());

  const syncProfile = useCallback(
    async (signedInUser: User) => {
      const supabase = getBrowserSupabaseClient();
      const { data } = await supabase
        .from('profiles')
        .select('vehicle_class, role')
        .eq('id', signedInUser.id)
        .maybeSingle();

      if (data) {
        if (data.role === 'DRIVER' || data.role === 'ATTENDANT' || data.role === 'ADMIN') {
          setRole(data.role);
        }
        if (localVehicle && data.vehicle_class !== localVehicle) {
          await supabase
            .from('profiles')
            .update({ vehicle_class: localVehicle })
            .eq('id', signedInUser.id);
        } else if (!localVehicle && data.vehicle_class) {
          onSyncVehicleFromProfile(data.vehicle_class as VehicleClass);
        }
      }
    },
    [localVehicle, onSyncVehicleFromProfile],
  );

  useEffect(() => {
    if (!hasPublicSupabaseEnv()) {
      return;
    }

    let active = true;
    const supabase = getBrowserSupabaseClient();

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const nextUser = data.session?.user ?? null;
      setUser(nextUser);
      setLoading(false);
      if (nextUser) {
        void syncProfile(nextUser);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        void syncProfile(nextUser);
      } else {
        setRole('DRIVER');
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [syncProfile]);

  const signInWithGoogle = useCallback(async (): Promise<string | null> => {
    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    return error ? error.message : null;
  }, []);

  const signOut = useCallback(async () => {
    const supabase = getBrowserSupabaseClient();
    await supabase.auth.signOut();
  }, []);

  const syncVehicleToProfile = useCallback(
    async (vehicle: VehicleClass) => {
      if (!user) return;
      const supabase = getBrowserSupabaseClient();
      await supabase.from('profiles').update({ vehicle_class: vehicle }).eq('id', user.id);
    },
    [user],
  );

  return {
    user,
    role,
    loading,
    signInWithGoogle,
    signOut,
    syncVehicleToProfile,
  };
}
