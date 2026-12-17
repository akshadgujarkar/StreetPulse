'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AVAILABILITY_POLL_MS } from '@/lib/map/config';
import type { AvailabilityItemDto, AvailabilityResponseDto } from '@/lib/zones/types';

export interface UseAvailabilityResult {
  items: AvailabilityItemDto[];
  generatedAt: string | null;
  unavailable: boolean;
  refresh: () => void;
}

export function useAvailability(centerCell: string | null): UseAvailabilityResult {
  const [items, setItems] = useState<AvailabilityItemDto[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const fetchRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (!centerCell) return;

    let active = true;
    let timerId: number | null = null;
    let controller: AbortController | null = null;

    async function fetchOnce() {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      controller?.abort();
      controller = new AbortController();
      try {
        const res = await fetch(`/api/availability?center=${encodeURIComponent(centerCell!)}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as AvailabilityResponseDto;
        if (!active) return;
        setItems(Array.isArray(data.items) ? data.items : []);
        setGeneratedAt(data.generatedAt ?? null);
        setUnavailable(false);
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return;
        setUnavailable(true);
      }
    }

    fetchRef.current = fetchOnce;

    function startPolling() {
      if (timerId !== null) return;
      timerId = window.setInterval(() => {
        void fetchOnce();
      }, AVAILABILITY_POLL_MS);
    }

    function stopPolling() {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void fetchOnce();
        startPolling();
      } else {
        stopPolling();
      }
    };

    void fetchOnce();
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      startPolling();
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      fetchRef.current = null;
      controller?.abort();
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [centerCell]);

  const refresh = useCallback(() => {
    void fetchRef.current?.();
  }, []);

  return { items, generatedAt, unavailable, refresh };
}
