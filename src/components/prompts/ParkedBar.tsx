'use client';

import { useState } from 'react';
import type { ParkedSpotRecord } from '@/hooks/useArrivalPrompt';
import { buildGoogleMapsDirectionsUrl } from '@/lib/reporting/reports';

interface ParkedBarProps {
  spot: ParkedSpotRecord;
  onLeaving: () => Promise<void>;
  onDismiss: () => void;
}

export function ParkedBar({ spot, onLeaving, onDismiss }: ParkedBarProps) {
  const [busy, setBusy] = useState(false);
  const walkBackUrl = buildGoogleMapsDirectionsUrl({ lat: spot.lat, lng: spot.lng }, 'walking');

  const handleLeave = async () => {
    setBusy(true);
    await onLeaving();
    setBusy(false);
  };

  return (
    <section
      aria-label="Current parked location"
      className="z-10 border-t border-emerald-200 bg-emerald-50 px-3 py-2.5 text-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-base font-semibold text-emerald-950">
          Parked at <span className="underline">{spot.zoneName}</span>
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Clear parked spot"
          className="min-h-11 rounded-lg px-2.5 text-sm font-medium text-slate-700 hover:bg-emerald-100"
        >
          Clear
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleLeave}
          className="min-h-12 flex-1 rounded-xl bg-emerald-700 px-4 py-2.5 text-base font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Sending…' : 'I am leaving'}
        </button>
        <a
          href={walkBackUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-emerald-800 bg-white px-4 py-2.5 text-base font-semibold text-emerald-950"
        >
          Walk back to vehicle
        </a>
      </div>
    </section>
  );
}
