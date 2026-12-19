'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ParkedSpotRecord } from '@/hooks/useArrivalPrompt';
import type { LiveFix } from '@/hooks/useLocation';
import { buildGoogleMapsDirectionsUrl, pointInsideZone, type ObsKind } from '@/lib/reporting/reports';
import {
  fetchDrivingRoute,
  pointAlongRoute,
  type DrivingRoute,
  type RouteCoordinate,
} from '@/lib/map/routing';
import { NAGPUR_PRESETS } from '@/lib/simulation/nagpurFacilities';
import {
  addSimObservation,
  emitRandomLiveFeedTick,
  getServerSimSnapshot,
  getSimAvailability,
  getSimVerifiedZones,
  readSimState,
  seedInitialLiveFeed,
  setSimIntent,
  subscribeSimState,
  writeSimState,
} from '@/lib/simulation/simClientStore';
import {
  filterAndRankZones,
  findNextRecommendation,
  formatReportAge,
  polygonCenter,
} from '@/lib/zones/filterAndRank';
import { zoneMetric, zoneStatus, type ZoneStatusKey } from '@/lib/zones/presentation';
import { type LatLng, type RankedZone, type VehicleClass } from '@/lib/zones/types';
import { ParkingMap } from './map/ParkingMap';
import { VehiclePicker } from './onboarding/VehiclePicker';
import { ArrivalPrompt } from './prompts/ArrivalPrompt';
import { ParkedBar } from './prompts/ParkedBar';
import { ZoneSheet } from './sheets/ZoneSheet';
import { HowItWorksDialog } from './simulation/HowItWorksDialog';

const VEHICLE_STORAGE_KEY = 'parkpulse:vehicle:v1';
const VEHICLE_CHANGE_EVENT = 'parkpulse:vehicle-change';

const emptySubscribe = () => () => { };

function subscribeVehicleStorage(callback: () => void): () => void {
  window.addEventListener('storage', callback);
  window.addEventListener(VEHICLE_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(VEHICLE_CHANGE_EVENT, callback);
  };
}

function readStoredVehicle(): VehicleClass | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(VEHICLE_STORAGE_KEY);
  if (raw === 'TWO_WHEELER' || raw === 'HATCHBACK' || raw === 'SEDAN' || raw === 'SUV') {
    return raw;
  }
  return null;
}

function saveStoredVehicle(next: VehicleClass): void {
  try {
    localStorage.setItem(VEHICLE_STORAGE_KEY, next);
    window.dispatchEvent(new Event(VEHICLE_CHANGE_EVENT));
  } catch {
    // Ignore storage errors
  }
}

function playSlotExpiryChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    for (const [offset, freq] of [
      [0, 587.33],
      [0.16, 880],
    ] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.08, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.26);
    }
  } catch {
    // Ignore audio context blocks
  }
}

const STATUS_PILL_CLASS: Record<ZoneStatusKey, string> = {
  FREE: 'bg-green-700 text-white border-green-700',
  LIKELY_FREE: 'bg-green-200 text-green-950 border-green-300',
  USUALLY: 'bg-slate-400 text-white border-slate-400',
  TIGHT: 'bg-amber-400 text-amber-950 border-amber-400',
  FULL: 'bg-red-600 text-white border-red-600',
  CLOSED: 'bg-slate-200 text-slate-700 border-slate-300',
};

