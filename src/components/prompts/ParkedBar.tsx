'use client';

import { useState } from 'react';
import type { ParkedSpotRecord } from '@/hooks/useArrivalPrompt';
import { buildGoogleMapsDirectionsUrl } from '@/lib/reporting/reports';
import type { SimParkingSession } from '@/lib/simulation/simClientStore';

interface ParkedBarProps {
  spot: ParkedSpotRecord;
  session?: SimParkingSession | null;
  nowMs?: number;
  onExtendSlot?: (extraSeconds: number) => void;
  onExpireNow?: () => void;
  onLeaving: () => Promise<void>;
  onDismiss: () => void;
}

function formatCountdown(remainingSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(remainingSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ParkedBar({
  spot,
  session = null,
  nowMs = 0,
  onExtendSlot,
  onExpireNow,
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

  const remainingMs = session && nowMs > 0 ? session.expiresAtMs - nowMs : null;
  const remainingSec = remainingMs !== null ? Math.max(0, Math.ceil(remainingMs / 1000)) : null;
  const totalSec = session ? Math.max(1, session.durationSeconds) : 1;
  const pct =
    remainingSec !== null ? Math.min(100, Math.max(0, (remainingSec / totalSec) * 100)) : 100;
  const isExpired = remainingSec !== null && remainingSec <= 0;
  const isWarning = remainingSec !== null && remainingSec > 0 && remainingSec <= 5;

  return (
    <section
      aria-label="Current parked location"
      className={`animate-banner rounded-3xl border p-4 text-slate-900 shadow-2xl backdrop-blur-md ${
        isExpired
          ? 'border-rose-300 bg-rose-50/98'
          : isWarning
            ? 'border-amber-300 bg-amber-50/98'
            : 'border-blue-200 bg-white/98'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                isExpired ? 'bg-rose-600 live-pulse-dot text-rose-600' : isWarning ? 'bg-amber-500' : 'bg-blue-600'
              }`}
            />
            <p
              className={`text-[11px] font-extrabold uppercase tracking-wider ${
                isExpired ? 'text-rose-800' : isWarning ? 'text-amber-900' : 'text-blue-700'
              }`}
            >
              Step 4 of 4 · {isExpired ? 'Stay timer ended' : 'Parked in zone'}
            </p>
          </div>
          <p className="mt-1 truncate text-lg font-extrabold tracking-tight text-slate-950">
            {spot.zoneName}
          </p>
          {remainingSec !== null && (
            <p
              className={`mt-1 text-xs font-semibold ${isExpired ? 'text-rose-800' : 'text-slate-600'
                }`}
            >
              {isExpired ? (
                'Timer ended — tap "I am leaving" to report an open space in this zone, or extend.'
              ) : (
                <>
                  Time remaining:{' '}
                  <span className="inline-block rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums text-slate-950">
                    {formatCountdown(remainingSec)}
                  </span>
                </>
              )}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Clear parked spot"
          className="min-h-10 shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-100 hover:text-slate-950"
        >
          Dismiss
        </button>
      </div>

      {remainingSec !== null && (
        <div
          role="progressbar"
          aria-valuenow={Math.round(pct)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200/80"
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isExpired ? 'bg-rose-600' : isWarning ? 'bg-amber-500' : 'bg-blue-600'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      <div className="mt-3.5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleLeave}
          className={`min-h-12 flex-1 rounded-2xl px-4 py-2.5 text-sm font-extrabold text-white shadow-sm transition disabled:opacity-60 ${
            isExpired ? 'bg-rose-700 hover:bg-rose-800' : 'bg-blue-600 hover:bg-blue-700'
          }`}
        >
          {busy ? 'Sending…' : 'I am leaving'}
        </button>

        {session && !isExpired && onExpireNow && (
          <button
            type="button"
            onClick={onExpireNow}
            className="min-h-12 rounded-2xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100"
          >
            End timer now
          </button>
        )}

        {session && onExtendSlot && (
          <button
            type="button"
            onClick={() => onExtendSlot(15)}
            className="min-h-12 rounded-2xl border border-slate-200 bg-white px-3 text-xs font-bold tabular-nums text-slate-900 transition hover:bg-slate-50"
          >
            +15s
          </button>
        )}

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
