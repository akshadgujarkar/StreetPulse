'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from '@/hooks/useLocation';
import { distanceToZoneMeters, type ObsKind } from '@/lib/reporting/reports';
import { submitObservation } from '@/lib/reporting/submitObservation';
import {
  addSimObservation,
  getServerSimSnapshot,
  readSimState,
  subscribeSimState,
} from '@/lib/simulation/simClientStore';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';
import type { GeoJsonPolygon, VehicleGroup } from '@/lib/zones/types';

interface AssignedZone {
  zoneId: string;
  name: string;
  legalStatus: 'DRAFT' | 'VERIFIED' | 'SUSPENDED';
  isDemo: boolean;
  geometry: GeoJsonPolygon;
  groups: Array<{ group: VehicleGroup; capacity: number }>;
}

const noopSync = () => {};

export default function AttendantPage() {
  const auth = useAuth(null, noopSync);
  const location = useLocation();
  const simState = useSyncExternalStore(
    subscribeSimState,
    readSimState,
    getServerSimSnapshot,
  );
  const [zones, setZones] = useState<AssignedZone[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAssigned = useCallback(async () => {
    if (!auth.user || simState.enabled) return;
    setLoadingZones(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data: assignments, error } = await supabase
        .from('zone_attendants')
        .select('zone_id')
        .eq('user_id', auth.user.id);

      if (error || !assignments || assignments.length === 0) {
        setZones([]);
        return;
      }

      const ids = assignments.map((a) => a.zone_id as string);
      const { data: zoneRows } = await supabase
        .from('parking_zones')
        .select('id, name, geom, legal_status, is_demo, zone_capacity(vehicle_group, capacity)')
        .in('id', ids);

      const mapped: AssignedZone[] = (zoneRows ?? []).map((row) => ({
        zoneId: row.id as string,
        name: row.name as string,
        legalStatus: row.legal_status as AssignedZone['legalStatus'],
        isDemo: Boolean(row.is_demo),
        geometry: row.geom as GeoJsonPolygon,
        groups: Array.isArray(row.zone_capacity)
          ? (row.zone_capacity as Array<{ vehicle_group: VehicleGroup; capacity: number }>).map(
              (c) => ({ group: c.vehicle_group, capacity: c.capacity }),
            )
          : [],
      }));
      setZones(mapped);
    } finally {
      setLoadingZones(false);
    }
  }, [auth.user, simState.enabled]);

  useEffect(() => {
    if (!auth.user || simState.enabled) return;
    const timer = window.setTimeout(() => {
      void loadAssigned();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [auth.user, simState.enabled, loadAssigned]);

  const simZones: AssignedZone[] = simState.zones
    .filter((z) => simState.attendantZoneIds.includes(z.id))
    .map((z) => ({
      zoneId: z.id,
      name: z.name,
      legalStatus: z.legalStatus,
      isDemo: z.isDemo,
      geometry: z.geometry,
      groups: z.capacity.map((c) => ({ group: c.group, capacity: c.spaces })),
    }));

  const displayedZones = simState.enabled ? simZones : zones;
  const simAuthorized =
    simState.enabled && (simState.role === 'ATTENDANT' || simState.role === 'ADMIN');

  const handleReport = async (
    zone: AssignedZone,
    group: VehicleGroup,
    kind: Extract<ObsKind, 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL'>,
  ) => {
    if (simState.enabled) {
      addSimObservation(zone.zoneId, group, kind, 'ATTENDANT');
      setFeedback(
        `Simulated 6x attendant update (${kind}) for ${zone.name} (${group === 'TWO_WHEELER' ? '2W' : '4W'}).`,
      );
      return;
    }

    if (!location.liveFix) {
      setFeedback('Allow GPS first so we can verify you are at your assigned zone.');
      location.requestLocation();
      return;
    }

    const key = `${zone.zoneId}:${group}:${kind}`;
    setBusyKey(key);
    setFeedback(null);

    const dist = distanceToZoneMeters(location.liveFix, zone.geometry);
    const res = await submitObservation({
      zoneId: zone.zoneId,
      zoneName: zone.name,
      group,
      kind,
      lat: location.liveFix.lat,
      lng: location.liveFix.lng,
      accuracyM: location.liveFix.accuracy,
      distanceToZoneM: dist,
    });

    setBusyKey(null);
    if (res.ok) {
      setFeedback(`Updated ${zone.name} (${group === 'TWO_WHEELER' ? '2W' : '4W'}).`);
    } else {
      setFeedback(res.message);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div>
          <h1 className="text-xl font-bold text-slate-950">Attendant reporting</h1>
          <p className="text-sm text-slate-600">
            {simState.enabled
              ? 'Static simulation mode (6x attendant weight)'
              : 'Three-tap live updates for assigned zones'}
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-3.5 text-base font-semibold text-slate-900"
        >
          Map
        </Link>
      </header>

      <main className="mx-auto max-w-xl p-4 space-y-4">
        {simState.enabled && !simAuthorized ? (
          <section className="rounded-2xl border border-amber-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-950">Switch simulation role</h2>
            <p className="mt-1 text-base text-slate-700">
              Your simulation role is <span className="font-mono font-semibold">{simState.role}</span>.
              Switch to <strong>Attendant</strong> or <strong>Admin</strong> on the home map bar to
              simulate attendant reports.
            </p>
          </section>
        ) : !simState.enabled && !auth.loading && !auth.user ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-lg font-bold text-slate-950">Sign in required</h2>
            <p className="mt-1 text-base text-slate-700">
              Sign in with your assigned Google account to send attendant updates.
            </p>
            <button
              type="button"
              onClick={() => void auth.signInWithGoogle()}
              className="mt-4 min-h-12 w-full rounded-xl bg-slate-950 px-4 text-base font-semibold text-white"
            >
              Continue with Google
            </button>
          </section>
        ) : (
          <>
            {!simState.enabled && location.status === 'prompt' && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-base text-emerald-950">
                  GPS is needed to verify you are at the assigned stretch.
                </p>
                <button
                  type="button"
                  onClick={location.requestLocation}
                  className="min-h-12 shrink-0 rounded-xl bg-emerald-700 px-4 text-base font-semibold text-white"
                >
                  Allow GPS
                </button>
              </div>
            )}

            {!simState.enabled && location.isWeakGps && (
              <p role="alert" className="rounded-xl bg-amber-50 p-3 text-base text-amber-900">
                GPS accuracy is weak (&gt; 50 m). Step into the open before tapping.
              </p>
            )}

            {feedback && (
              <p role="status" className="rounded-xl bg-slate-900 px-4 py-3 text-base text-white">
                {feedback}
              </p>
            )}

            {!simState.enabled && loadingZones ? (
              <p className="text-base text-slate-700">Loading assigned zones…</p>
            ) : displayedZones.length === 0 ? (
              <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-bold text-slate-950">No assigned zones</h2>
                <p className="mt-1 text-base text-slate-700">
                  Ask an admin to assign your user ID in the Admin editor:
                </p>
                {auth.user && (
                  <p className="mt-2 select-all break-all rounded-lg bg-slate-100 p-2 font-mono text-sm text-slate-900">
                    {auth.user.id}
                  </p>
                )}
              </section>
            ) : (
              <ul className="space-y-4">
                {displayedZones.map((zone) => (
                  <li
                    key={zone.zoneId}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {zone.isDemo && (
                          <span className="mb-1 inline-block rounded bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-900">
                            Demo data
                          </span>
                        )}
                        <h2 className="text-lg font-bold text-slate-950">{zone.name}</h2>
                      </div>
                      <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
                        {zone.legalStatus}
                      </span>
                    </div>

                    {zone.legalStatus !== 'VERIFIED' ? (
                      <p className="mt-2 text-base text-amber-800">
                        Zone is not VERIFIED — reporting is paused.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {zone.groups.map((g) => (
                          <div key={g.group}>
                            <p className="mb-1.5 text-sm font-semibold text-slate-700">
                              {g.group === 'TWO_WHEELER' ? 'Two-wheeler' : 'Four-wheeler'} ({g.capacity}{' '}
                              bays)
                            </p>
                            <div className="grid grid-cols-3 gap-2">
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void handleReport(zone, g.group, 'SEEN_PLENTY')}
                                className="min-h-14 rounded-xl border-2 border-emerald-700 bg-emerald-50 text-base font-bold text-emerald-950 disabled:opacity-60"
                              >
                                Plenty
                              </button>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void handleReport(zone, g.group, 'SEEN_FEW')}
                                className="min-h-14 rounded-xl border-2 border-amber-700 bg-amber-50 text-base font-bold text-amber-950 disabled:opacity-60"
                              >
                                A few
                              </button>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void handleReport(zone, g.group, 'SEEN_FULL')}
                                className="min-h-14 rounded-xl border-2 border-rose-700 bg-rose-50 text-base font-bold text-rose-950 disabled:opacity-60"
                              >
                                Full
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}
