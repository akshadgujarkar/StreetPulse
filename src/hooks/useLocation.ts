'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RERANK_DISTANCE_THRESHOLD_M } from '@/lib/map/config';
import { haversineMeters } from '@/lib/zones/filterAndRank';
import type { LatLng } from '@/lib/zones/types';

export type LocationPermissionStatus = 'prompt' | 'watching' | 'denied' | 'unavailable';

export interface LiveFix extends LatLng {
  accuracy: number;
  speed: number | null;
  timestamp: number;
}

export interface UseLocationResult {
  status: LocationPermissionStatus;
  liveFix: LiveFix | null;
  rankingOrigin: LatLng | null;
  isWeakGps: boolean;
  requestLocation: () => void;
}

export function useLocation(): UseLocationResult {
  const [status, setStatus] = useState<LocationPermissionStatus>(() =>
    typeof navigator !== 'undefined' && !('geolocation' in navigator) ? 'unavailable' : 'prompt',
  );
  const [liveFix, setLiveFix] = useState<LiveFix | null>(null);
  const [rankingOrigin, setRankingOrigin] = useState<LatLng | null>(null);
  const rankingOriginRef = useRef<LatLng | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const enabledRef = useRef(false);

  const stopWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const handleSuccess = useCallback((pos: GeolocationPosition) => {
    const fix: LiveFix = {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      speed: pos.coords.speed,
      timestamp: pos.timestamp,
    };
    setStatus('watching');
    setLiveFix(fix);

    const prev = rankingOriginRef.current;
    if (!prev || haversineMeters(prev, fix) >= RERANK_DISTANCE_THRESHOLD_M) {
      const nextOrigin = { lat: fix.lat, lng: fix.lng };
      rankingOriginRef.current = nextOrigin;
      setRankingOrigin(nextOrigin);
    }
  }, []);

  const handleError = useCallback(
    (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) {
        enabledRef.current = false;
        stopWatch();
        setStatus('denied');
      }
    },
    [stopWatch],
  );

  const startWatch = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unavailable');
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    if (watchIdRef.current !== null) return;

    watchIdRef.current = navigator.geolocation.watchPosition(handleSuccess, handleError, {
      enableHighAccuracy: true,
      maximumAge: 10_000,
      timeout: 15_000,
    });
  }, [handleError, handleSuccess]);

  const requestLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setStatus('unavailable');
      return;
    }
    enabledRef.current = true;
    setStatus('watching');
    startWatch();
  }, [startWatch]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      return;
    }

    let cancelled = false;
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((perm) => {
          if (cancelled) return;
          if (perm.state === 'granted') {
            enabledRef.current = true;
            startWatch();
          } else if (perm.state === 'denied') {
            setStatus('denied');
          }
        })
        .catch(() => {
          // Ignore browsers without permissions API support for geolocation
        });
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (enabledRef.current) {
          startWatch();
        }
      } else {
        stopWatch();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopWatch();
    };
  }, [startWatch, stopWatch]);

  return {
    status,
    liveFix,
    rankingOrigin,
    isWeakGps: liveFix !== null && liveFix.accuracy > 50,
    requestLocation,
  };
}
