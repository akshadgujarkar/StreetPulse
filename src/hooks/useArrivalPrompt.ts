'use client';

import { useCallback, useEffect, useState } from 'react';
import type { LiveFix } from '@/hooks/useLocation';
import { flushOfflineQueue } from '@/lib/reporting/offlineQueue';
import {
  buildGoogleMapsDirectionsUrl,
  distanceToZoneMeters,
  isMovingTooFast,
  parseRpcErrorCode,
  pointInsideZone,
  type RpcErrorCode,
  userMessageForError,
} from '@/lib/reporting/reports';
import { submitObservation, type SubmitObservationResult } from '@/lib/reporting/submitObservation';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';
import type { GeoJsonPolygon, LatLng, RankedZone, VehicleGroup } from '@/lib/zones/types';

export const ACTIVE_INTENT_KEY = 'parkpulse:active-intent:v1';
export const PARKED_SPOT_KEY = 'parkpulse:parked-spot:v1';
export const INTENT_MAX_AGE_MS = 45 * 60 * 1000;
export const ARRIVAL_RANGE_M = 300;

export interface ActiveIntentRecord {
  zoneId: string;
  zoneName: string;
  group: VehicleGroup;
  geometry: GeoJsonPolygon;
  startedAt: number;
}

export interface ParkedSpotRecord {
  zoneId: string;
  zoneName: string;
  group: VehicleGroup;
  geometry: GeoJsonPolygon;
  lat: number;
  lng: number;
  parkedAt: number;
}

function readJsonStorage<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJsonStorage<T>(key: string, value: T | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage errors
  }
}

function getFreshPosition(liveFix: LiveFix | null): Promise<LatLng & { accuracy: number }> {
  if (liveFix && Date.now() - liveFix.timestamp < 20_000) {
    return Promise.resolve({ lat: liveFix.lat, lng: liveFix.lng, accuracy: liveFix.accuracy });
  }
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return Promise.reject(new Error('GPS_TOO_WEAK'));
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        }),
      () => reject(new Error('GPS_TOO_WEAK')),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 10_000 },
    );
  });
}

export interface UseArrivalPromptResult {
  activeIntent: ActiveIntentRecord | null;
  showPrompt: boolean;
  parkedSpot: ParkedSpotRecord | null;
  statusMessage: string | null;
  clearStatus: () => void;
  startGo: (
    item: RankedZone,
    isSignedIn: boolean,
    onRequireAuth: (reason: string) => void,
  ) => Promise<void>;
  answerArrival: (choice: 'PARKED' | 'COULD_NOT_PARK' | 'DID_NOT_GO') => Promise<{
    ok: boolean;
    markedFullZoneId?: string;
    code?: RpcErrorCode;
  }>;
  markLeaving: () => Promise<void>;
  dismissParkedSpot: () => void;
}

