'use client';

import Image from 'next/image';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useArrivalPrompt, type ParkedSpotRecord } from '@/hooks/useArrivalPrompt';
import { useAuth } from '@/hooks/useAuth';
import { useAvailability } from '@/hooks/useAvailability';
import { useLocation, type LiveFix } from '@/hooks/useLocation';
import { useZones } from '@/hooks/useZones';
import { encodeGeohash6 } from '@/lib/geo/geohash';
import { NAGPUR_CENTER } from '@/lib/map/config';
import { buildGoogleMapsDirectionsUrl, pointInsideZone, type ObsKind } from '@/lib/reporting/reports';
import { NAGPUR_PRESETS } from '@/lib/simulation/nagpurFacilities';
import {
  addSimObservation,
  emitRandomLiveFeedTick,
  getServerSimSnapshot,
  getSimAvailability,
  getSimVerifiedZones,
  readSimState,
  resetSimState,
  seedInitialLiveFeed,
  setSimIntent,
  subscribeSimState,
  writeSimState,
  type SimDataSource,
  type SimRole,
} from '@/lib/simulation/simClientStore';
import {
  filterAndRankZones,
  formatDistance,
  formatReportAge,
  stateLabel,
} from '@/lib/zones/filterAndRank';
import { type LatLng, type RankedZone, type VehicleClass } from '@/lib/zones/types';
import { ParkingMap } from './map/ParkingMap';
import { VehiclePicker } from './onboarding/VehiclePicker';
import { ArrivalPrompt } from './prompts/ArrivalPrompt';
import { ParkedBar } from './prompts/ParkedBar';
import { SignInSheet } from './prompts/SignInSheet';
import { ZoneSheet } from './sheets/ZoneSheet';
import { HowItWorksDialog } from './simulation/HowItWorksDialog';
import { SimSettingsDialog } from './simulation/SimSettingsDialog';

const VEHICLE_STORAGE_KEY = 'parkpulse:vehicle:v1';
const VEHICLE_CHANGE_EVENT = 'parkpulse:vehicle-change';
const INITIAL_CELL = encodeGeohash6(NAGPUR_CENTER.lat, NAGPUR_CENTER.lng);

const emptySubscribe = () => () => {};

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

