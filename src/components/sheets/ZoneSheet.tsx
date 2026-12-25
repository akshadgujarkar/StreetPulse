'use client';

import { useEffect, useRef, useState } from 'react';
import { useSheetSwipeDown } from '@/hooks/useSheetSwipeDown';
import { formatOpeningHours } from '@/lib/hours';
import { formatDistance, formatReportAge } from '@/lib/zones/filterAndRank';
import { zoneMetric, zoneStatus, type ZoneStatusKey } from '@/lib/zones/presentation';
import type { AppEventKind, RankedZone } from '@/lib/zones/types';

interface ZoneSheetProps {
  item: RankedZone | null;
  hasDestination: boolean;
  onGo: (item: RankedZone) => Promise<void>;
  onSimulateArrival: (item: RankedZone) => void;
  onSimReport: (item: RankedZone, kind: AppEventKind) => void;
  onClose: () => void;
}

const STATUS_BADGE_CLASS: Record<ZoneStatusKey, string> = {
  LIKELY: 'bg-green-700 text-white border-green-700',
  UNCERTAIN: 'bg-amber-400 text-amber-950 border-amber-400',
  UNLIKELY: 'bg-red-600 text-white border-red-600',
  CLOSED: 'bg-slate-200 text-slate-700 border-slate-300',
};

const CONFIDENCE_LABEL = {
  low: 'Low confidence',
  medium: 'Medium confidence',
  high: 'High confidence',
} as const;