export function useArrivalPrompt(
  liveFix: LiveFix | null,
  isPassenger: boolean,
  isSignedIn: boolean,
  onObservationSuccess: () => void,
): UseArrivalPromptResult {
  const [activeIntent, setActiveIntent] = useState<ActiveIntentRecord | null>(() => {
    const saved = readJsonStorage<ActiveIntentRecord>(ACTIVE_INTENT_KEY);
    if (!saved || Date.now() - saved.startedAt > INTENT_MAX_AGE_MS) {
      writeJsonStorage(ACTIVE_INTENT_KEY, null);
      return null;
    }
    return saved;
  });
  const [showPrompt, setShowPrompt] = useState(false);
  const [parkedSpot, setParkedSpot] = useState<ParkedSpotRecord | null>(() =>
    readJsonStorage<ParkedSpotRecord>(PARKED_SPOT_KEY),
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const checkArrivalPrompt = useCallback(async () => {
    const saved = readJsonStorage<ActiveIntentRecord>(ACTIVE_INTENT_KEY);
    if (!saved) {
      return;
    }
    if (Date.now() - saved.startedAt > INTENT_MAX_AGE_MS) {
      writeJsonStorage(ACTIVE_INTENT_KEY, null);
      setActiveIntent(null);
      setShowPrompt(false);
      return;
    }
    if (isMovingTooFast(liveFix?.speed, isPassenger)) {
      return;
    }
    try {
      const pos = await getFreshPosition(liveFix);
      const dist = distanceToZoneMeters(pos, saved.geometry);
      if (dist <= ARRIVAL_RANGE_M + Math.min(pos.accuracy, 50)) {
        setActiveIntent(saved);
        setShowPrompt(true);
      } else {
        // Farther away: clear the record without asking
        writeJsonStorage(ACTIVE_INTENT_KEY, null);
        setActiveIntent(null);
        setShowPrompt(false);
      }
    } catch {
      // Do not disturb the user if GPS cannot be read on resume
    }
  }, [liveFix, isPassenger]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkArrivalPrompt();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setTimeout(() => {
      void checkArrivalPrompt();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [checkArrivalPrompt]);

  useEffect(() => {
    if (!isSignedIn) return;
    const flush = async () => {
      const res = await flushOfflineQueue(async (report) => {
        const supabase = getBrowserSupabaseClient();
        const { error } = await supabase.rpc('submit_observation', {
          p_client_id: report.clientId,
          p_zone: report.zoneId,
          p_group: report.group,
          p_kind: report.kind,
          p_lat: report.lat,
          p_lng: report.lng,
          p_accuracy_m: report.accuracyM,
        });
        if (!error) return { ok: true };
        const code = parseRpcErrorCode(error.message);
        return { ok: false, code, networkError: code === 'UNKNOWN' };
      });
      if (res.sent > 0) {
        onObservationSuccess();
        setStatusMessage(`Sent ${res.sent} queued report${res.sent > 1 ? 's' : ''}.`);
      }
    };

    void flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [isSignedIn, onObservationSuccess]);

  const startGo = useCallback(
    async (
      item: RankedZone,
      signedIn: boolean,
      onRequireAuth: (reason: string) => void,
    ) => {
      if (!signedIn) {
        onRequireAuth('Sign in with Google so ParkPulse can navigate and ask if you found a spot.');
        return;
      }

      const supabase = getBrowserSupabaseClient();
      const { error } = await supabase.rpc('set_intent', {
        p_zone: item.zone.id,
        p_group: item.group,
      });

      if (error) {
        const code = parseRpcErrorCode(error.message);
        if (code === 'AUTH_REQUIRED') {
          onRequireAuth('Please sign in again to continue.');
        } else {
          setStatusMessage(userMessageForError(code));
        }
        return;
      }

      const record: ActiveIntentRecord = {
        zoneId: item.zone.id,
        zoneName: item.zone.name,
        group: item.group,
        geometry: item.zone.geometry,
        startedAt: Date.now(),
      };
      writeJsonStorage(ACTIVE_INTENT_KEY, record);
      setActiveIntent(record);
      setShowPrompt(false);

      const navTarget = pointInsideZone(item.zone.geometry);
      const url = buildGoogleMapsDirectionsUrl(navTarget, 'driving');
      const opened = window.open(url, '_blank', 'noopener,noreferrer');
      if (!opened) {
        window.location.href = url;
      }
    },
    [],
  );

  const answerArrival = useCallback(
    async (
      choice: 'PARKED' | 'COULD_NOT_PARK' | 'DID_NOT_GO',
    ): Promise<{ ok: boolean; markedFullZoneId?: string; code?: RpcErrorCode }> => {
      const current = activeIntent ?? readJsonStorage<ActiveIntentRecord>(ACTIVE_INTENT_KEY);
      if (!current) {
        setShowPrompt(false);
        return { ok: true };
      }

      if (choice === 'DID_NOT_GO') {
        writeJsonStorage(ACTIVE_INTENT_KEY, null);
        setActiveIntent(null);
        setShowPrompt(false);
        return { ok: true };
      }

      let pos: LatLng & { accuracy: number };
      try {
        pos = await getFreshPosition(liveFix);
      } catch {
        setStatusMessage(userMessageForError('GPS_TOO_WEAK'));
        return { ok: false, code: 'GPS_TOO_WEAK' };
      }

      const dist = distanceToZoneMeters(pos, current.geometry);
      const res: SubmitObservationResult = await submitObservation({
        zoneId: current.zoneId,
        zoneName: current.zoneName,
        group: current.group,
        kind: choice,
        lat: pos.lat,
        lng: pos.lng,
        accuracyM: pos.accuracy,
        distanceToZoneM: dist,
        isArrivalAfterGo: true,
      });

      writeJsonStorage(ACTIVE_INTENT_KEY, null);
      setActiveIntent(null);
      setShowPrompt(false);

      if (!res.ok && !res.queued) {
        setStatusMessage(res.message);
        return { ok: false, code: res.code };
      }

      if (res.ok) {
        onObservationSuccess();
      } else if (res.queued) {
        setStatusMessage(res.message);
      }

      if (choice === 'PARKED') {
        const spot: ParkedSpotRecord = {
          zoneId: current.zoneId,
          zoneName: current.zoneName,
          group: current.group,
          geometry: current.geometry,
          lat: pos.lat,
          lng: pos.lng,
          parkedAt: Date.now(),
        };
        writeJsonStorage(PARKED_SPOT_KEY, spot);
        setParkedSpot(spot);
        return { ok: true };
      }

      return { ok: true, markedFullZoneId: current.zoneId };
    },
    [activeIntent, liveFix, onObservationSuccess],
  );

  const markLeaving = useCallback(async () => {
    const spot = parkedSpot ?? readJsonStorage<ParkedSpotRecord>(PARKED_SPOT_KEY);
    if (!spot) return;

    let pos: LatLng & { accuracy: number };
    try {
      pos = await getFreshPosition(liveFix);
    } catch {
      setStatusMessage(userMessageForError('GPS_TOO_WEAK'));
      return;
    }

    const dist = distanceToZoneMeters(pos, spot.geometry);
    const res = await submitObservation({
      zoneId: spot.zoneId,
      zoneName: spot.zoneName,
      group: spot.group,
      kind: 'LEFT',
      lat: pos.lat,
      lng: pos.lng,
      accuracyM: pos.accuracy,
      distanceToZoneM: dist,
    });

    if (res.ok || res.queued) {
      writeJsonStorage(PARKED_SPOT_KEY, null);
      setParkedSpot(null);
      if (res.ok) {
        onObservationSuccess();
        setStatusMessage('Thanks — marked that a space opened.');
      } else {
        setStatusMessage(res.message);
      }
    } else {
      setStatusMessage(res.message);
    }
  }, [liveFix, onObservationSuccess, parkedSpot]);

  const dismissParkedSpot = useCallback(() => {
    writeJsonStorage(PARKED_SPOT_KEY, null);
    setParkedSpot(null);
  }, []);

  const clearStatus = useCallback(() => setStatusMessage(null), []);

  return {
    activeIntent,
    showPrompt,
    parkedSpot,
    statusMessage,
    clearStatus,
    startGo,
    answerArrival,
    markLeaving,
    dismissParkedSpot,
  };
}
