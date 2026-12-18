'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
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

const noopSync = () => { };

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
    <div className="min-h-dvh bg-[#f4f7fb] text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <Image src="/header-pin.svg" alt="" width={26} height={30} className="h-8 w-7 object-contain" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">
                  Attendant reporting
                </h1>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    simState.enabled
                      ? 'border-blue-200 bg-blue-50 text-blue-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  6x weight
                </span>
              </div>
              <p className="text-xs text-slate-500 sm:text-sm">
                {simState.enabled
                  ? 'Static simulation mode'
                  : 'Three-tap live updates for assigned zones'}
              </p>
            </div>
          </div>

          <Link
            href="/"
            className="inline-flex min-h-10 items-center rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 sm:text-sm"
          >
            ← Map
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
        {simState.enabled && !simAuthorized ? (
          <section className="rounded-3xl border border-amber-200 bg-white p-6 shadow-xs">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-700">
              Role restricted
            </p>
            <h2 className="mt-1 text-lg font-extrabold text-slate-950">Switch simulation role</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Your simulation role is{' '}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-900">
                {simState.role}
              </span>
              . Switch to <strong>Attendant</strong> or <strong>Admin</strong> in Controls on the home map to
              simulate attendant reports.
            </p>
            <Link
              href="/"
              className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800"
            >
              Return to map
            </Link>
          </section>
        ) : !simState.enabled && !auth.loading && !auth.user ? (
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="text-lg font-extrabold text-slate-950">Sign in required</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Sign in with your assigned Google account to send attendant updates.
            </p>
            <button
              type="button"
              onClick={() => void auth.signInWithGoogle()}
              className="mt-4 min-h-12 w-full rounded-2xl bg-slate-950 px-4 text-sm font-bold text-white transition hover:bg-slate-800"
            >
              Continue with Google
            </button>
          </section>
        ) : (
          <>
            {!simState.enabled && location.status === 'prompt' && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
                <p className="text-sm font-medium text-emerald-950">
                  GPS is needed to verify you are at the assigned stretch.
                </p>
                <button
                  type="button"
                  onClick={location.requestLocation}
                  className="min-h-11 shrink-0 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
                >
                  Allow GPS
                </button>
              </div>
            )}

            {!simState.enabled && location.isWeakGps && (
              <p role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm font-medium text-amber-900">
                GPS accuracy is weak (&gt; 50 m). Step into the open before tapping.
              </p>
            )}

            {feedback && (
              <div
                role="status"
                className="animate-banner flex items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-md"
              >
                <span>{feedback}</span>
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  className="rounded-lg px-2 py-1 text-xs font-bold text-slate-300 underline hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            )}

            {!simState.enabled && loadingZones ? (
              <div className="space-y-3">
                <div className="h-36 animate-pulse rounded-3xl bg-slate-200/70" />
                <div className="h-36 animate-pulse rounded-3xl bg-slate-200/70" />
              </div>
            ) : displayedZones.length === 0 ? (
              <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-lg font-extrabold text-slate-950">No assigned zones</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Ask an admin to assign your user ID in the Admin editor:
                </p>
                {auth.user && (
                  <p className="mt-3 select-all break-all rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900">
                    {auth.user.id}
                  </p>
                )}
              </section>
            ) : (
              <ul className="space-y-4">
                {displayedZones.map((zone) => (
                  <li
                    key={zone.zoneId}
                    className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        {zone.isDemo && (
                          <span className="mb-1 inline-block rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                            Demo data
                          </span>
                        )}
                        <h2 className="text-lg font-extrabold tracking-tight text-slate-950">
                          {zone.name}
                        </h2>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${zone.legalStatus === 'VERIFIED'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : zone.legalStatus === 'DRAFT'
                            ? 'border-blue-200 bg-blue-50 text-blue-900'
                            : 'border-rose-200 bg-rose-50 text-rose-900'
                          }`}
                      >
                        {zone.legalStatus}
                      </span>
                    </div>

                    {zone.legalStatus !== 'VERIFIED' ? (
                      <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
                        Zone is not VERIFIED — reporting is paused.
                      </p>
                    ) : (
                      <div className="mt-3.5 space-y-4">
                        {zone.groups.map((g) => (
                          <div key={g.group}>
                            <p className="mb-2 flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-slate-600">
                              <span>{g.group === 'TWO_WHEELER' ? 'Two-wheeler' : 'Four-wheeler'}</span>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 tabular-nums text-slate-700">
                                {g.capacity} bays
                              </span>
                            </p>
                            <div className="grid grid-cols-3 gap-2.5">
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void handleReport(zone, g.group, 'SEEN_PLENTY')}
                                className="min-h-14 rounded-2xl border border-emerald-300 bg-emerald-50/80 text-sm font-extrabold text-emerald-950 transition hover:bg-emerald-100 disabled:opacity-60"
                              >
                                Plenty
                              </button>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void handleReport(zone, g.group, 'SEEN_FEW')}
                                className="min-h-14 rounded-2xl border border-amber-300 bg-amber-50/80 text-sm font-extrabold text-amber-950 transition hover:bg-amber-100 disabled:opacity-60"
                              >
                                A few
                              </button>
                              <button
                                type="button"
                                disabled={busyKey !== null}
                                onClick={() => void handleReport(zone, g.group, 'SEEN_FULL')}
                                className="min-h-14 rounded-2xl border border-rose-300 bg-rose-50/80 text-sm font-extrabold text-rose-950 transition hover:bg-rose-100 disabled:opacity-60"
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
