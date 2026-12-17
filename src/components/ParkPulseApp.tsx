'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useArrivalPrompt } from '@/hooks/useArrivalPrompt';
import { useAuth } from '@/hooks/useAuth';
import { useAvailability } from '@/hooks/useAvailability';
import { useLocation } from '@/hooks/useLocation';
import { useZones } from '@/hooks/useZones';
import { encodeGeohash6 } from '@/lib/geo/geohash';
import { NAGPUR_CENTER } from '@/lib/map/config';
import {
  filterAndRankZones,
  formatDistance,
  formatReportAge,
  stateLabel,
} from '@/lib/zones/filterAndRank';
import { VEHICLE_OPTIONS, type LatLng, type RankedZone, type VehicleClass } from '@/lib/zones/types';
import { ParkingMap } from './map/ParkingMap';
import { VehiclePicker } from './onboarding/VehiclePicker';
import { ArrivalPrompt } from './prompts/ArrivalPrompt';
import { ParkedBar } from './prompts/ParkedBar';
import { SignInSheet } from './prompts/SignInSheet';
import { ZoneSheet } from './sheets/ZoneSheet';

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

export function ParkPulseApp() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const vehicle = useSyncExternalStore(subscribeVehicleStorage, readStoredVehicle, () => null);
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [signInOpen, setSignInOpen] = useState(false);
  const [signInReason, setSignInReason] = useState<string | null>(null);
  const [isPassenger, setIsPassenger] = useState(false);
  const [mode, setMode] = useState<'near_me' | 'near_destination'>('near_me');
  const [destination, setDestination] = useState<LatLng | null>(null);
  const [mapCenter, setMapCenter] = useState<LatLng>(NAGPUR_CENTER);
  const [centerCell, setCenterCell] = useState<string>(INITIAL_CELL);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [recenterSignal, setRecenterSignal] = useState(0);

  const pickerDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = pickerDialogRef.current;
    if (!dlg) return;
    if (pickerModalOpen && !dlg.open) dlg.showModal();
    else if (!pickerModalOpen && dlg.open) dlg.close();
  }, [pickerModalOpen]);

  const handleSyncFromProfile = useCallback((remoteVehicle: VehicleClass) => {
    saveStoredVehicle(remoteVehicle);
  }, []);

  const auth = useAuth(vehicle, handleSyncFromProfile);
  const location = useLocation();
  const { zones, loading: zonesLoading, isOfflineFallback, error: zonesError } = useZones(centerCell);
  const {
    items: availability,
    unavailable: availabilityUnavailable,
    refresh: refreshAvailability,
  } = useAvailability(centerCell);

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

  const activeOrigin = location.rankingOrigin ?? mapCenter;
  const activeDestination = mode === 'near_destination' ? destination : null;

  const discovery = useMemo(() => {
    if (!vehicle) {
      return { visibleZones: [], recommendations: [] };
    }
    return filterAndRankZones({
      zones,
      availability,
      vehicle,
      origin: activeOrigin,
      destination: activeDestination,
    });
  }, [zones, availability, vehicle, activeOrigin, activeDestination]);

  const selectedZone = useMemo(
    () => discovery.visibleZones.find((z) => z.zone.id === selectedZoneId) ?? null,
    [discovery.visibleZones, selectedZoneId],
  );

  const nextRecommendation = useMemo(() => {
    if (!arrival.activeIntent) return discovery.recommendations[0] ?? null;
    return (
      discovery.recommendations.find((z) => z.zone.id !== arrival.activeIntent?.zoneId) ?? null
    );
  }, [arrival.activeIntent, discovery.recommendations]);

  const handleGo = useCallback(
    async (item: RankedZone) => {
      await arrival.startGo(item, auth.user !== null, handleRequireAuth);
    },
    [arrival, auth.user, handleRequireAuth],
  );

  const hasDemoZones = discovery.visibleZones.some((z) => z.zone.isDemo);
  const vehicleShortLabel =
    VEHICLE_OPTIONS.find((v) => v.value === vehicle)?.shortLabel ?? 'Vehicle';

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
    <div className="flex h-dvh w-full flex-col bg-slate-50">
      <header className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-bold tracking-tight text-slate-950">ParkPulse</h1>
          {hasDemoZones && (
            <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-900">
              Demo data
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPickerModalOpen(true)}
            className="min-h-12 rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-900 hover:bg-slate-100"
          >
            {vehicleShortLabel}
          </button>

          <div
            role="group"
            aria-label="Search focus"
            className="flex rounded-xl border border-slate-300 bg-slate-100 p-0.5"
          >
            <button
              type="button"
              onClick={() => setMode('near_me')}
              aria-pressed={mode === 'near_me'}
              className={`min-h-11 rounded-lg px-2.5 text-sm font-semibold ${
                mode === 'near_me' ? 'bg-white text-slate-950 shadow-xs' : 'text-slate-700'
              }`}
            >
              Near me
            </button>
            <button
              type="button"
              onClick={() => setMode('near_destination')}
              aria-pressed={mode === 'near_destination'}
              className={`min-h-11 rounded-lg px-2.5 text-sm font-semibold ${
                mode === 'near_destination'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-700'
              }`}
            >
              Destination
            </button>
          </div>

          {auth.user ? (
            <button
              type="button"
              onClick={() => void auth.signOut()}
              className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-100"
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleRequireAuth('Sign in with Google to use Go navigation and reporting.')}
              className="min-h-12 rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      <div aria-live="polite" className="z-10 flex flex-col gap-1 bg-white px-3 empty:hidden">
        {arrival.statusMessage && (
          <div className="flex items-center justify-between gap-2 py-1.5 text-sm font-medium text-slate-900">
            <span>{arrival.statusMessage}</span>
            <button
              type="button"
              onClick={arrival.clearStatus}
              className="min-h-11 px-2 text-sm underline"
            >
              Dismiss
            </button>
          </div>
        )}
        {location.status === 'prompt' && (
          <div className="flex items-center justify-between gap-2 py-2 text-sm text-slate-800">
            <span>Allow location to rank parking near you (coordinates stay on your phone).</span>
            <button
              type="button"
              onClick={location.requestLocation}
              className="min-h-12 shrink-0 rounded-xl bg-emerald-700 px-3.5 text-base font-semibold text-white"
            >
              Allow GPS
            </button>
          </div>
        )}
        {location.status === 'denied' && (
          <p className="py-1.5 text-sm font-medium text-amber-900">
            Location denied — move the map to your area.
          </p>
        )}
        {location.isWeakGps && (
          <p className="py-1.5 text-sm font-medium text-amber-900">
            GPS is weak (&gt; 50 m accuracy). Browsing works; reporting is disabled.
          </p>
        )}
        {mode === 'near_destination' && (
          <p className="py-1.5 text-sm font-medium text-violet-900">
            {destination
              ? 'Tap the map to move your destination pin.'
              : 'Tap anywhere on the map to drop your destination pin.'}
          </p>
        )}
        {isOfflineFallback && (
          <p className="py-1.5 text-sm font-medium text-amber-900">
            Offline — showing last saved zones.
          </p>
        )}
        {zonesError && !isOfflineFallback && (
          <p className="py-1.5 text-sm font-medium text-rose-800">{zonesError}</p>
        )}
        {availabilityUnavailable && (
          <p className="py-1.5 text-sm font-medium text-amber-900">Live reports unavailable</p>
        )}
      </div>

      <main className="relative flex-1 min-h-0">
        <ParkingMap
          visibleZones={discovery.visibleZones}
          liveFix={location.liveFix}
          destination={destination}
          mode={mode}
          selectedZoneId={selectedZoneId}
          recenterSignal={recenterSignal}
          onSelectZone={setSelectedZoneId}
          onDropDestination={setDestination}
          onCenterCellChange={handleCenterCellChange}
        />

        <button
          type="button"
          onClick={() => setRecenterSignal((n) => n + 1)}
          aria-label="Recentre map"
          className="absolute right-3 top-3 z-10 min-h-12 rounded-xl border border-slate-300 bg-white/95 px-3.5 text-base font-semibold text-slate-900 shadow-md"
        >
          Recentre
        </button>
      </main>

      {arrival.parkedSpot && (
        <ParkedBar
          spot={arrival.parkedSpot}
          onLeaving={arrival.markLeaving}
          onDismiss={arrival.dismissParkedSpot}
        />
      )}

      <section
        aria-label="Recommended parking zones"
        className="z-10 border-t border-slate-200 bg-white px-3 py-2.5"
      >
        {zonesLoading && discovery.visibleZones.length === 0 ? (
          <p className="py-2 text-base text-slate-700">Loading verified zones…</p>
        ) : discovery.recommendations.length === 0 ? (
          <p className="py-2 text-base font-medium text-slate-800">
            We have no verified parking here yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2 sm:grid sm:grid-cols-3">
            {discovery.recommendations.map((item) => {
              const label = stateLabel(
                item.availability?.state ?? null,
                item.availability?.p ?? null,
                item.isOpen,
              );
              return (
                <li key={item.zone.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedZoneId(item.zone.id)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-slate-400"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-slate-950">
                        {item.zone.name}
                      </p>
                      <p className="text-sm text-slate-700">
                        {label.title} · {formatReportAge(item.availability?.latestReportAgeSeconds ?? null)}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-slate-900">
                      {formatDistance(item.driveMetres)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-center text-xs text-slate-600">
          Follow signs on the road. ParkPulse cannot guarantee a space.
        </p>
      </section>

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
        liveFix={location.liveFix}
        isSignedIn={auth.user !== null}
        isPassenger={isPassenger}
        onTogglePassenger={() => setIsPassenger(true)}
        onRequireAuth={handleRequireAuth}
        onGo={handleGo}
        onObservationSuccess={refreshAvailability}
        onClose={() => setSelectedZoneId(null)}
      />

      <SignInSheet
        open={signInOpen}
        reason={signInReason}
        onSignIn={auth.signInWithGoogle}
        onClose={() => setSignInOpen(false)}
      />

      <ArrivalPrompt
        open={arrival.showPrompt}
        zoneName={arrival.activeIntent?.zoneName ?? ''}
        nextRecommendation={nextRecommendation}
        onAnswer={arrival.answerArrival}
        onSelectNext={(next) => {
          setSelectedZoneId(next.zone.id);
        }}
      />
    </div>
  );
}
