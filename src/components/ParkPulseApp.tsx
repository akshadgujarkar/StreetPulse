'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { ParkedSpotRecord } from '@/hooks/useArrivalPrompt';
import type { LiveFix } from '@/hooks/useLocation';
import {
  fetchDrivingRoute,
  interpolateBearing,
  pointAndBearingAlongRoute,
  type DrivingRoute,
  type RouteCoordinate,
  type RoutePose,
} from '@/lib/map/routing';
import { buildGoogleMapsDirectionsUrl, pointInsideZone } from '@/lib/reporting/reports';
import {
  checkDestinationParkingAvailability,
  type LowWalkDestinationPlace,
} from '@/lib/places/lowWalkPlaces';
import { NAGPUR_PRESETS, type NagpurLandmark } from '@/lib/simulation/nagpurFacilities';
import {
  emitDriverAppEvent,
  getLowWalkSimAvailability,
  getLowWalkSimLanes,
  getServerSimSnapshot,
  getSimAvailability,
  getSimLanes,
  readSimState,
  setSimIntent,
  stepTrafficSimTick,
  subscribeSimState,
  writeSimState,
} from '@/lib/simulation/simClientStore';
import { formatSimIstClock, getEffectiveSimTimeMs } from '@/lib/simulation/trafficSim';
import { subscribeOptionalLaneEvents } from '@/lib/supabase/realtime';
import {
  filterAndRankZones,
  findNextRecommendation,
  formatReportAge,
  haversineMeters,
  polygonCenter,
} from '@/lib/zones/filterAndRank';
import { evaluateLowWalkPlan } from '@/lib/zones/lowWalkRouting';
import { zoneMetric, zoneStatus, type ZoneStatusKey } from '@/lib/zones/presentation';
import { type AppEventKind, type LatLng, type RankedZone, type VehicleClass } from '@/lib/zones/types';
import { ParkingMap } from './map/ParkingMap';
import { VehiclePicker } from './onboarding/VehiclePicker';
import { ArrivalPrompt } from './prompts/ArrivalPrompt';
import { ElderlyWhereToParkModal } from './prompts/ElderlyWhereToParkModal';
import { ParkedBar } from './prompts/ParkedBar';
import { ZoneSheet } from './sheets/ZoneSheet';
import { DemoDashboard } from './simulation/DemoDashboard';
import { HowItWorksDialog } from './simulation/HowItWorksDialog';

const VEHICLE_STORAGE_KEY = 'parkpulse:vehicle:v1';
const VEHICLE_CHANGE_EVENT = 'parkpulse:vehicle-change';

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

