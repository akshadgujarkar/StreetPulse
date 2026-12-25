'use client';

import { useState } from 'react';
import type { ParkedSpotRecord } from '@/hooks/useArrivalPrompt';
import { buildGoogleMapsDirectionsUrl } from '@/lib/reporting/reports';

interface ParkedBarProps {
  spot: ParkedSpotRecord;
  onLeaving: () => Promise<void>;
  onDismiss: () => void;
}

export function ParkedBar({
  spot,
  onLeaving,
  onDismiss,
}: ParkedBarProps) {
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
      className="animate-banner rounded-3xl border border-blue-200 bg-white/98 p-4 text-slate-900 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-blue-600" />
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
              Parked in lane · SIMULATED
            </p>
          </div>
          <p className="mt-1 truncate text-lg font-extrabold tracking-tight text-slate-950">
            {spot.zoneName}
          </p>
          <p className="mt-0.5 text-xs font-medium text-slate-600">
            Tap &ldquo;I am leaving&rdquo; when you pull out so the lane estimate updates.
          </p>
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Clear parked lane"
          className="min-h-10 shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
        >
          Dismiss
        </button>
      </div>

      <div className="mt-3.5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleLeave}
          className="min-h-12 flex-1 rounded-2xl bg-blue-600 px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
        >
          {busy ? 'Sending…' : 'I am leaving'}
        </button>

        <a
          href={walkBackUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-900 transition hover:bg-slate-50"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
          >
            <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
            <circle cx="12" cy="10" r="2.5" />
          </svg>
          Maps
        </a>
      </div>
    </section>
  );
}
