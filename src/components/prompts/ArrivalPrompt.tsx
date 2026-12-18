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
      className="sheet-shell fixed inset-x-0 bottom-0 top-auto m-0 mx-auto w-full max-w-md rounded-t-2xl border border-slate-200 bg-white px-5 pt-2 text-slate-900 shadow-2xl sm:inset-0 sm:m-auto sm:rounded-2xl"
      onPointerDown={swipeDown.onPointerDown}
      onPointerUp={swipeDown.onPointerUp}
    >
      <div aria-hidden="true" className="sheet-grabber" />
      {showNextOption && nextRecommendation ? (
        <div>
          <h1 id="arrival-title" className="text-xl font-bold text-slate-950">
            Marked full — try next nearby zone
          </h1>
          <p className="mt-1 text-base text-slate-700">
            Thanks for reporting. Here is the next best option:
          </p>
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-base font-bold text-slate-950">{nextRecommendation.zone.name}</p>
            <p className="mt-0.5 text-sm text-slate-700">
              {nextLabel?.title} · {formatDistance(nextRecommendation.driveMetres)}
            </p>
          </div>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={() => {
                setShowNextOption(false);
                onSelectNext(nextRecommendation);
              }}
              autoFocus
              className="min-h-12 flex-1 rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white"
            >
              Open &amp; Go
            </button>
            <button
              type="button"
              onClick={() => setShowNextOption(false)}
              className="min-h-12 rounded-xl border border-slate-300 px-4 py-3 text-base font-medium text-slate-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <div>
          <h1 id="arrival-title" className="text-xl font-bold text-slate-950">
            Did you find parking at {zoneName}?
          </h1>
          <p className="mt-1 text-base text-slate-700">
            One tap helps drivers behind you.
          </p>
          <div className="mt-4 flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleChoice('PARKED')}
              autoFocus
              className="min-h-12 w-full rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white disabled:opacity-60"
            >
              Parked
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleChoice('COULD_NOT_PARK')}
              className="min-h-12 w-full rounded-xl bg-amber-600 px-4 py-3 text-base font-semibold text-white disabled:opacity-60"
            >
              It was full
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleChoice('DID_NOT_GO')}
              className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-medium text-slate-800 disabled:opacity-60"
            >
              Did not go
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