const STATUS_PILL_CLASS: Record<ZoneStatusKey, string> = {
  LIKELY: 'bg-green-700 text-white border-green-700',
  UNCERTAIN: 'bg-amber-400 text-amber-950 border-amber-400',
  UNLIKELY: 'bg-red-600 text-white border-red-600',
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

  const [activeScreen, setActiveScreen] = useState<'driver' | 'demo'>('driver');
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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
  const [drivingCarPose, setDrivingCarPose] = useState<RoutePose | null>(null);
  const [drivingZoneName, setDrivingZoneName] = useState<string>('');
  const [tripRoute, setTripRoute] = useState<DrivingRoute | null>(null);
  const [elderlyMode, setElderlyMode] = useState(false);
  const [whereToParkModalOpen, setWhereToParkModalOpen] = useState(false);
  const [selectedLowWalkPlace, setSelectedLowWalkPlace] = useState<LowWalkDestinationPlace | null>(null);
  const [demoFullZoneIds, setDemoFullZoneIds] = useState<Record<string, boolean>>({});
  const [forceDropAndPark, setForceDropAndPark] = useState(false);
  const [dropOffLeg, setDropOffLeg] = useState<'leg1' | 'leg2'>('leg1');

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

  // Step the seeded traffic simulator every 1s real time (scaled by 1x / 10x / 60x)
  useEffect(() => {
    if (!hydrated) return;
    const id = window.setInterval(() => {
      stepTrafficSimTick(1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [hydrated]);

  // Optional Supabase Realtime listener when Supabase env is configured
  useEffect(() => {
    if (!hydrated) return;
    return subscribeOptionalLaneEvents((ev) => {
      emitDriverAppEvent(ev.laneId, ev.kind);
    });
  }, [hydrated]);

  useEffect(() => {
    return () => {
      if (tripRafRef.current) cancelAnimationFrame(tripRafRef.current);
    };
  }, []);

  const simLiveFix: LiveFix = useMemo(() => {
    const pos = drivingCarPose ?? simState.staticPosition;
    return {
      lat: pos.lat,
      lng: pos.lng,
      accuracy: 8,
      speed: 0,
      timestamp: 0,
    };
  }, [drivingCarPose, simState.staticPosition]);

  const handleSelectVehicle = useCallback((next: VehicleClass) => {
    setPickerModalOpen(false);
    saveStoredVehicle(next);
  }, []);

  const activeZones = useMemo(() => getSimLanes(), []);
  const lowWalkZones = useMemo(() => getLowWalkSimLanes(), []);

  const activeAvailability = useMemo(() => {
    if (!hydrated) return [];
    return getSimAvailability(simState);
  }, [hydrated, simState]);

  const lowWalkAvailability = useMemo(() => {
    if (!hydrated || !elderlyMode) return [];
    return getLowWalkSimAvailability(simState);
  }, [hydrated, elderlyMode, simState]);

  const activeOrigin = simState.staticPosition;
  const activeDestination = mode === 'near_destination' ? destination : null;

  const discovery = useMemo(() => {
    if (!vehicle) {
      return { visibleZones: [], recommendations: [] };
    }
    const simNowDate = new Date(simState.trafficSim.simTimeMs);
    return filterAndRankZones({
      zones: activeZones,
      availability: activeAvailability,
      vehicle,
      origin: activeOrigin,
      destination: activeDestination,
      now: simNowDate,
      limit: 8,
    });
  }, [activeZones, activeAvailability, vehicle, activeOrigin, activeDestination, simState.trafficSim.simTimeMs]);

  const accessibleDiscovery = useMemo(() => {
    if (!vehicle || !elderlyMode) {
      return { visibleZones: [], recommendations: [] };
    }
    const simNowDate = new Date(simState.trafficSim.simTimeMs);
    return filterAndRankZones({
      zones: lowWalkZones,
      availability: lowWalkAvailability,
      vehicle,
      origin: activeOrigin,
      destination: activeDestination,
      now: simNowDate,
      limit: 8,
    });
  }, [lowWalkZones, lowWalkAvailability, elderlyMode, vehicle, activeOrigin, activeDestination, simState.trafficSim.simTimeMs]);

  const lowWalkPlan = useMemo(() => {
    if (!elderlyMode) return null;
    return evaluateLowWalkPlan({
      freeVisible: discovery.visibleZones,
      freeRecommendations: discovery.recommendations,
      accessibleVisible: accessibleDiscovery.visibleZones,
      hasDestination: activeDestination !== null,
      demoFullZoneIds,
      forceDropAndPark,
    });
  }, [
    elderlyMode,
    discovery.visibleZones,
    discovery.recommendations,
    accessibleDiscovery.visibleZones,
    activeDestination,
    demoFullZoneIds,
    forceDropAndPark,
  ]);

  const effectiveDiscovery = useMemo(
    () =>
      lowWalkPlan
        ? { visibleZones: lowWalkPlan.visibleZones, recommendations: lowWalkPlan.recommendations }
        : discovery,
    [lowWalkPlan, discovery],
  );

  const dropOffFallback = useMemo(() => {
    if (!elderlyMode || !lowWalkPlan?.isDropAndParkActive || !lowWalkPlan.dropOffPoint || !lowWalkPlan.fallbackFreeLane) {
      return null;
    }
    return {
      dropOffPoint: lowWalkPlan.dropOffPoint,
      targetLaneCenter: lowWalkPlan.fallbackFreeLane.center,
    };
  }, [elderlyMode, lowWalkPlan]);

  const destinationParkingCheck = useMemo(() => {
    if (!elderlyMode || !selectedLowWalkPlace) return null;
    return checkDestinationParkingAvailability(selectedLowWalkPlace);
  }, [elderlyMode, selectedLowWalkPlace]);

  const handleSelectLowWalkPlace = useCallback((place: LowWalkDestinationPlace) => {
    setWhereToParkModalOpen(false);
    setSelectedLowWalkPlace(place);
    setDestination(place.coords);
    setDestinationQuery(place.name);
    setMode('near_destination');
    setForceDropAndPark(false);
    setDropOffLeg('leg1');
    setRecommendationsCollapsed(false);
    setRecenterSignal((n) => n + 1);
  }, []);

  const selectedZone = useMemo(
    () => effectiveDiscovery.visibleZones.find((z) => z.zone.id === selectedZoneId) ?? null,
    [effectiveDiscovery.visibleZones, selectedZoneId],
  );

  const nextRecommendation = useMemo(() => {
    return findNextRecommendation(effectiveDiscovery.recommendations, fullZoneId);
  }, [fullZoneId, effectiveDiscovery.recommendations]);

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
      return NAGPUR_PRESETS.slice(0, 6).map((preset) => ({
        kind: 'preset' as const,
        id: preset.id,
        label: preset.label,
        subtitle: 'Sitabuldi landmark (SIMULATED)',
        coords: preset.coords,
      }));
    }
    const presetHits = NAGPUR_PRESETS.filter(
      (item) => item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q),
    ).map((preset) => ({
      kind: 'preset' as const,
      id: preset.id,
      label: preset.label,
      subtitle: 'Sitabuldi landmark (SIMULATED)',
      coords: preset.coords,
    }));

    const zoneHits = activeZones
      .filter((z) => z.name.toLowerCase().includes(q))
      .slice(0, 5)
      .map((z) => ({
        kind: 'zone' as const,
        id: z.id,
        label: z.name,
        subtitle: 'Sitabuldi lane (SIMULATED)',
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
      if (suggestion.kind === 'zone') setSelectedZoneId(suggestion.id);
      setDestination(suggestion.coords);
      setMode('near_destination');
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
      setSimStatus(`No Sitabuldi area or lane matches "${destinationQuery.trim()}".`);
      return;
    }
    handleSelectSearchSuggestion(first);
  }, [destinationQuery, handleSelectSearchSuggestion, searchSuggestions]);

  const handleSimReport = useCallback((item: RankedZone, kind: AppEventKind) => {
    emitDriverAppEvent(item.zone.id, kind);
    if (item.zone.category === 'destination_parking' || item.zone.category === 'pay_and_park') {
      if (kind === 'PASSED_WITHOUT_PARKING') {
        setDemoFullZoneIds((prev) => ({ ...prev, [item.zone.id]: true }));
      } else if (kind === 'LEFT') {
        setDemoFullZoneIds((prev) => ({ ...prev, [item.zone.id]: false }));
      }
    }
    setSimStatus(`Emitted ${kind} at ${item.zone.name}.`);
  }, []);

  const startAnimatedTrip = useCallback(
    async (item: RankedZone) => {
      if (tripRafRef.current) {
        cancelAnimationFrame(tripRafRef.current);
      }

      const rawStart = simState.staticPosition;
      const endPos = item.center;
      // Ensure a visible road approach if the car is already right next to the target lane
      const startPos =
        haversineMeters(rawStart, endPos) < 120
          ? { lat: endPos.lat + 0.0028, lng: endPos.lng + 0.0022 }
          : rawStart;
      const requestId = ++tripRequestRef.current;
      setTripRoute(null);
      setSimStatus('Finding a road route…');

      let routeCoordinates: RouteCoordinate[];
      try {
        routeCoordinates = await fetchDrivingRoute(startPos, endPos);
      } catch {
        // Fallback bent segment if OSRM is unreachable
        routeCoordinates = [
          [startPos.lng, startPos.lat],
          [endPos.lng, startPos.lat],
          [endPos.lng, endPos.lat],
        ];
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
      const durationMs = reduced ? 600 : 4800;
      const startTime = performance.now();
      let currentBearing = pointAndBearingAlongRoute(routeCoordinates, 0).bearing;

      const animateStep = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const eased = 1 - (1 - t) ** 3;
        const nextPose = pointAndBearingAlongRoute(routeCoordinates, eased);
        currentBearing = interpolateBearing(currentBearing, nextPose.bearing, 0.28);
        setDrivingCarPose({
          lat: nextPose.lat,
          lng: nextPose.lng,
          bearing: currentBearing,
        });

        if (t < 1) {
          tripRafRef.current = requestAnimationFrame(animateStep);
        } else {
          setDrivingCarPose(null);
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
    const target =
      elderlyMode && lowWalkPlan?.isDropAndParkActive && lowWalkPlan.fallbackFreeLane
        ? lowWalkPlan.fallbackFreeLane
        : effectiveDiscovery.recommendations[0];
    if (!target) {
      setSimStatus('No open parking lanes match your selected vehicle here.');
      return;
    }
    void startAnimatedTrip(target);
  }, [elderlyMode, lowWalkPlan, effectiveDiscovery.recommendations, startAnimatedTrip]);

  const handleSelectLandmark = useCallback((landmark: NagpurLandmark) => {
    setDestination(landmark.coords);
    setDestinationQuery(landmark.label);
    setMode('near_destination');
    setSelectedZoneId(null);
    setRecommendationsCollapsed(false);
    setSimStatus(`Showing parking near ${landmark.label}.`);
  }, []);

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

      const kind: AppEventKind = choice === 'PARKED' ? 'PARKED' : 'PASSED_WITHOUT_PARKING';
      emitDriverAppEvent(target.zone.id, kind);

      if (choice === 'PARKED') {
        writeSimState((prev) => ({
          ...prev,
          workflowStep: 'parked',
          parkedAt: {
            zoneId: target.zone.id,
            zoneName: target.zone.name,
            group: target.group,
            center: target.center,
            geometry: target.zone.geometry,
            parkedAtMs: prev.trafficSim.simTimeMs,
          },
        }));
        setSimStatus(`Emitted PARKED at ${target.zone.name}.`);
        setFullZoneId(null);
        return { ok: true };
      }

      if (target.zone.category === 'destination_parking' || target.zone.category === 'pay_and_park') {
        setDemoFullZoneIds((prev) => ({ ...prev, [target.zone.id]: true }));
      }
      setFullZoneId(target.zone.id);
      writeSimState((prev) => ({ ...prev, workflowStep: 'discover' }));
      setSimStatus(`Emitted PASSED_WITHOUT_PARKING at ${target.zone.name} — next best lane suggested.`);
      return { ok: true, markedFullZoneId: target.zone.id };
    },
    [simArrivalZone],
  );

  const handleSimLeaving = useCallback(async () => {
    const parked = simState.parkedAt;
    if (!parked) return;
    emitDriverAppEvent(parked.zoneId, 'LEFT');
    writeSimState((prev) => ({
      ...prev,
      parkedAt: null,
      workflowStep: 'discover',
    }));
    setSimStatus(`Emitted LEFT at ${parked.zoneName} — lane estimate updated.`);
  }, [simState.parkedAt]);

  const activeParkedSpot: ParkedSpotRecord | null = simState.parkedAt
    ? {
        zoneId: simState.parkedAt.zoneId,
        zoneName: simState.parkedAt.zoneName,
        group: simState.parkedAt.group,
        geometry: simState.parkedAt.geometry,
        lat: simState.parkedAt.center.lat,
        lng: simState.parkedAt.center.lng,
        parkedAt: simState.parkedAt.parkedAtMs,
      }
    : null;

  const simClockLabel = formatSimIstClock(getEffectiveSimTimeMs(simState.trafficSim));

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
            SIMULATED lane estimates. Follow signs on the road; spaces are never guaranteed.
          </p>
        </div>
      </main>
    );
  }

  if (activeScreen === 'demo') {
    return (
      <DemoDashboard
        simState={simState}
        onSwitchToDriver={() => setActiveScreen('driver')}
      />
    );
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#f4f7fb]">
      {/* Full-screen Map */}
      <main className="h-full w-full">
        <ParkingMap
          visibleZones={effectiveDiscovery.visibleZones}
          topZones={effectiveDiscovery.recommendations}
          fitKey={`${vehicle}|${recommendationsCollapsed}|${elderlyMode}|${Boolean(dropOffFallback)}`}
          liveFix={simLiveFix}
          destination={destination}
          mode={mode}
          selectedZoneId={selectedZoneId}
          recenterSignal={recenterSignal}
          view3D={simState.view3D}
          tripRoute={tripRoute}
          drivingCar={drivingCarPose}
          elderlyMode={elderlyMode}
          dropOffFallback={dropOffFallback}
          onSelectZone={setSelectedZoneId}
          onSelectLandmark={handleSelectLandmark}
          onDropDestination={setDestination}
        />
      </main>

      {/* Floating Top Bar */}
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
                <span className="pulse-demo-chip inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wide">
                  SIMULATED
                </span>
              </div>
              <p className="mt-1 hidden text-[11px] font-medium leading-none text-slate-500 sm:block">
                Sitabuldi lane chance · {simClockLabel}
              </p>
            </div>
          </div>

          {/* Desktop Destination / Lane Search */}
          <div className="relative hidden min-w-[220px] max-w-[380px] flex-1 md:block">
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
                placeholder="Search Sitabuldi landmark or lane…"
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
                        {item.kind === 'preset' ? 'Area' : 'Lane'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="relative flex items-center gap-1.5">
            <div
              role="group"
              aria-label="Screen mode"
              className="flex rounded-xl border border-slate-200 bg-slate-100/90 p-0.5"
            >
              <button
                type="button"
                aria-pressed={activeScreen === 'driver'}
                onClick={() => setActiveScreen('driver')}
                className="min-h-9 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white shadow-xs"
              >
                Driver
              </button>
              <button
                type="button"
                aria-pressed={false}
                onClick={() => setActiveScreen('demo')}
                className="min-h-9 rounded-lg px-3 text-xs font-bold text-slate-700 hover:text-slate-950"
              >
                Demo
              </button>
            </div>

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
                    setActiveScreen('demo');
                  }}
                  className="flex min-h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm font-semibold text-slate-900 hover:bg-slate-100"
                >
                  <span>Demo simulator</span>
                  <span className="text-xs text-blue-600">Accuracy</span>
                </button>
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

        {/* Mobile Search Bar */}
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
              placeholder="Search Sitabuldi landmark or lane…"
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
                      {item.kind === 'preset' ? 'Area' : 'Lane'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Overlay row: area rail + legend on left, 3D/Recentre on right */}
        <div className="pulse-top-overlay-row relative z-10 mx-auto flex w-full max-w-[1520px] items-start justify-between gap-3">
          <div className="pointer-events-auto flex min-w-0 flex-1 flex-col items-start gap-2">
            <nav aria-label="Sitabuldi landmarks" className="pulse-area-rail max-w-full">
              {NAGPUR_PRESETS.map((preset) => (
                <button
                  type="button"
                  key={preset.id}
                  aria-pressed={simState.presetId === preset.id}
                  onClick={() => handlePresetChange(preset.id)}
                >
                  {preset.label}
                </button>
              ))}
            </nav>

            <div className="pp-map-legend" aria-label="Map legend">
              <span><i className="pp-legend-strip pp-legend-strip--ok" aria-hidden="true" />Likely</span>
              <span><i className="pp-legend-strip bg-amber-500" aria-hidden="true" />Uncertain</span>
              <span><i className="pp-legend-strip pp-legend-strip--no" aria-hidden="true" />Unlikely / no park</span>
              {elderlyMode && (
                <span><i className="pp-legend-strip bg-[#7C3AED]" aria-hidden="true" />Priority / Pay &amp; Park</span>
              )}
            </div>

            <div className="flex max-w-full flex-col items-start gap-1.5 sm:max-w-lg">
              {simStatus && (
                <div
                  role="status"
                  className="animate-banner flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-3.5 py-2 text-xs font-semibold text-slate-900 shadow-lg backdrop-blur-md"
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
          <small>Lanes</small>
        </button>
        <button
          type="button"
          onClick={() => setActiveScreen('demo')}
          className="pulse-mobile-live"
        >
          <span className="nav-icon" aria-hidden="true">📊</span>
          <small>Demo</small>
        </button>
        <button
          type="button"
          onClick={() => setGuideOpen(true)}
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
              onLeaving={handleSimLeaving}
              onDismiss={() =>
                writeSimState((prev) => ({
                  ...prev,
                  parkedAt: null,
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
                  SIMULATED TRIP · Heading to lane
                </p>
              </div>
              <p className="mt-1.5 text-lg font-extrabold text-slate-950">
                Driving to {drivingZoneName}…
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Arriving shortly — you will emit PARKED or PASSED_WITHOUT_PARKING as an app user.
              </p>
            </section>
          ) : (
            <section
              aria-label="Recommended parking lanes"
              className="pulse-discovery-panel pulse-scroll p-3.5 backdrop-blur-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold tracking-tight text-slate-950">
                      Lane chances
                    </h2>
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-blue-700">
                      SIMULATED
                    </span>
                  </div>
                  {!recommendationsCollapsed && (
                    <p className="mt-0.5 text-xs text-slate-500">
                      {mode === 'near_destination'
                        ? destination
                          ? 'Best lane near your destination by chance & walk.'
                          : 'Tap anywhere on the map to drop a destination pin.'
                        : 'Estimated chance of parking per lane (never guaranteed).'}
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
                      className={`min-h-9 rounded-lg px-2.5 text-xs font-bold transition ${
                        mode === 'near_me'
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
                      className={`min-h-9 rounded-lg px-2.5 text-xs font-bold transition ${
                        mode === 'near_destination'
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

                  {/* Elderly / Low-Walk Mode Toggle */}
                  <div
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-3 py-2.5 transition ${
                      elderlyMode
                        ? 'border-violet-300 bg-violet-50/75'
                        : 'border-slate-200/90 bg-slate-50/70'
                    }`}
                  >
                    <div className="min-w-0">
                      <label
                        htmlFor="elderly-low-walk-toggle"
                        className="block cursor-pointer text-xs font-extrabold text-slate-900"
                      >
                        Elderly / Low-Walk Mode
                      </label>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-500">
                        Prioritize &lt;100m bays or safe gate drop-off
                      </p>
                    </div>
                    <button
                      id="elderly-low-walk-toggle"
                      type="button"
                      role="switch"
                      aria-checked={elderlyMode}
                      onClick={() => {
                        const next = !elderlyMode;
                        setElderlyMode(next);
                        if (next) {
                          setWhereToParkModalOpen(true);
                        } else {
                          setWhereToParkModalOpen(false);
                          setSelectedLowWalkPlace(null);
                          setForceDropAndPark(false);
                          setDropOffLeg('leg1');
                        }
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors ${
                        elderlyMode ? 'bg-[#7C3AED]' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                          elderlyMode ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {elderlyMode && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                          Low-Walk Destination
                        </p>
                        <p className="truncate text-xs font-bold text-slate-900">
                          {selectedLowWalkPlace ? selectedLowWalkPlace.name : 'Choose where to park…'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setWhereToParkModalOpen(true)}
                        className="shrink-0 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11px] font-extrabold text-[#6D28D9] transition hover:bg-violet-100"
                      >
                        {selectedLowWalkPlace ? 'Change' : 'Pick place'}
                      </button>
                    </div>
                  )}

                  {elderlyMode && destinationParkingCheck && selectedLowWalkPlace && (
                    destinationParkingCheck.hasExistingParking ? (
                      <div
                        role="status"
                        className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3 text-emerald-950 shadow-2xs"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md bg-emerald-700 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
                            Safe Parking Exists
                          </span>
                          <span className="text-[10px] font-bold text-emerald-800">
                            Simulated Places
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs font-extrabold leading-snug text-emerald-950">
                          {destinationParkingCheck.message}
                        </p>
                        {destinationParkingCheck.parkingLabel && (
                          <p className="mt-0.5 text-[11px] font-semibold text-emerald-800">
                            {selectedLowWalkPlace.name} · {destinationParkingCheck.parkingLabel}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div
                        role="status"
                        className="rounded-2xl border border-violet-200 bg-violet-50/80 p-3 text-violet-950"
                      >
                        <p className="text-xs font-extrabold text-[#6D28D9]">
                          No on-site parking at {selectedLowWalkPlace.name}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-violet-900">
                          Showing private Pay &amp; Park and nearest accessible spots below.
                        </p>
                      </div>
                    )
                  )}

                  {elderlyMode && lowWalkPlan && lowWalkPlan.mode !== 'normal_close_free' && (
                    <div className="rounded-2xl border border-violet-200/90 bg-violet-50/50 p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-800">
                          Demo Bay Status
                        </span>
                        <span className="text-[10px] font-semibold text-violet-600">
                          Tap to toggle Full
                        </span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                        {accessibleDiscovery.visibleZones.map((az) => {
                          const isFull = Boolean(demoFullZoneIds[az.zone.id]);
                          const shortTitle =
                            az.zone.category === 'destination_parking'
                              ? 'Priority Bay'
                              : 'Pay & Park';
                          return (
                            <button
                              key={az.zone.id}
                              type="button"
                              aria-pressed={isFull}
                              onClick={() => {
                                setDemoFullZoneIds((prev) => ({
                                  ...prev,
                                  [az.zone.id]: !prev[az.zone.id],
                                }));
                                setDropOffLeg('leg1');
                              }}
                              className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                                isFull
                                  ? 'border-rose-300 bg-rose-50 text-rose-900'
                                  : 'border-violet-200 bg-white text-violet-950 hover:border-violet-300'
                              }`}
                            >
                              <span className="truncate">{shortTitle}</span>
                              <span
                                className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                                  isFull
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {isFull ? 'Full' : 'Avail'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {effectiveDiscovery.recommendations.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAutoSimulateTrip}
                      className="pulse-find-button"
                    >
                      <span>Find best lane</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
              )}

              {!recommendationsCollapsed && (
                <div className="mt-3.5 border-t border-slate-100 pt-3">
                  {elderlyMode && lowWalkPlan?.isDropAndParkActive && lowWalkPlan.fallbackFreeLane && (
                    <div
                      aria-label="2-Leg Drop & Park fallback"
                      className="mb-3 rounded-2xl border border-blue-200 bg-blue-50/80 p-3.5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
                          2-Leg Drop &amp; Park
                        </span>
                        {forceDropAndPark &&
                          (lowWalkPlan.priority1Zones.length > 0 ||
                            lowWalkPlan.priority2Zones.length > 0) && (
                            <button
                              type="button"
                              onClick={() => {
                                setForceDropAndPark(false);
                                setDropOffLeg('leg1');
                              }}
                              className="text-[11px] font-bold text-blue-700 underline hover:text-blue-900"
                            >
                              Back to priority bays
                            </button>
                          )}
                      </div>

                      {dropOffLeg === 'leg1' ? (
                        <div className="mt-2">
                          <p className="text-sm font-extrabold text-slate-950">
                            Step 1: Safe 2-Min Drop-Off (30m from destination)
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600">
                            Drop off at the Sitabuldi Market gate pin, then park at{' '}
                            {lowWalkPlan.fallbackFreeLane.zone.name}.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setDropOffLeg('leg2');
                              setRecenterSignal((n) => n + 1);
                            }}
                            className="mt-2.5 flex min-h-11 w-full items-center justify-center rounded-xl bg-blue-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-blue-700"
                          >
                            Dropped Off → Route to Free Lane (400m)
                          </button>
                        </div>
                      ) : (
                        <div className="mt-2">
                          <p className="text-sm font-extrabold text-slate-950">
                            Step 2: Park in Free Side Lane (400m • 5 min walk back)
                          </p>
                          <p className="mt-0.5 text-xs font-semibold text-slate-700">
                            Target: {lowWalkPlan.fallbackFreeLane.zone.name}
                          </p>
                          <div className="mt-2.5 flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (lowWalkPlan.fallbackFreeLane) {
                                  void startAnimatedTrip(lowWalkPlan.fallbackFreeLane);
                                }
                              }}
                              className="min-h-11 flex-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-blue-700"
                            >
                              Go
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (lowWalkPlan.fallbackFreeLane) {
                                  void handleGo(lowWalkPlan.fallbackFreeLane);
                                }
                              }}
                              className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-900 transition hover:bg-slate-50"
                            >
                              Google Maps
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDropOffLeg('leg1')}
                            className="mt-2 text-[11px] font-bold text-slate-500 underline hover:text-slate-800"
                          >
                            ← Back to Step 1
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {elderlyMode &&
                    lowWalkPlan?.mode === 'priority_list' &&
                    lowWalkPlan.fallbackFreeLane && (
                      <button
                        type="button"
                        onClick={() => {
                          setForceDropAndPark(true);
                          setDropOffLeg('leg1');
                        }}
                        className="mb-3 flex min-h-10 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-800"
                      >
                        Use 400m Free Lane with Drop-Off
                      </button>
                    )}

                  {effectiveDiscovery.recommendations.length === 0 ? (
                    <div className="rounded-xl bg-slate-50 p-4 text-center">
                      <p className="text-sm font-bold text-slate-900">
                        All Sitabuldi lanes are closed at this simulated hour.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="mb-2 flex items-center justify-between">
                        <b className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                          {elderlyMode ? `${effectiveDiscovery.recommendations.length} Sitabuldi options` : '8 Sitabuldi lanes'}
                        </b>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {activeDestination ? 'Walk to destination' : 'Drive from you'}
                        </span>
                      </div>

                      <ul className="grid auto-cols-[84%] grid-flow-col snap-x snap-mandatory gap-2 overflow-x-auto pb-1 min-[741px]:grid-flow-row min-[741px]:grid-cols-1">
                        {effectiveDiscovery.recommendations.map((item, idx) => {
                          const status = zoneStatus(item);
                          const metric = zoneMetric(item, activeDestination !== null);
                          const isSelected = selectedZoneId === item.zone.id;
                          const avail = item.availability;
                          const cat = item.zone.category ?? 'free_lane';
                          const isPriority1 = elderlyMode && cat === 'destination_parking';
                          const isPriority2 = elderlyMode && cat === 'pay_and_park';
                          const showBestMatch =
                            idx === 0 && (!elderlyMode || lowWalkPlan?.mode === 'normal_close_free');
                          return (
                            <li key={item.zone.id} className="snap-start">
                              <button
                                type="button"
                                onClick={() => setSelectedZoneId(item.zone.id)}
                                className={`flex min-h-16 w-full flex-col justify-between gap-1.5 rounded-2xl border p-3 text-left transition ${
                                  isSelected
                                    ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/15'
                                    : isPriority1 || isPriority2
                                      ? 'border-violet-200 bg-violet-50/40 hover:border-violet-300 hover:bg-white hover:shadow-xs'
                                      : 'border-slate-200/90 bg-slate-50/70 hover:border-blue-200 hover:bg-white hover:shadow-xs'
                                }`}
                              >
                                <div className="flex w-full items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {showBestMatch && (
                                        <span className="shrink-0 rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-blue-700">
                                          Best match
                                        </span>
                                      )}
                                      {isPriority1 && (
                                        <span className="shrink-0 rounded-md bg-[#7C3AED] px-2 py-0.5 text-[10px] font-extrabold text-white">
                                          Destination Parking • {item.zone.walkDistanceMeters ?? 30}m walk
                                        </span>
                                      )}
                                      {isPriority2 && (
                                        <span className="shrink-0 rounded-md border border-violet-300 bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold text-[#6D28D9]">
                                          Pay &amp; Park • {item.zone.fee ?? '₹20'} • {item.zone.walkDistanceMeters ?? 75}m walk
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
                                    ~{avail?.estimatedFreeSpaces ?? '?'} free ·{' '}
                                    {avail?.confidence ?? 'low'} conf ·{' '}
                                    {formatReportAge(avail?.latestReportAgeSeconds ?? null)}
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
                    SIMULATED data · Follow signs on the road. ParkPulse never guarantees a spot.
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

      <ElderlyWhereToParkModal
        open={whereToParkModalOpen}
        origin={activeOrigin}
        onSelectPlace={handleSelectLowWalkPlace}
        onClose={() => setWhereToParkModalOpen(false)}
      />
    </div>
  );
}
