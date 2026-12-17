'use client';

import { useEffect, useState } from 'react';
import type { ZoneDto } from '@/lib/zones/types';

const ZONES_CACHE_KEY = 'parkpulse:zones-cache:v1';

interface CachedZones {
  cell: string;
  zones: ZoneDto[];
}

export interface UseZonesResult {
  zones: ZoneDto[];
  loading: boolean;
  isOfflineFallback: boolean;
  error: string | null;
}

export function useZones(centerCell: string | null): UseZonesResult {
  const [zones, setZones] = useState<ZoneDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOfflineFallback, setIsOfflineFallback] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!centerCell) return;

    const controller = new AbortController();
    let active = true;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/zones?center=${encodeURIComponent(centerCell!)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { zones?: ZoneDto[] };
        if (!active) return;
        const nextZones = Array.isArray(data.zones) ? data.zones : [];
        setZones(nextZones);
        setIsOfflineFallback(false);
        try {
          const cached: CachedZones = { cell: centerCell!, zones: nextZones };
          localStorage.setItem(ZONES_CACHE_KEY, JSON.stringify(cached));
        } catch {
          // Ignore storage quota errors
        }
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError('Could not load parking zones.');
        try {
          const raw = localStorage.getItem(ZONES_CACHE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as CachedZones;
            if (Array.isArray(parsed.zones) && parsed.zones.length > 0) {
              setZones(parsed.zones);
              setIsOfflineFallback(true);
            }
          }
        } catch {
          // Ignore corrupt local cache
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, [centerCell]);

  return { zones, loading, isOfflineFallback, error };
}
