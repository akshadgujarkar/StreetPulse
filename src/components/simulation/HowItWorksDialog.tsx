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
    title: 'Pick your vehicle & Nagpur area',
    body: 'Tap the top pills to pick your vehicle (2-Wheeler, Hatchback, Sedan, SUV) and area (Sitabuldi, Sadar, Civil Lines, Dharampeth). You can also tap the map to search near a destination.',
  },
  {
    num: '2',
    title: 'Select a verified 3D zone polygon',
    body: 'Verified zones appear as 3D polygons (green solid = likely free, amber dashed = may be tight, red dotted = likely full). Individual spaces appear inside a polygon only when physically mapped.',
  },
  {
    num: '3',
    title: 'Tap "Drive & Park here" to simulate the trip',
    body: 'Watch your car drive along the route on the 3D map. When you arrive, confirm "Parked" (starts your stay timer) or "It was full" (instantly suggests the next best zone).',
  },
  {
    num: '4',
    title: 'Get notified when your timer ends',
    body: 'When your stay timer reaches 00:00, an alert notifies you. Tap "I am leaving" to report an open space back to the live Nagpur feed for the next driver.',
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
            Quick tour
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