function dotColorClass(state: string | null, isOpen: boolean): string {
  if (!isOpen) return 'bg-zinc-400';
  if (state === 'LIKELY_FREE') return 'bg-emerald-600';
  if (state === 'MAY_BE_TIGHT') return 'bg-amber-500';
  if (state === 'LIKELY_FULL') return 'bg-rose-600';
  return 'bg-slate-400';
}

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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [recommendationsCollapsed, setRecommendationsCollapsed] = useState(false);
  const [destinationQuery, setDestinationQuery] = useState('');
  const [signInOpen, setSignInOpen] = useState(false);
  const [signInReason, setSignInReason] = useState<string | null>(null);
  const [isPassenger, setIsPassenger] = useState(false);
  const [mode, setMode] = useState<'near_me' | 'near_destination'>('near_me');
  const [destination, setDestination] = useState<LatLng | null>(null);
  const [mapCenter, setMapCenter] = useState<LatLng>(NAGPUR_CENTER);
  const [centerCell, setCenterCell] = useState<string>(INITIAL_CELL);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [simArrivalZone, setSimArrivalZone] = useState<RankedZone | null>(null);
  const [simStatus, setSimStatus] = useState<string | null>(null);
  const [simNowMs, setSimNowMs] = useState<number>(0);
  const [slotDurationSeconds, setSlotDurationSeconds] = useState<number>(15);
  const [drivingCarPos, setDrivingCarPos] = useState<LatLng | null>(null);
  const [drivingZoneName, setDrivingZoneName] = useState<string>('');
  const [tripRoute, setTripRoute] = useState<{ from: LatLng; to: LatLng } | null>(null);
  const [expiryNotifiedSessionStart, setExpiryNotifiedSessionStart] = useState<number | null>(null);

  const pickerDialogRef = useRef<HTMLDialogElement | null>(null);
  const tripRafRef = useRef<number>(0);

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

  const simulationMode = simState.enabled;

  useEffect(() => {
    if (!hydrated || !simulationMode) return;
    const timer = window.setTimeout(() => {
      seedInitialLiveFeed(Date.now());
      setSimNowMs(Date.now());
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hydrated, simulationMode]);

  useEffect(() => {
    if (!hydrated || !simulationMode) return;
    const intervalMs = simState.session ? 1000 : 15_000;
    const init = window.setTimeout(() => setSimNowMs(Date.now()), 0);
    const id = window.setInterval(() => setSimNowMs(Date.now()), intervalMs);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(id);
    };
  }, [hydrated, simulationMode, simState.session]);

  useEffect(() => {
    if (!hydrated || !simulationMode || !simState.liveFeedRunning) return;
    const id = window.setInterval(() => {
      emitRandomLiveFeedTick(Date.now());
    }, 4500);
    return () => window.clearInterval(id);
  }, [hydrated, simulationMode, simState.liveFeedRunning]);

  useEffect(() => {
    if (!simulationMode || !simState.session || simNowMs === 0) return;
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
  }, [simulationMode, simState.session, simNowMs, expiryNotifiedSessionStart]);

  useEffect(() => {
    return () => {
      if (tripRafRef.current) cancelAnimationFrame(tripRafRef.current);
    };
  }, []);

  const handleSyncFromProfile = useCallback((remoteVehicle: VehicleClass) => {
    saveStoredVehicle(remoteVehicle);
  }, []);

  const auth = useAuth(vehicle, handleSyncFromProfile);
  const location = useLocation();
  const { zones: apiZones, loading: zonesLoading, isOfflineFallback, error: zonesError } =
    useZones(centerCell);
  const {
    items: apiAvailability,
    unavailable: availabilityUnavailable,
    refresh: refreshAvailability,
  } = useAvailability(centerCell);

  const simLiveFix: LiveFix | null = useMemo(() => {
    if (!simulationMode) return location.liveFix;
    const pos = drivingCarPos ?? simState.staticPosition;
    return {
      lat: pos.lat,
      lng: pos.lng,
      accuracy: 8,
      speed: 0,
      timestamp: 0,
    };
  }, [simulationMode, location.liveFix, drivingCarPos, simState.staticPosition]);

  const arrival = useArrivalPrompt(
    location.liveFix,
    isPassenger,
    auth.user !== null,
    refreshAvailability,
  );

  const handleSelectVehicle = useCallback(
    (next: VehicleClass) => {
      setPickerModalOpen(false);
      saveStoredVehicle(next);
      void auth.syncVehicleToProfile(next);
    },
    [auth],
  );

  const handleRequireAuth = useCallback((reason: string) => {
    setSignInReason(reason);
    setSignInOpen(true);
  }, []);

  const handleCenterCellChange = useCallback((cell: string, center: LatLng) => {
    setCenterCell(cell);
    setMapCenter(center);
  }, []);

  const activeZones = useMemo(
    () => (simulationMode ? getSimVerifiedZones(simState) : apiZones),
    [simulationMode, simState, apiZones],
  );

  const activeAvailability = useMemo(() => {
    if (!simulationMode) return apiAvailability;
    if (!hydrated || simNowMs === 0) return [];
    return getSimAvailability(simState, simNowMs);
  }, [simulationMode, hydrated, simNowMs, simState, apiAvailability]);

  const activeOrigin = simulationMode
    ? simState.staticPosition
    : (location.rankingOrigin ?? mapCenter);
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
    });
  }, [activeZones, activeAvailability, vehicle, activeOrigin, activeDestination]);

  const selectedZone = useMemo(
    () => discovery.visibleZones.find((z) => z.zone.id === selectedZoneId) ?? null,
    [discovery.visibleZones, selectedZoneId],
  );

  const activeIntentZoneId = simulationMode
    ? simArrivalZone?.zone.id
    : arrival.activeIntent?.zoneId;

  const nextRecommendation = useMemo(() => {
    if (!activeIntentZoneId) return discovery.recommendations[0] ?? null;
    return discovery.recommendations.find((z) => z.zone.id !== activeIntentZoneId) ?? null;
  }, [activeIntentZoneId, discovery.recommendations]);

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

  const handleDestinationSearch = useCallback(() => {
    const query = destinationQuery.trim().toLowerCase();
    if (!query) return;
    const preset =
      NAGPUR_PRESETS.find((item) => item.label.toLowerCase().includes(query)) ??
      NAGPUR_PRESETS.find((item) => item.id.includes(query));
    if (!preset) {
      setSimStatus(`No saved Nagpur destination matches "${destinationQuery.trim()}".`);
      return;
    }
    handlePresetChange(preset.id);
    setDestination(preset.coords);
    setMode('near_destination');
  }, [destinationQuery, handlePresetChange]);

  const handleRoleChange = useCallback((role: SimRole) => {
    writeSimState((prev) => ({ ...prev, role }));
  }, []);

  const handleSimReport = useCallback(
    (item: RankedZone, kind: Extract<ObsKind, 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL'>) => {
      const source = simState.role === 'ATTENDANT' ? 'ATTENDANT' : 'DRIVER';
      addSimObservation(item.zone.id, item.group, kind, source);
      setSimStatus(`Updated ${item.zone.name} (${kind.replace('SEEN_', '').toLowerCase()}).`);
    },
    [simState.role],
  );

  const startAnimatedTrip = useCallback(
    (item: RankedZone) => {
      if (simState.role === 'GUEST') {
        handleRequireAuth('Open Controls and switch Role from Guest to Driver to start a trip.');
        return;
      }

      if (tripRafRef.current) {
        cancelAnimationFrame(tripRafRef.current);
      }

      const startPos = simState.staticPosition;
      const endPos = item.center;
      setSelectedZoneId(null);
      setSimIntent(item.zone.id, item.group);
      setTripRoute({ from: startPos, to: endPos });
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
      const durationMs = reduced ? 100 : 1800;
      const startTime = performance.now();

      const animateStep = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - (1 - t) ** 3;
        setDrivingCarPos({
          lat: startPos.lat + (endPos.lat - startPos.lat) * eased,
          lng: startPos.lng + (endPos.lng - startPos.lng) * eased,
        });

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
    [handleRequireAuth, simState.role, simState.staticPosition],
  );

  const handleAutoSimulateTrip = useCallback(() => {
    const target = discovery.recommendations[0];
    if (!target) {
      setSimStatus('No open parking zones match your selected vehicle here.');
      return;
    }
    startAnimatedTrip(target);
  }, [discovery.recommendations, startAnimatedTrip]);

  const handleGo = useCallback(
    async (item: RankedZone) => {
      if (simulationMode) {
        if (simState.role === 'GUEST') {
          handleRequireAuth('Open Controls and switch Role from Guest to Driver to use Go.');
          return;
        }
        setSimIntent(item.zone.id, item.group);
        const navTarget = pointInsideZone(item.zone.geometry);
        const url = buildGoogleMapsDirectionsUrl(navTarget, 'driving');
        window.open(url, '_blank', 'noopener,noreferrer');
        setSimStatus(`Opened Google Maps to ${item.zone.name}.`);
        return;
      }
      await arrival.startGo(item, auth.user !== null, handleRequireAuth);
    },
    [arrival, auth.user, handleRequireAuth, simState.role, simulationMode],
  );

  const handleSimArrivalAnswer = useCallback(
    async (choice: 'PARKED' | 'COULD_NOT_PARK' | 'DID_NOT_GO') => {
      if (!simArrivalZone) return { ok: true };
      const target = simArrivalZone;
      setSimArrivalZone(null);

      if (choice === 'DID_NOT_GO') {
        writeSimState((prev) => ({ ...prev, intent: null, workflowStep: 'discover' }));
        return { ok: true };
      }

      const source = simState.role === 'ATTENDANT' ? 'ATTENDANT' : 'DRIVER';
      addSimObservation(target.zone.id, target.group, choice, source);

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
        return { ok: true };
      }

      writeSimState((prev) => ({ ...prev, workflowStep: 'discover' }));
      setSimStatus(`Marked ${target.zone.name} full — next best option suggested.`);
      return { ok: true, markedFullZoneId: target.zone.id };
    },
    [simArrivalZone, simState.role, slotDurationSeconds],
  );

  const handleSimLeaving = useCallback(async () => {
    const sess = simState.session;
    if (!sess) return;
    const source = simState.role === 'ATTENDANT' ? 'ATTENDANT' : 'DRIVER';
    addSimObservation(sess.zoneId, sess.group, 'LEFT', source);
    writeSimState((prev) => ({
      ...prev,
      session: null,
      workflowStep: 'discover',
    }));
    setSimStatus(`Left ${sess.zoneName} — zone availability updated in the live Nagpur feed.`);
  }, [simState.role, simState.session]);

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

  const effectiveRole = simulationMode ? simState.role : auth.user ? auth.role : 'GUEST';
  const isSignedIn = effectiveRole !== 'GUEST';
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

  const activeParkedSpot = simulationMode ? simParkedRecord : arrival.parkedSpot;
  const latestFeedEvent = simState.feedEvents[0] ?? null;

  if (!hydrated) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-4">
        <p className="text-base font-medium text-slate-700">Loading ParkPulse…</p>
      </main>
    );
  }

  if (!vehicle) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-slate-100 p-4">
        <VehiclePicker selected={null} onSelect={handleSelectVehicle} />
        <p className="mt-4 text-center text-sm text-slate-600">
          Follow signs on the road. ParkPulse cannot guarantee a space.
        </p>
      </main>
    );
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-slate-100">
      {/* Full-screen 3D Map */}
      <main className="h-full w-full">
        <ParkingMap
          visibleZones={discovery.visibleZones}
          liveFix={simLiveFix}
          destination={destination}
          mode={mode}
          selectedZoneId={selectedZoneId}
          recenterSignal={recenterSignal}
          flyToCenter={simulationMode ? simState.staticPosition : null}
          view3D={simulationMode ? simState.view3D : true}
          tripRoute={tripRoute}
          onSelectZone={setSelectedZoneId}
          onDropDestination={setDestination}
          onCenterCellChange={handleCenterCellChange}
        />
      </main>

      {/* Single clean floating Top Bar */}
      <header className="safe-header pointer-events-none fixed inset-x-0 top-0 z-10">
        <div className="pulse-header pointer-events-auto mx-auto flex max-w-[1500px] items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-lg backdrop-blur-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Image
              src="/header-pin.svg"
              alt=""
              width={34}
              height={39}
              className="h-9 w-8 shrink-0 object-contain min-[741px]:h-[39px] min-[741px]:w-[34px]"
            />
            <div className="min-w-0">
              <h1 className="text-lg leading-none font-bold tracking-tight text-slate-950">ParkPulse</h1>
              <p className="mt-1 hidden text-[11px] leading-none text-slate-500 sm:block">Nagpur parking finder</p>
            </div>
            {hasDemoZones && (
              <span className="pulse-demo-chip inline-block rounded-md px-2 py-1 text-[11px] font-semibold">
                {simulationMode ? 'Simulation only' : 'Demo data'}
              </span>
            )}
          </div>

          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              handleDestinationSearch();
            }}
            className="pulse-header-search hidden min-h-11 min-w-[240px] max-w-[380px] flex-1 items-center rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-600 lg:flex"
          >
            <span aria-hidden="true" className="mr-2">⌕</span>
            <input
              aria-label="Destination search"
              value={destinationQuery}
              onChange={(event) => setDestinationQuery(event.target.value)}
              placeholder="Search destination or landmark"
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-slate-500"
            />
          </form>

          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="pulse-demo-chip hidden min-h-11 items-center gap-2 rounded-lg px-3 text-xs font-semibold sm:flex"
            >
              <span className="h-2 w-2 rounded-full bg-amber-600" aria-hidden="true" />
              {simulationMode ? 'Demo mode' : 'Live / DB'}
            </button>

            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              aria-label="Language"
              className="hidden min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800 md:flex"
            >
              EN
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="hidden min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 md:flex"
            >
              <span aria-hidden="true">◎</span>
              {effectiveRole === 'GUEST' ? 'Guest' : effectiveRole === 'ATTENDANT' ? 'Attendant' : effectiveRole === 'ADMIN' ? 'Admin' : 'Driver'}
            </button>

            <button
              type="button"
              onClick={() => setMoreOpen((open) => !open)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              className="min-h-11 min-w-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
            >
              More
            </button>

            {moreOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+8px)] w-44 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    setGuideOpen(true);
                  }}
                  className="min-h-11 w-full rounded-lg px-3 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Guide
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="min-h-11 w-full rounded-lg px-3 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  Controls
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Compact floating status row: live feed pill + 3D/Recentre buttons */}
        <div className="mx-auto mt-2 flex max-w-4xl items-start justify-between gap-2">
          <div className="pointer-events-auto flex max-w-[68%] flex-col gap-1.5">
            {simulationMode && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex min-h-11 items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-1 text-left text-xs font-medium text-slate-800 shadow-md backdrop-blur-xs"
              >
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                    simState.liveFeedRunning
                      ? 'bg-emerald-600 text-emerald-600 live-pulse-dot'
                      : 'bg-slate-400'
                  }`}
                />
                <span className="truncate">
                  {latestFeedEvent
                    ? `Simulated feed — ${latestFeedEvent.summary}`
                    : 'Simulation feed active'}
                </span>
              </button>
            )}

            {(simStatus || arrival.statusMessage) && (
              <div
                role={simState.workflowStep === 'expired' ? 'alert' : 'status'}
                className={`animate-banner flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold shadow-md ${
                  simState.workflowStep === 'expired'
                    ? 'border-rose-300 bg-rose-50 text-rose-950'
                    : 'border-slate-200 bg-white/95 text-slate-900'
                }`}
              >
                <span>{simStatus ?? arrival.statusMessage}</span>
                <button
                  type="button"
                  onClick={() => {
                    setSimStatus(null);
                    arrival.clearStatus();
                  }}
                  className="min-h-11 shrink-0 rounded-lg px-2 underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {!simulationMode && location.status === 'prompt' && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 text-xs text-slate-800 shadow-md">
                <span>Allow GPS to rank nearby spots</span>
                <button
                  type="button"
                  onClick={location.requestLocation}
                  className="min-h-11 rounded-lg bg-emerald-700 px-3 font-semibold text-white"
                >
                  Allow GPS
                </button>
              </div>
            )}

            {!simulationMode && location.status === 'denied' && (
              <p className="rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-xs font-medium text-amber-950 shadow-sm">
                Location denied — move the map to your area.
              </p>
            )}

            {!simulationMode && isOfflineFallback && (
              <p className="rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-xs font-medium text-amber-950 shadow-sm">
                Offline — showing last saved zones.
              </p>
            )}

            {!simulationMode && (zonesError && !isOfflineFallback || availabilityUnavailable) && (
              <p className="rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-1.5 text-xs font-medium text-amber-950 shadow-sm">
                {zonesError && !isOfflineFallback ? zonesError : 'Live reports unavailable'}
              </p>
            )}
          </div>

          <div className="pointer-events-auto flex flex-col gap-1.5">
            {simulationMode && (
              <button
                type="button"
                onClick={() => writeSimState((prev) => ({ ...prev, view3D: !prev.view3D }))}
                aria-pressed={simState.view3D}
                className="min-h-11 rounded-xl border border-slate-200 bg-white/95 px-3 text-sm font-bold text-slate-900 shadow-md"
              >
                {simState.view3D ? '3D' : '2D'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setRecenterSignal((n) => n + 1)}
              aria-label="Recentre map"
              className="min-h-11 rounded-xl border border-slate-200 bg-white/95 px-3 text-sm font-semibold text-slate-900 shadow-md"
            >
              Recentre
            </button>
          </div>
        </div>
      </header>

      <form
        role="search"
        className="pulse-mobile-search"
        onSubmit={(event) => {
          event.preventDefault();
          handleDestinationSearch();
        }}
      >
        <span aria-hidden="true">⌕</span>
        <input
          aria-label="Destination search"
          value={destinationQuery}
          onChange={(event) => setDestinationQuery(event.target.value)}
          placeholder="Search destination or landmark"
        />
      </form>

      {simulationMode && (
        <nav aria-label="Nagpur area" className="pulse-area-rail">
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
      )}

      <div className="pulse-map-overview" aria-label="Parking overview">
        <div>
          <b>{discovery.visibleZones.reduce((sum, item) => sum + (item.isOpen ? item.spaces : 0), 0)}</b>
          <small>Reported capacity</small>
        </div>
        <i aria-hidden="true" />
        <div>
          <b>{discovery.visibleZones.filter((item) => item.isOpen).length}</b>
          <small>Open zones</small>
        </div>
        <i aria-hidden="true" />
        <div>
          <b>{discovery.recommendations[0] ? formatDistance(discovery.recommendations[0].driveMetres) : '—'}</b>
          <small>Best distance</small>
        </div>
      </div>

      <nav aria-label="Primary" className="pulse-mobile-nav">
        <button
          type="button"
          aria-current="page"
          onClick={() => setMode('near_me')}
          className={mode === 'near_me' ? 'is-active' : ''}
        >
          <span aria-hidden="true">⌖</span>
          <small>Map</small>
        </button>
        <button
          type="button"
          onClick={() => activeParkedSpot && setSimStatus(activeParkedSpot.zoneName)}
          className={activeParkedSpot ? 'is-active' : ''}
        >
          <span aria-hidden="true">▣</span>
          <small>Pass</small>
        </button>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(window.location.href).catch(() => undefined);
            setSimStatus('Map link copied.');
          }}
        >
          <span aria-hidden="true">↥</span>
          <small>Share</small>
        </button>
        <button
          type="button"
          onClick={() => {
            if (!simulationMode) writeSimState((prev) => ({ ...prev, enabled: true }));
            setGuideOpen(true);
          }}
          className="pulse-mobile-live"
        >
          <span aria-hidden="true">▶</span>
          <small>Live Demo</small>
        </button>
      </nav>

      {/* Single clean floating Bottom Action Card (one step at a time) */}
      <div className="safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-10">
        <div className="pointer-events-auto mx-auto max-w-3xl">
          {activeParkedSpot ? (
            <ParkedBar
              spot={activeParkedSpot}
              session={simulationMode ? simState.session : null}
              nowMs={simNowMs}
              onExtendSlot={simulationMode ? handleExtendSlot : undefined}
              onExpireNow={simulationMode ? handleExpireNow : undefined}
              onLeaving={simulationMode ? handleSimLeaving : arrival.markLeaving}
              onDismiss={
                simulationMode
                  ? () =>
                      writeSimState((prev) => ({
                        ...prev,
                        session: null,
                        workflowStep: 'discover',
                      }))
                  : arrival.dismissParkedSpot
              }
            />
          ) : simulationMode && simState.workflowStep === 'driving' ? (
            <section
              aria-label="Trip in progress"
              className="animate-banner rounded-2xl border border-emerald-300 bg-white p-4 shadow-2xl"
            >
              <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">
                Step 2 of 4 · Navigating in 3D
              </p>
              <p className="mt-1 text-lg font-bold text-slate-950">
                Driving to {drivingZoneName}…
              </p>
              <p className="mt-0.5 text-sm text-slate-600">
                Your heading-there intent is active so other Nagpur drivers see real demand.
              </p>
            </section>
          ) : (
            <section
              aria-label="Recommended parking zones"
              className="pulse-discovery-panel rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-2xl backdrop-blur-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-950">Find parking</h2>
                  {!recommendationsCollapsed && <p className="text-xs text-slate-600">
                    {mode === 'near_destination'
                      ? destination
                        ? 'Ranked by walk to your destination pin.'
                        : 'Tap anywhere on the map to drop your destination pin.'
                      : 'Park on a side street. Keep main roads clear.'}
                  </p>}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900"
                  >
                    Filters
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecommendationsCollapsed((collapsed) => !collapsed)}
                    aria-expanded={!recommendationsCollapsed}
                    aria-label={recommendationsCollapsed ? 'Expand parking recommendations' : 'Collapse parking recommendations'}
                    className="min-h-11 min-w-11 rounded-xl border border-slate-200 bg-white px-2 text-sm font-bold text-slate-900"
                  >
                    {recommendationsCollapsed ? '↑' : '↓'}
                  </button>
                  <div
                    role="group"
                    aria-label="Search focus"
                    className="flex rounded-xl border border-slate-200 bg-slate-100 p-0.5"
                  >
                    <button
                      type="button"
                      onClick={() => setMode('near_me')}
                      aria-pressed={mode === 'near_me'}
                      className={`min-h-11 rounded-lg px-2.5 text-xs font-semibold ${
                        mode === 'near_me' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-700'
                      }`}
                    >
                      Near me
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('near_destination')}
                      aria-pressed={mode === 'near_destination'}
                      className={`min-h-11 rounded-lg px-2.5 text-xs font-semibold ${
                        mode === 'near_destination'
                          ? 'bg-white text-slate-950 shadow-xs'
                          : 'text-slate-700'
                      }`}
                    >
                      Destination
                    </button>
                  </div>

                </div>
              </div>

              {!recommendationsCollapsed && (
                <div className="pulse-finder-actions">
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
                      onClick={() => {
                        if (simulationMode) handleAutoSimulateTrip();
                        else setSelectedZoneId(discovery.recommendations[0].zone.id);
                      }}
                      className="pulse-find-button"
                    >
                      Find best parking
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
              )}

              {!recommendationsCollapsed && (
                <>
                  {!simulationMode && zonesLoading && discovery.visibleZones.length === 0 ? (
                    <p className="py-3 text-base text-slate-700">Loading verified zones…</p>
                  ) : discovery.recommendations.length === 0 ? (
                    <p className="py-3 text-base font-medium text-slate-800">
                      We have no verified parking here yet.
                    </p>
                  ) : (
                    <>
                      <div className="pulse-nearby-heading">
                        <b>Nearby parking</b>
                        <span>Best match</span>
                      </div>
                      <ul className="mt-2 grid auto-cols-[85%] grid-flow-col snap-x snap-mandatory gap-2 overflow-x-auto pb-1 sm:grid-flow-row sm:grid-cols-1">
                      {discovery.recommendations.map((item) => {
                    const label = stateLabel(
                      item.availability?.state ?? null,
                      item.availability?.p ?? null,
                      item.isOpen,
                    );
                    const dotClass = dotColorClass(
                      item.availability?.state ?? null,
                      item.isOpen,
                    );
                    return (
                      <li key={item.zone.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedZoneId(item.zone.id)}
                          className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left transition hover:-translate-y-0.5 hover:border-emerald-600 hover:bg-white"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-950">
                              {item.zone.name}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-700">
                              <span
                                aria-hidden="true"
                                className={`inline-block h-2 w-2 shrink-0 rounded-full ${dotClass}`}
                              />
                              <span className="truncate">
                                {label.title} ·{' '}
                                {formatReportAge(item.availability?.latestReportAgeSeconds ?? null)}
                              </span>
                            </p>
                          </div>
                          <span className="shrink-0 rounded-lg bg-white px-2 py-1 text-xs font-bold text-slate-900 shadow-2xs">
                            {formatDistance(item.driveMetres)}
                          </span>
                        </button>
                      </li>
                    );
                      })}
                      </ul>
                    </>
                  )}

                  <p className="mt-2 text-center text-[11px] text-slate-500">
                    Follow signs on the road. ParkPulse cannot guarantee a space.
                  </p>
                </>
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
        liveFix={simLiveFix}
        isSignedIn={isSignedIn}
        isPassenger={isPassenger}
        simulationMode={simulationMode}
        slotDurationSeconds={slotDurationSeconds}
        onChangeSlotDuration={setSlotDurationSeconds}
        onTogglePassenger={() => setIsPassenger(true)}
        onRequireAuth={handleRequireAuth}
        onGo={handleGo}
        onSimulateArrival={startAnimatedTrip}
        onSimReport={handleSimReport}
        onObservationSuccess={refreshAvailability}
        onClose={() => setSelectedZoneId(null)}
      />

      <SimSettingsDialog
        open={settingsOpen}
        simulationMode={simulationMode}
        dataSource={simState.dataSource}
        role={simState.role}
        view3D={simState.view3D}
        liveFeedRunning={simState.liveFeedRunning}
        feedEvents={simState.feedEvents}
        onClose={() => setSettingsOpen(false)}
        onChangeDataSource={(source: SimDataSource) => {
          writeSimState((prev) => ({
            ...prev,
            dataSource: source,
            observations: [],
            feedEvents: [],
            session: null,
            workflowStep: 'discover',
          }));
          seedInitialLiveFeed(Date.now());
          setSimStatus(
            source === 'proxy'
              ? 'Switched to static Nagpur proxy parking areas.'
              : 'Switched to Nagpur Excel dataset (25 zones).',
          );
        }}
        onChangeRole={handleRoleChange}
        onToggle3D={() => writeSimState((prev) => ({ ...prev, view3D: !prev.view3D }))}
        onToggleLiveFeed={() =>
          writeSimState((prev) => ({ ...prev, liveFeedRunning: !prev.liveFeedRunning }))
        }
        onResetDemo={() => {
          resetSimState();
          seedInitialLiveFeed(Date.now());
          setSimStatus('Reset demo to clean Nagpur starting state.');
          setSettingsOpen(false);
        }}
        onToggleSimulationMode={(enabled) => {
          writeSimState((prev) => ({ ...prev, enabled }));
          setSettingsOpen(false);
        }}
      />

      <HowItWorksDialog open={guideOpen} onClose={() => setGuideOpen(false)} />

      <SignInSheet
        open={signInOpen}
        reason={signInReason}
        onSignIn={auth.signInWithGoogle}
        onClose={() => setSignInOpen(false)}
      />

      <ArrivalPrompt
        open={simulationMode ? simArrivalZone !== null : arrival.showPrompt}
        zoneName={
          simulationMode
            ? (simArrivalZone?.zone.name ?? '')
            : (arrival.activeIntent?.zoneName ?? '')
        }
        nextRecommendation={nextRecommendation}
        onAnswer={simulationMode ? handleSimArrivalAnswer : arrival.answerArrival}
        onSelectNext={(next) => {
          if (simulationMode) {
            startAnimatedTrip(next);
          } else {
            setSelectedZoneId(next.zone.id);
          }
        }}
      />
    </div>
  );
}
