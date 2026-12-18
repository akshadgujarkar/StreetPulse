'use client';

import { useEffect, useRef, useState } from 'react';
import { useSheetSwipeDown } from '@/hooks/useSheetSwipeDown';
import { formatDistance, stateLabel } from '@/lib/zones/filterAndRank';
import type { RankedZone } from '@/lib/zones/types';

interface ArrivalPromptProps {
  open: boolean;
  zoneName: string;
  nextRecommendation: RankedZone | null;
  onAnswer: (choice: 'PARKED' | 'COULD_NOT_PARK' | 'DID_NOT_GO') => Promise<{
    ok: boolean;
    markedFullZoneId?: string;
  }>;
  onSelectNext: (item: RankedZone) => void;
}

export function ArrivalPrompt({
  open,
  zoneName,
  nextRecommendation,
  onAnswer,
  onSelectNext,
}: ArrivalPromptProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [showNextOption, setShowNextOption] = useState(false);
  const swipeDown = useSheetSwipeDown(() => {
    if (showNextOption) setShowNextOption(false);
  });

  const visible = open || showNextOption;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (visible && !dialog.open) dialog.showModal();
    else if (!visible && dialog.open) dialog.close();
  }, [visible]);

  const handleChoice = async (choice: 'PARKED' | 'COULD_NOT_PARK' | 'DID_NOT_GO') => {
    setBusy(true);
    const res = await onAnswer(choice);
    setBusy(false);
    if (choice === 'COULD_NOT_PARK' && res.ok && nextRecommendation) {
      setShowNextOption(true);
    }
  };

  const nextLabel = nextRecommendation
    ? stateLabel(
      nextRecommendation.availability?.state ?? null,
      nextRecommendation.availability?.p ?? null,
      nextRecommendation.isOpen,
    )
    : null;

  return (
    <dialog
      ref={dialogRef}
      closedby="none"
      aria-labelledby="arrival-title"
      className="sheet-shell fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-md rounded-t-3xl border border-slate-200 bg-white px-5 pt-2.5 text-slate-900 shadow-2xl sm:inset-0 sm:m-auto sm:rounded-3xl"
      onPointerDown={swipeDown.onPointerDown}
      onPointerUp={swipeDown.onPointerUp}
    >
      <div aria-hidden="true" className="sheet-grabber" />
      {showNextOption && nextRecommendation ? (
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-amber-700">
            Zone marked full
          </p>
          <h1 id="arrival-title" className="mt-1 text-xl font-extrabold tracking-tight text-slate-950">
            Marked full — try next nearby zone
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Thanks for reporting. Here is the next best option:
          </p>
          <div className="mt-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5">
            <p className="text-base font-extrabold text-slate-950">{nextRecommendation.zone.name}</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-700">
              {nextLabel?.title} · {formatDistance(nextRecommendation.driveMetres)}
            </p>
          </div>
          <div className="mt-4 flex gap-2.5">
            <button
              type="button"
              onClick={() => {
                setShowNextOption(false);
                onSelectNext(nextRecommendation);
              }}
              autoFocus
              className="min-h-12 flex-1 rounded-2xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700"
            >
              Open &amp; Go
            </button>
            <button
              type="button"
              onClick={() => setShowNextOption(false)}
              className="min-h-12 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-800 transition hover:bg-slate-100"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
            Step 3 of 4 · Arrival check
          </p>
          <h1 id="arrival-title" className="mt-1 text-xl font-extrabold tracking-tight text-slate-950">
            Did you find parking at {zoneName}?
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            One tap helps Nagpur drivers behind you.
          </p>
          <div className="mt-4 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleChoice('PARKED')}
              autoFocus
              className="min-h-12 w-full rounded-2xl bg-emerald-700 px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-60"
            >
              Parked
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleChoice('COULD_NOT_PARK')}
              className="min-h-12 w-full rounded-2xl bg-amber-600 px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
            >
              It was full
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleChoice('DID_NOT_GO')}
              className="min-h-12 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
            >
              Did not go
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