export function ParkPulseApp() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const vehicle = useSyncExternalStore(subscribeVehicleStorage, readStoredVehicle, () => null);
  const simState = useSyncExternalStore(
    subscribeSimState,
    readSimState,
    getServerSimSnapshot,
  );

  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // Phones open map-first (compact sheet); desktop shows the list sidebar.
  const [recommendationsCollapsed, setRecommendationsCollapsed] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 740px)').matches,
  );
  const [destinationQuery, setDestinationQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mode, setMode] = useState<'near_me' | 'near_destination'>('near_me');
  const [destination, setDestination] = useState<LatLng | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [simArrivalZone, setSimArrivalZone] = useState<RankedZone | null>(null);
  const [fullZoneId, setFullZoneId] = useState<string | null>(null);
  const [simStatus, setSimStatus] = useState<string | null>(null);
  const [simNowMs, setSimNowMs] = useState<number>(0);
  const [slotDurationSeconds, setSlotDurationSeconds] = useState<number>(3600);
  const [drivingCarPos, setDrivingCarPos] = useState<LatLng | null>(null);
  const [drivingZoneName, setDrivingZoneName] = useState<string>('');
  const [tripRoute, setTripRoute] = useState<DrivingRoute | null>(null);
  const [expiryNotifiedSessionStart, setExpiryNotifiedSessionStart] = useState<number | null>(null);

  const pickerDialogRef = useRef<HTMLDialogElement | null>(null);
  const tripRafRef = useRef<number>(0);
  const tripRequestRef = useRef(0);

  useEffect(() => {
    const dlg = pickerDialogRef.current;
    if (!dlg) return;
    if (pickerModalOpen && !dlg.open) dlg.showModal();
    else if (!pickerModalOpen && dlg.open) dlg.close();
  }, [pickerModalOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [moreOpen]);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      seedInitialLiveFeed(Date.now());
      setSimNowMs(Date.now());
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const intervalMs = simState.session ? 1000 : 15_000;
    const init = window.setTimeout(() => setSimNowMs(Date.now()), 0);
    const id = window.setInterval(() => setSimNowMs(Date.now()), intervalMs);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(id);
    };
  }, [hydrated, simState.session]);

  useEffect(() => {
    if (!hydrated) return;
    const id = window.setInterval(() => {
      emitRandomLiveFeedTick(Date.now());
    }, 4500);
    return () => window.clearInterval(id);
  }, [hydrated]);

  useEffect(() => {
    if (!simState.session || simNowMs === 0) return;
    if (
      simNowMs >= simState.session.expiresAtMs &&
      expiryNotifiedSessionStart !== simState.session.startedAtMs
    ) {
      const expiredSession = simState.session;
      const timer = window.setTimeout(() => {
        setExpiryNotifiedSessionStart(expiredSession.startedAtMs);
        writeSimState((prev) => ({ ...prev, workflowStep: 'expired' }));
        setSimStatus(
          `Stay timer ended at ${expiredSession.zoneName}! Tap "I am leaving" below.`,
        );
        playSlotExpiryChime();
        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification('ParkPulse: Parking stay timer ended', {
            body: `Your stay timer at ${expiredSession.zoneName} finished. Tap "I am leaving" to update zone likelihood.`,
          });
        }
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [simState.session, simNowMs, expiryNotifiedSessionStart]);

  useEffect(() => {
    return () => {
      if (tripRafRef.current) cancelAnimationFrame(tripRafRef.current);
    };
  }, []);

  const simLiveFix: LiveFix = useMemo(() => {
    const pos = drivingCarPos ?? simState.staticPosition;
    return {
      lat: pos.lat,
      lng: pos.lng,
      accuracy: 8,
      speed: 0,
      timestamp: 0,
    };
  }, [drivingCarPos, simState.staticPosition]);

  const handleSelectVehicle = useCallback((next: VehicleClass) => {
    setPickerModalOpen(false);
    saveStoredVehicle(next);
  }, []);

  const activeZones = useMemo(() => getSimVerifiedZones(simState), [simState]);

  const activeAvailability = useMemo(() => {
    if (!hydrated || simNowMs === 0) return [];
    return getSimAvailability(simState, simNowMs);
  }, [hydrated, simNowMs, simState]);

  const activeOrigin = simState.staticPosition;
  const activeDestination = mode === 'near_destination' ? destination : null;

  const discovery = useMemo(() => {
    if (!vehicle) {
      return { visibleZones: [], recommendations: [] };
    }
    return filterAndRankZones({
      zones: activeZones,
      availability: activeAvailability,
      vehicle,
      origin: activeOrigin,
      destination: activeDestination,
      limit: 5,
    });
  }, [activeZones, activeAvailability, vehicle, activeOrigin, activeDestination]);

  const selectedZone = useMemo(
    () => discovery.visibleZones.find((z) => z.zone.id === selectedZoneId) ?? null,
    [discovery.visibleZones, selectedZoneId],
  );

  const nextRecommendation = useMemo(() => {
    return findNextRecommendation(discovery.recommendations, fullZoneId);
  }, [fullZoneId, discovery.recommendations]);

  const handlePresetChange = useCallback((presetId: string) => {
    const preset = NAGPUR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    writeSimState((prev) => ({
      ...prev,
      presetId: preset.id,
      staticPosition: preset.coords,
    }));
    setRecenterSignal((n) => n + 1);
  }, []);

  const searchSuggestions = useMemo(() => {
    const q = destinationQuery.trim().toLowerCase();
    if (!q) {
      return NAGPUR_PRESETS.slice(0, 5).map((preset) => ({
        kind: 'preset' as const,
        id: preset.id,
        label: preset.label,
        subtitle: 'Nagpur area',
        coords: preset.coords,
      }));
    }
    const presetHits = NAGPUR_PRESETS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q),
    ).map((preset) => ({
      kind: 'preset' as const,
      id: preset.id,
      label: preset.label,
      subtitle: 'Nagpur area',
      coords: preset.coords,
    }));

    const zoneHits = activeZones
      .filter((z) => z.name.toLowerCase().includes(q))
      .slice(0, 5)
      .map((z) => ({
        kind: 'zone' as const,
        id: z.id,
        label: z.name,
        subtitle: z.feeNote || 'Verified parking zone',
        coords: polygonCenter(z.geometry),
      }));

    return [...presetHits, ...zoneHits].slice(0, 6);
  }, [destinationQuery, activeZones]);

  const handleSelectSearchSuggestion = useCallback(
    (suggestion: {
      kind: 'preset' | 'zone';
      id: string;
      label: string;
      coords: LatLng;
    }) => {
      setSearchFocused(false);
      setDestinationQuery(suggestion.label);
      // Search sets where you are going; your own position stays put (two anchors).
      if (suggestion.kind === 'zone') setSelectedZoneId(suggestion.id);
      setDestination(suggestion.coords);
      setMode('near_destination');
      // Desktop: show the ranked list. Phones stay map-first so the result is visible.
      if (!window.matchMedia('(max-width: 740px)').matches) setRecommendationsCollapsed(false);
    },
    [],
  );

  const handleClearSearch = useCallback(() => {
    setDestinationQuery('');
    setDestination(null);
    setMode('near_me');
    setSearchFocused(false);
  }, []);

  const handleDestinationSearch = useCallback(() => {
    const query = destinationQuery.trim().toLowerCase();
    if (!query) return;
    const first = searchSuggestions[0];
    if (!first) {
      setSimStatus(`No Nagpur area or zone matches "${destinationQuery.trim()}".`);
      return;
    }
    handleSelectSearchSuggestion(first);
  }, [destinationQuery, handleSelectSearchSuggestion, searchSuggestions]);

  const handleSimReport = useCallback(
    (item: RankedZone, kind: Extract<ObsKind, 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL'>) => {
      addSimObservation(item.zone.id, item.group, kind, 'DRIVER');
      setSimStatus(`Updated ${item.zone.name} (${kind.replace('SEEN_', '').toLowerCase()}).`);
    },
    [],
  );

  const startAnimatedTrip = useCallback(
    async (item: RankedZone) => {
      if (tripRafRef.current) {
        cancelAnimationFrame(tripRafRef.current);
      }

      const startPos = simState.staticPosition;
      const endPos = item.center;
      const requestId = ++tripRequestRef.current;
      setTripRoute(null);
      setSimStatus('Finding a road route…');

      let routeCoordinates: RouteCoordinate[];
      try {
        routeCoordinates = await fetchDrivingRoute(startPos, endPos);
      } catch {
        if (requestId === tripRequestRef.current) {
          setSimStatus('Could not find a road route. Please try again.');
        }
        return;
      }
      if (requestId !== tripRequestRef.current) return;

      setSelectedZoneId(null);
      setSimIntent(item.zone.id, item.group);
      setTripRoute({ from: startPos, to: endPos, coordinates: routeCoordinates });
      setDrivingZoneName(item.zone.name);
      writeSimState((prev) => ({
        ...prev,
        workflowStep: 'driving',
        drivingTargetZoneId: item.zone.id,
      }));
      setSimStatus(null);

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const durationMs = reduced ? 100 : 5000;
      const startTime = performance.now();

      const animateStep = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - (1 - t) ** 3;
        setDrivingCarPos(pointAlongRoute(routeCoordinates, eased));

        if (t < 1) {
          tripRafRef.current = requestAnimationFrame(animateStep);
        } else {
          setDrivingCarPos(null);
          setTripRoute(null);
          writeSimState((prev) => ({
            ...prev,
            presetId: 'custom',
            staticPosition: endPos,
            workflowStep: 'arrived',
            drivingTargetZoneId: null,
          }));
          setRecenterSignal((n) => n + 1);
          setSimArrivalZone(item);
        }
      };

      tripRafRef.current = requestAnimationFrame(animateStep);
    },
    [simState.staticPosition],
  );

  const handleAutoSimulateTrip = useCallback(() => {
    const target = discovery.recommendations[0];
    if (!target) {
      setSimStatus('No open parking zones match your selected vehicle here.');
      return;
    }
    void startAnimatedTrip(target);
  }, [discovery.recommendations, startAnimatedTrip]);

  const handleGo = useCallback(async (item: RankedZone) => {
    setSimIntent(item.zone.id, item.group);
    const navTarget = pointInsideZone(item.zone.geometry);
    const url = buildGoogleMapsDirectionsUrl(navTarget, 'driving');
    window.open(url, '_blank', 'noopener,noreferrer');
    setSimStatus(`Opened Google Maps to ${item.zone.name}.`);
  }, []);

  const handleSimArrivalAnswer = useCallback(
    async (choice: 'PARKED' | 'COULD_NOT_PARK' | 'DID_NOT_GO') => {
      if (!simArrivalZone) return { ok: true };
      const target = simArrivalZone;
      setSimArrivalZone(null);

      if (choice === 'DID_NOT_GO') {
        setFullZoneId(null);
        writeSimState((prev) => ({ ...prev, intent: null, workflowStep: 'discover' }));
        return { ok: true };
      }

      addSimObservation(target.zone.id, target.group, choice, 'DRIVER');

      if (choice === 'PARKED') {
        const now = Date.now();
        setExpiryNotifiedSessionStart(null);
        writeSimState((prev) => ({
          ...prev,
          workflowStep: 'parked',
          session: {
            zoneId: target.zone.id,
            zoneName: target.zone.name,
            group: target.group,
            center: target.center,
            geometry: target.zone.geometry,
            durationSeconds: slotDurationSeconds,
            startedAtMs: now,
            expiresAtMs: now + slotDurationSeconds * 1000,
          },
        }));
        setSimNowMs(now);
        setSimStatus(null);
        setFullZoneId(null);
        return { ok: true };
      }

      setFullZoneId(target.zone.id);
      writeSimState((prev) => ({ ...prev, workflowStep: 'discover' }));
      setSimStatus(`Marked ${target.zone.name} full — next best option suggested.`);
      return { ok: true, markedFullZoneId: target.zone.id };
    },
    [simArrivalZone, slotDurationSeconds],
  );

  const handleSimLeaving = useCallback(async () => {
    const sess = simState.session;
    if (!sess) return;
    addSimObservation(sess.zoneId, sess.group, 'LEFT', 'DRIVER');
    writeSimState((prev) => ({
      ...prev,
      session: null,
      workflowStep: 'discover',
    }));
    setSimStatus(`Left ${sess.zoneName} — zone availability updated in the live Nagpur feed.`);
  }, [simState.session]);

  const handleExtendSlot = useCallback((extraSeconds: number) => {
    const now = Date.now();
    writeSimState((prev) => {
      if (!prev.session) return prev;
      const base = Math.max(now, prev.session.expiresAtMs);
      return {
        ...prev,
        workflowStep: 'parked',
        session: {
          ...prev.session,
          durationSeconds: prev.session.durationSeconds + extraSeconds,
          expiresAtMs: base + extraSeconds * 1000,
        },
      };
    });
    setExpiryNotifiedSessionStart(null);
    setSimNowMs(now);
    setSimStatus(`Extended your stay timer by ${extraSeconds}s.`);
  }, []);

  const handleExpireNow = useCallback(() => {
    const now = Date.now();
    writeSimState((prev) => {
      if (!prev.session) return prev;
      return {
        ...prev,
        session: {
          ...prev.session,
          expiresAtMs: now - 100,
        },
      };
    });
    setSimNowMs(now);
  }, []);

  const hasDemoZones = discovery.visibleZones.some((z) => z.zone.isDemo);

  const simParkedRecord: ParkedSpotRecord | null = simState.session
    ? {
      zoneId: simState.session.zoneId,
      zoneName: simState.session.zoneName,
      group: simState.session.group,
      geometry: simState.session.geometry,
      lat: simState.session.center.lat,
      lng: simState.session.center.lng,
      parkedAt: simState.session.startedAtMs,
    }
    : null;

  const activeParkedSpot = simParkedRecord;

  if (!hydrated) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[#f4f7fb] p-4">
        <p className="text-base font-medium text-slate-700">Loading ParkPulse…</p>
      </main>
    );
  }

  if (!vehicle) {
    return (
      <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-[#f4f7fb] p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:22px_22px] opacity-60"
        />
        <div className="relative z-10 flex w-full max-w-md flex-col items-center">
          <VehiclePicker selected={null} onSelect={handleSelectVehicle} />
          <p className="mt-4 text-center text-xs font-medium text-slate-600">
            Follow signs on the road. ParkPulse cannot guarantee a space.
          </p>
        </div>
      </main>
    );
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#f4f7fb]">
      {/* Full-screen 3D Map */}
      <main className="h-full w-full">
        <ParkingMap
          visibleZones={discovery.visibleZones}
          topZones={discovery.recommendations}
          fitKey={`${vehicle}|${recommendationsCollapsed}`}
          liveFix={simLiveFix}
          destination={destination}
          mode={mode}
          selectedZoneId={selectedZoneId}
          recenterSignal={recenterSignal}
          view3D={simState.view3D}
          tripRoute={tripRoute}
          onSelectZone={setSelectedZoneId}
          onDropDestination={setDestination}
        />
      </main>

      {/* Floating Top Bar + Non-overlapping Map Overlay Controls */}
      <header className="safe-header pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-2">
        <div className="pulse-header pointer-events-auto relative z-30 mx-auto flex w-full max-w-[1520px] items-center justify-between gap-3 border border-slate-200/90 bg-white/95 px-3 py-2 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <Image
              src="/header-pin.svg"
              alt=""
              width={34}
              height={39}
              className="h-9 w-8 shrink-0 object-contain min-[741px]:h-[38px] min-[741px]:w-[33px]"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-lg leading-none font-extrabold tracking-tight text-slate-950">
                  ParkPulse
                </h1>
                {hasDemoZones && (
                  <span className="pulse-demo-chip inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold">
                    Demo data
                  </span>
                )}
              </div>
              <p className="mt-1 hidden text-[11px] font-medium leading-none text-slate-500 sm:block">
                Nagpur legal parking finder
              </p>
            </div>
          </div>

          {/* Desktop Destination / Zone Search Combobox */}
          <div className="relative hidden min-w-[240px] max-w-[400px] flex-1 md:block">
            <form
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                handleDestinationSearch();
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 text-sm text-slate-800 transition focus-within:border-blue-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-600/15"
            >
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true">
                <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z" clipRule="evenodd" />
              </svg>
              <input
                aria-label="Destination search"
                value={destinationQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 120)}
                onChange={(event) => {
                  setDestinationQuery(event.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search Nagpur area or parking zone…"
                className="min-w-0 flex-1 bg-transparent font-medium outline-none placeholder:text-slate-400"
              />
              {(destinationQuery || destination) && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear destination search"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-800"
                >
                  ×
                </button>
              )}
            </form>

            {searchFocused && searchSuggestions.length > 0 && (
              <ul
                role="listbox"
                aria-label="Search suggestions"
                className="absolute inset-x-0 top-[calc(100%+6px)] z-30 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl"
              >
                {searchSuggestions.map((item) => (
                  <li key={`${item.kind}:${item.id}`}>
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectSearchSuggestion(item);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left transition hover:bg-slate-100"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{item.label}</p>
                        <p className="truncate text-xs text-slate-500">{item.subtitle}</p>
                      </div>
                      <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                        {item.kind === 'preset' ? 'Area' : 'Zone'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              className="flex min-h-10 min-w-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
            >
              <span>More</span>
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 text-slate-500" aria-hidden="true">
                <path fillRule="evenodd" d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" />
              </svg>
            </button>

            {moreOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+8px)] z-30 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    setGuideOpen(true);
                  }}
                  className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  <span>Guide</span>
                  <span className="text-xs text-slate-400">How it works</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    setPickerModalOpen(true);
                  }}
                  className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  <span>Vehicle type</span>
                  <span className="text-xs text-slate-400">4 classes</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <div className="flex items-center justify-between px-3 py-1.5 text-xs text-slate-500">
                  <Link href="/privacy" onClick={() => setMoreOpen(false)} className="hover:text-slate-900 hover:underline">
                    Privacy
                  </Link>
                  <Link href="/terms" onClick={() => setMoreOpen(false)} className="hover:text-slate-900 hover:underline">
                    Terms
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Mobile Search Bar (flows cleanly below header without fixed magic offsets) */}
        <div className="pointer-events-auto relative z-20 md:hidden">
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              handleDestinationSearch();
            }}
            className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-200/90 bg-white/95 px-3 text-sm text-slate-800 shadow-md backdrop-blur-md"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true">
              <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z" clipRule="evenodd" />
            </svg>
            <input
              aria-label="Destination search"
              value={destinationQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => window.setTimeout(() => setSearchFocused(false), 120)}
              onChange={(event) => {
                setDestinationQuery(event.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search Nagpur area or zone…"
              className="min-w-0 flex-1 bg-transparent font-medium outline-none placeholder:text-slate-400"
            />
            {(destinationQuery || destination) && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear destination search"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                ×
              </button>
            )}
          </form>

          {searchFocused && searchSuggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label="Search suggestions"
              className="absolute inset-x-0 top-[calc(100%+4px)] z-30 overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xl"
            >
              {searchSuggestions.map((item) => (
                <li key={`m:${item.kind}:${item.id}`}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectSearchSuggestion(item);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-slate-100"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">{item.label}</p>
                      <p className="truncate text-xs text-slate-500">{item.subtitle}</p>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                      {item.kind === 'preset' ? 'Area' : 'Zone'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Non-overlapping top overlay row: area rail + live status banners on left, 3D/Recentre on right */}
        <div className="pulse-top-overlay-row relative z-10 mx-auto flex w-full max-w-[1520px] items-start justify-between gap-3">
          <div className="pointer-events-auto flex min-w-0 flex-1 flex-col items-start gap-2">
            <nav aria-label="Nagpur area" className="pulse-area-rail max-w-full">
              {NAGPUR_PRESETS.map((preset) => (
                <button
                  type="button"
                  key={preset.id}
                  aria-pressed={simState.presetId === preset.id}
                  onClick={() => handlePresetChange(preset.id)}
                >
                  {preset.label.split(' (')[0]}
                </button>
              ))}
            </nav>

            <div className="pp-map-legend" aria-label="Map legend">
              <span><i className="pp-legend-strip pp-legend-strip--ok" aria-hidden="true" />Legal parking</span>
              <span><i className="pp-legend-strip pp-legend-strip--no" aria-hidden="true" />Main road · no parking</span>
            </div>

            <div className="flex max-w-full flex-col items-start gap-1.5 sm:max-w-lg">
              {simStatus && (
                <div
                  role={simState.workflowStep === 'expired' ? 'alert' : 'status'}
                  className={`animate-banner flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2 text-xs font-semibold shadow-lg backdrop-blur-md ${simState.workflowStep === 'expired'
                    ? 'border-rose-300 bg-rose-50/95 text-rose-950'
                    : 'border-slate-200 bg-white/95 text-slate-900'
                    }`}
                >
                  <span>{simStatus}</span>
                  <button
                    type="button"
                    onClick={() => setSimStatus(null)}
                    className="min-h-8 shrink-0 rounded-lg px-2 font-bold text-slate-600 underline hover:bg-slate-100 hover:text-slate-950"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="pointer-events-auto flex shrink-0 flex-col gap-1.5">
            <button
              type="button"
              onClick={() => writeSimState((prev) => ({ ...prev, view3D: !prev.view3D }))}
              aria-pressed={simState.view3D}
              className="min-h-11 rounded-xl border border-slate-200/90 bg-white/95 px-3.5 text-xs font-extrabold tracking-wide text-slate-900 shadow-md backdrop-blur-md transition hover:bg-white"
            >
              {simState.view3D ? '3D' : '2D'}
            </button>
            <button
              type="button"
              onClick={() => setRecenterSignal((n) => n + 1)}
              aria-label="Recentre map"
              className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/95 px-3 text-xs font-bold text-slate-900 shadow-md backdrop-blur-md transition hover:bg-white"
            >
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 text-slate-700" aria-hidden="true">
                <path fillRule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0-11a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" clipRule="evenodd" />
              </svg>
              <span>Recentre</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav aria-label="Primary" className="pulse-mobile-nav">
        <button
          type="button"
          onClick={() => {
            setMode('near_me');
            setRecommendationsCollapsed(true);
            setRecenterSignal((n) => n + 1);
          }}
          className={recommendationsCollapsed && !activeParkedSpot ? 'is-active' : ''}
        >
          <span className="nav-icon" aria-hidden="true">⌖</span>
          <small>Map</small>
        </button>
        <button
          type="button"
          aria-current={!recommendationsCollapsed ? 'page' : undefined}
          onClick={() => setRecommendationsCollapsed(false)}
          className={!recommendationsCollapsed && !activeParkedSpot ? 'is-active' : ''}
        >
          <span className="nav-icon" aria-hidden="true">🅿</span>
          <small>Spots</small>
        </button>
        <button
          type="button"
          onClick={() => {
            if (activeParkedSpot) {
              setSimStatus(`Parked at ${activeParkedSpot.zoneName}`);
            } else if (discovery.recommendations[0]) {
              setSelectedZoneId(discovery.recommendations[0].zone.id);
            } else {
              setRecommendationsCollapsed(false);
            }
          }}
          className={activeParkedSpot ? 'is-active' : ''}
        >
          <span className="nav-icon relative" aria-hidden="true">
            ▣
            {activeParkedSpot && (
              <span className="absolute right-1.5 top-1 h-2 w-2 rounded-full bg-emerald-600" />
            )}
          </span>
          <small>Pass</small>
        </button>
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
          className="pulse-mobile-live"
        >
          <span className="nav-icon" aria-hidden="true">?</span>
          <small>Guide</small>
        </button>
      </nav>

      {/* Discovery Sidebar (Desktop) / Bottom Sheet (Mobile) */}
      <div className="safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-10">
        <div className="pointer-events-auto mx-auto max-w-3xl">
          {activeParkedSpot ? (
            <ParkedBar
              spot={activeParkedSpot}
              session={simState.session}
              nowMs={simNowMs}
              onExtendSlot={handleExtendSlot}
              onExpireNow={handleExpireNow}
              onLeaving={handleSimLeaving}
              onDismiss={() =>
                writeSimState((prev) => ({
                  ...prev,
                  session: null,
                  workflowStep: 'discover',
                }))
              }
            />
          ) : simState.workflowStep === 'driving' ? (
            <section
              aria-label="Trip in progress"
              className="animate-banner rounded-3xl border border-blue-200 bg-white/98 p-4 shadow-2xl backdrop-blur-md"
            >
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600 text-blue-600 live-pulse-dot" aria-hidden="true" />
                <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
                  Step 2 of 4 · Navigating in 3D
                </p>
              </div>
              <p className="mt-1.5 text-lg font-extrabold text-slate-950">
                Driving to {drivingZoneName}…
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Your heading-there intent is active so other Nagpur drivers see real demand.
              </p>
            </section>
          ) : (
            <section
              aria-label="Recommended parking zones"
              className="pulse-discovery-panel pulse-scroll p-3.5 backdrop-blur-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold tracking-tight text-slate-950">
                      Find parking
                    </h2>
                    {discovery.recommendations.length > 0 && (
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums text-blue-700">
                        {discovery.recommendations.length}
                      </span>
                    )}
                  </div>
                  {!recommendationsCollapsed && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {mode === 'near_destination'
                        ? destination
                          ? 'Ranked by walk to your destination pin.'
                          : 'Tap anywhere on the map to drop your pin.'
                        : 'Park in marked bays. Keep main roads clear.'}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="Search focus"
                    className="flex rounded-xl border border-slate-200 bg-slate-100/90 p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setMode('near_me')}
                      aria-pressed={mode === 'near_me'}
                      className={`min-h-9 rounded-lg px-2.5 text-xs font-bold transition ${mode === 'near_me'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                        }`}
                    >
                      Near me
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('near_destination')}
                      aria-pressed={mode === 'near_destination'}
                      className={`min-h-9 rounded-lg px-2.5 text-xs font-bold transition ${mode === 'near_destination'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-950'
                        }`}
                    >
                      Destination
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setRecommendationsCollapsed((collapsed) => !collapsed)}
                    aria-expanded={!recommendationsCollapsed}
                    aria-label={
                      recommendationsCollapsed
                        ? 'Expand parking recommendations'
                        : 'Collapse parking recommendations'
                    }
                    className="flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 transition hover:bg-slate-50"
                  >
                    {recommendationsCollapsed ? '↑' : '↓'}
                  </button>
                </div>
              </div>

              {!recommendationsCollapsed && (
                <div className="mt-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Vehicle class
                    </span>
                    <button
                      type="button"
                      onClick={() => setPickerModalOpen(true)}
                      className="text-xs font-bold text-blue-700 underline decoration-blue-200 underline-offset-2 hover:text-blue-900"
                    >
                      All 4 types
                    </button>
                  </div>

                  <div role="group" aria-label="Vehicle type" className="pulse-vehicle-grid">
                    {[
                      { value: 'TWO_WHEELER' as VehicleClass, label: 'Two-wheeler' },
                      { value: 'HATCHBACK' as VehicleClass, label: 'Car' },
                      { value: 'SUV' as VehicleClass, label: 'SUV' },
                    ].map((option, index) => {
                      const activeVehicle =
                        option.value === 'HATCHBACK'
                          ? vehicle !== 'TWO_WHEELER' && vehicle !== 'SUV'
                          : vehicle === option.value;
                      return (
                        <button
                          type="button"
                          key={option.value}
                          aria-pressed={activeVehicle}
                          onClick={() => handleSelectVehicle(option.value)}
                        >
                          <span
                            aria-hidden="true"
                            className="pulse-vehicle-icon"
                            style={{ backgroundPosition: `${index * 50}% center` }}
                          />
                          <small>{option.label}</small>
                        </button>
                      );
                    })}
                  </div>

                  {discovery.recommendations.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAutoSimulateTrip}
                      className="pulse-find-button"
                    >
                      <span>Find best parking</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
              )}

              {!recommendationsCollapsed && (
                <div className="mt-3.5 border-t border-slate-100 pt-3">
                  {discovery.recommendations.length === 0 ? (
                    <div className="rounded-xl bg-slate-50 p-4 text-center">
                      <p className="text-sm font-bold text-slate-900">
                        We have no verified parking here yet.
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Try panning the map or choosing another vehicle type.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="mb-2 flex items-center justify-between">
                        <b className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                          Nearby parking
                        </b>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {activeDestination ? 'Walk to destination' : 'Drive from you'}
                        </span>
                      </div>

                      <ul className="grid auto-cols-[84%] grid-flow-col snap-x snap-mandatory gap-2 overflow-x-auto pb-1 min-[741px]:grid-flow-row min-[741px]:grid-cols-1">
                        {discovery.recommendations.map((item, idx) => {
                          const status = zoneStatus(item);
                          const metric = zoneMetric(item, activeDestination !== null);
                          const isSelected = selectedZoneId === item.zone.id;
                          return (
                            <li key={item.zone.id} className="snap-start">
                              <button
                                type="button"
                                onClick={() => setSelectedZoneId(item.zone.id)}
                                className={`flex min-h-16 w-full flex-col justify-between gap-1.5 rounded-2xl border p-3 text-left transition ${isSelected
                                  ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/15'
                                  : 'border-slate-200/90 bg-slate-50/70 hover:border-blue-200 hover:bg-white hover:shadow-xs'
                                  }`}
                              >
                                <div className="flex w-full items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      {idx === 0 && (
                                        <span className="shrink-0 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-blue-700">
                                          Best match
                                        </span>
                                      )}
                                      <p className="truncate text-sm font-bold text-slate-950">
                                        {item.zone.name}
                                      </p>
                                    </div>
                                  </div>
                                  <span
                                    className="shrink-0 rounded-lg bg-white px-2 py-0.5 text-xs font-extrabold tabular-nums text-slate-900 ring-1 ring-slate-200/90"
                                    title={metric.long}
                                  >
                                    {metric.kind === 'walk' ? '🚶 ' : ''}
                                    {metric.short}
                                  </span>
                                </div>

                                <div className="flex w-full flex-wrap items-center justify-between gap-1.5">
                                  <span
                                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-bold ${STATUS_PILL_CLASS[status.key]}`}
                                  >
                                    <span aria-hidden="true">{status.glyph}</span>
                                    {status.label}
                                  </span>

                                  <span className="text-[11px] font-medium text-slate-500">
                                    ~{item.spaces} {item.group === 'TWO_WHEELER' ? '2W' : '4W'} ·{' '}
                                    {formatReportAge(item.availability?.latestReportAgeSeconds ?? null)}
                                  </span>
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}

                  <p className="mt-2.5 text-center text-[11px] text-slate-400">
                    Follow signs on the road. ParkPulse cannot guarantee a space.
                  </p>
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {/* Dialogs */}
      <dialog
        ref={pickerDialogRef}
        closedby="any"
        onClose={() => setPickerModalOpen(false)}
        aria-labelledby="vehicle-picker-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-transparent p-0"
      >
        <VehiclePicker
          selected={vehicle}
          onSelect={handleSelectVehicle}
          onClose={() => setPickerModalOpen(false)}
          isModal
        />
      </dialog>

      <ZoneSheet
        item={selectedZone}
        hasDestination={activeDestination !== null}
        slotDurationSeconds={slotDurationSeconds}
        onChangeSlotDuration={setSlotDurationSeconds}
        onGo={handleGo}
        onSimulateArrival={startAnimatedTrip}
        onSimReport={handleSimReport}
        onClose={() => setSelectedZoneId(null)}
      />

      <HowItWorksDialog open={guideOpen} onClose={() => setGuideOpen(false)} />

      <ArrivalPrompt
        open={simArrivalZone !== null}
        zoneName={simArrivalZone?.zone.name ?? ''}
        nextRecommendation={nextRecommendation}
        onAnswer={handleSimArrivalAnswer}
        onSelectNext={startAnimatedTrip}
      />
    </div>
  );
}
