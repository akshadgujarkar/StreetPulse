'use client';

import { useEffect, useRef } from 'react';
import { useSheetSwipeDown } from '@/hooks/useSheetSwipeDown';

interface HowItWorksDialogProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_STEPS = [
  {
    num: '1',
    title: 'Software-only lane chance (SIMULATED)',
    body: 'No sensors, cameras, or attendants. Every lane shows an estimated chance of parking (0–100%), confidence, and last updated time — never a booked or guaranteed slot.',
  },
  {
    num: '2',
    title: 'Hourly baseline + app-user events',
    body: 'Estimates start from each lane’s hourly usual occupancy (weekday, weekend, or event day) and adjust from PARKED, LEFT, and PASSED_WITHOUT_PARKING app events, fading back over a 10-minute half-life.',
  },
  {
    num: '3',
    title: 'Green / Amber / Red lane ranking',
    body: 'Drop a destination pin or search Sitabuldi landmarks. ParkPulse recommends the best lane by estimated chance of parking and walking distance.',
  },
  {
    num: '4',
    title: 'Inspect truth vs estimate in the Demo screen',
    body: 'Switch to the Demo tab to compare simulated true occupancy against the blind estimator, adjust app adoption (5%–50%), control speed (1x/10x/60x), and trigger rush hour, local events, or non-app lane floods.',
  },
];

export function HowItWorksDialog({ open, onClose }: HowItWorksDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const swipeDown = useSheetSwipeDown(onClose);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      closeRef.current();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="guide-title"
      className="sheet-shell fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white px-5 pt-2.5 text-slate-900 shadow-2xl sm:inset-0 sm:m-auto sm:rounded-3xl"
      onPointerDown={swipeDown.onPointerDown}
      onPointerUp={swipeDown.onPointerUp}
    >
      <div aria-hidden="true" className="sheet-grabber" />
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700">
            SIMULATED · Quick tour
          </p>
          <h1 id="guide-title" className="text-xl font-extrabold tracking-tight text-slate-950">
            How ParkPulse works
          </h1>
        </div>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="min-h-11 min-w-11 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-bold text-slate-800 transition hover:bg-slate-100"
        >
          Got it
        </button>
      </div>

      <ol className="mt-4 space-y-2.5">
        {GUIDE_STEPS.map((s) => (
          <li key={s.num} className="flex gap-3 rounded-2xl border border-slate-100 bg-slate-50/90 p-3.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-extrabold text-white shadow-2xs">
              {s.num}
            </span>
            <div>
              <p className="text-sm font-bold text-slate-950">{s.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </dialog>
  );
}
