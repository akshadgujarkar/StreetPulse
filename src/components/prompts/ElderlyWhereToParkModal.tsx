'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSheetSwipeDown } from '@/hooks/useSheetSwipeDown';
import {
  hasGoogleMapsApiKeyConfigured,
  searchLowWalkDestinations,
  type LowWalkDestinationPlace,
} from '@/lib/places/lowWalkPlaces';
import { formatDistance } from '@/lib/zones/filterAndRank';
import type { LatLng } from '@/lib/zones/types';

interface ElderlyWhereToParkModalProps {
  open: boolean;
  origin: LatLng;
  onSelectPlace: (place: LowWalkDestinationPlace) => void;
  onClose: () => void;
}

export function ElderlyWhereToParkModal({
  open,
  origin,
  onSelectPlace,
  onClose,
}: ElderlyWhereToParkModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  const [query, setQuery] = useState('');
  const swipeDown = useSheetSwipeDown(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = '';
      setQuery('');
      closeRef.current();
    };
    dialog.addEventListener('close', handleClose);
    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const places = useMemo(
    () => searchLowWalkDestinations(query, origin),
    [query, origin],
  );
  const googleApiReady = hasGoogleMapsApiKeyConfigured();

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="elderly-where-title"
      className="sheet-shell fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200 bg-white px-5 pt-2.5 text-slate-900 shadow-2xl sm:inset-0 sm:m-auto sm:rounded-3xl"
      onPointerDown={swipeDown.onPointerDown}
      onPointerUp={swipeDown.onPointerUp}
    >
      <div aria-hidden="true" className="sheet-grabber" />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="inline-flex items-center rounded-full bg-violet-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6D28D9]">
            Elderly / Low-Walk Mode
          </span>
          <h1
            id="elderly-where-title"
            className="mt-1.5 text-xl font-extrabold tracking-tight text-slate-950"
          >
            Where do you want to park?
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Pick or search a destination to check if safe on-site parking exists or find nearest private bays.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close destination picker"
          className="flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-lg font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      {/* Search bar */}
      <div className="mt-3.5">
        <div className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 transition focus-within:border-[#7C3AED] focus-within:bg-white focus-within:ring-2 focus-within:ring-violet-600/15">
          <svg
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4 shrink-0 text-slate-400"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
              clipRule="evenodd"
            />
          </svg>
          <input
            aria-label="Search where to park"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search destination (e.g. Sitabuldi Market, Fortune Mall)…"
            autoFocus
            className="min-w-0 flex-1 bg-transparent text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-800"
            >
              ×
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[11px] font-medium text-slate-400">
          {googleApiReady
            ? 'Connected to Google Maps Places API'
            : 'Simulated Places lookup (ready for Google Maps API key)'}
        </p>
      </div>

      {/* Nearest locations list */}
      <div className="mt-3">
        <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
          Nearest locations
        </p>
        <ul className="space-y-2">
          {places.map((place) => (
            <li key={place.id}>
              <button
                type="button"
                onClick={() => {
                  onSelectPlace(place);
                }}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 px-3.5 py-3 text-left transition hover:border-violet-300 hover:bg-violet-50/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-950">{place.name}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">{place.area}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-lg bg-white px-2 py-0.5 text-xs font-extrabold tabular-nums text-slate-800 ring-1 ring-slate-200">
                    {formatDistance(place.distanceMeters)}
                  </span>
                  <span aria-hidden="true" className="text-sm font-bold text-[#7C3AED]">
                    →
                  </span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