export function ZoneSheet({
  item,
  hasDestination,
  onGo,
  onSimulateArrival,
  onSimReport,
  onClose,
}: ZoneSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  const [goBusy, setGoBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const swipeDown = useSheetSwipeDown(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (item && !dialog.open) {
      dialog.showModal();
    } else if (!item && dialog.open) {
      dialog.close();
    }
  }, [item]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      setFeedback(null);
      closeRef.current();
    };
    dialog.addEventListener('close', handleClose);

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, []);

  const status = item ? zoneStatus(item) : null;
  const metric = item ? zoneMetric(item, hasDestination) : null;
  const avail = item?.availability ?? null;
  const trustLine = avail
    ? `${formatReportAge(avail.latestReportAgeSeconds)} · ${CONFIDENCE_LABEL[avail.confidence]}`
    : 'Usual pattern · no recent events';

  const legalLine = item
    ? [
        item.isOpen ? 'Simulated on-street lane' : 'Lane closed now',
        formatOpeningHours(item.zone.openFrom, item.zone.openTo),
        item.zone.feeNote || 'Check local signage',
      ].join(' · ')
    : '';

  const handleGoClick = async () => {
    if (!item) return;
    setGoBusy(true);
    setFeedback(null);
    await onGo(item);
    setGoBusy(false);
  };

  const handleSpotReport = (kind: AppEventKind) => {
    if (!item) return;
    onSimReport(item, kind);
    setFeedback(`Emitted ${kind} event — lane estimate updated.`);
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="zone-sheet-title"
      className="sheet-shell fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200 bg-white px-5 pt-2.5 text-slate-900 shadow-2xl sm:inset-0 sm:m-auto sm:rounded-3xl"
      onPointerDown={swipeDown.onPointerDown}
      onPointerUp={swipeDown.onPointerUp}
    >
      {item && status && metric && (
        <div>
          <div aria-hidden="true" className="sheet-grabber" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 id="zone-sheet-title" className="text-xl font-extrabold tracking-tight text-slate-950">
                {item.zone.name}
              </h1>
              <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-blue-700">
                SIMULATED LANE ESTIMATE · NO GUARANTEED SLOT
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                onClose();
              }}
              autoFocus
              aria-label="Close lane details"
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xl font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-extrabold ${STATUS_BADGE_CLASS[status.key]}`}
            >
              <span aria-hidden="true">{status.glyph}</span>
              {status.label}
            </span>
            {avail && (
              <span className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-800">
                Est. ~{avail.estimatedFreeSpaces} / {item.spaces} free spaces
              </span>
            )}
            {avail && avail.headingThere > 0 && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                {avail.headingThere} heading there
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs font-medium text-slate-500">{trustLine}</p>

          <p className="mt-3 flex items-start gap-2 rounded-2xl border border-green-200 bg-green-50/70 px-3 py-2 text-xs font-semibold text-green-950">
            <span aria-hidden="true" className="mt-0.5 inline-block h-1.5 w-4 shrink-0 rounded-sm bg-green-500" />
            <span>{legalLine}</span>
          </p>

          <div className="mt-3 flex items-baseline justify-between gap-3">
            <p className="text-2xl font-extrabold tabular-nums text-slate-950">
              {metric.minutes} min
              <span className="ml-1.5 text-sm font-bold text-slate-500">
                {metric.kind === 'walk' ? 'walk to destination' : 'drive from you'}
              </span>
            </p>
            <span className="text-xs font-semibold text-slate-500">
              {formatDistance(metric.kind === 'walk' ? item.walkMetres : item.driveMetres)}
            </span>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={!item.isOpen}
              onClick={() => onSimulateArrival(item)}
              className="min-h-12 flex-1 rounded-2xl bg-blue-600 px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500"
            >
              {item.isOpen ? 'Go' : 'Closed now'}
            </button>
            <button
              type="button"
              disabled={goBusy || !item.isOpen}
              onClick={handleGoClick}
              className="min-h-12 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-slate-100 disabled:opacity-50"
            >
              {goBusy ? 'Opening…' : 'Google Maps'}
            </button>
          </div>

          <details className="mt-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-1.5">
            <summary className="min-h-10 cursor-pointer py-2 text-sm font-bold text-slate-800">
              Lane estimate &amp; manual event simulation
            </summary>
            <div className="pb-3">
              <dl className="mt-1 grid grid-cols-2 gap-2.5 text-sm">
                <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                  <dt className="text-xs font-semibold text-slate-500">Chance of parking</dt>
                  <dd className="mt-0.5 text-base font-extrabold tabular-nums text-slate-950">
                    {avail ? `${avail.chanceOfParking}%` : '—'}
                  </dd>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                  <dt className="text-xs font-semibold text-slate-500">Lane capacity (est.)</dt>
                  <dd className="mt-0.5 text-base font-extrabold tabular-nums text-slate-950">
                    ~{item.spaces} spaces
                  </dd>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                  <dt className="text-xs font-semibold text-slate-500">Usual hourly occupancy</dt>
                  <dd className="mt-0.5 font-bold tabular-nums text-slate-950">
                    {avail ? `${Math.round(avail.usualOccupancy * 100)}%` : '—'}
                  </dd>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                  <dt className="text-xs font-semibold text-slate-500">Drive / Walk</dt>
                  <dd className="mt-0.5 font-bold tabular-nums text-slate-950">
                    {formatDistance(item.driveMetres)}
                    {hasDestination ? ` / ${formatDistance(item.walkMetres)} walk` : ''}
                  </dd>
                </div>
              </dl>

              {item.isOpen && (
                <section aria-label="Driver app events" className="mt-4 border-t border-slate-100 pt-3.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Emit app-user event (SIMULATED)
                  </h2>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSpotReport('PARKED')}
                      className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-blue-300 bg-blue-50/80 px-2 py-2 text-xs font-extrabold text-blue-900 transition hover:bg-blue-100"
                    >
                      Parked
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSpotReport('PASSED_WITHOUT_PARKING')}
                      className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-rose-300 bg-rose-50/80 px-2 py-2 text-xs font-extrabold text-rose-900 transition hover:bg-rose-100"
                    >
                      Passed (Full)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSpotReport('LEFT')}
                      className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-emerald-300 bg-emerald-50/80 px-2 py-2 text-xs font-extrabold text-emerald-900 transition hover:bg-emerald-100"
                    >
                      Left lane
                    </button>
                  </div>
                </section>
              )}
            </div>
          </details>

          {feedback && (
            <p role="status" className="mt-3 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white">
              {feedback}
            </p>
          )}

          <p className="mt-3 text-center text-xs text-slate-400">
            SIMULATED software-only estimate. Follow road signs; lanes are never booked or guaranteed.
          </p>
        </div>
      )}
    </dialog>
  );
}
