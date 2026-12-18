'use client';

import { useEffect, useRef, useState } from 'react';
import { useSheetSwipeDown } from '@/hooks/useSheetSwipeDown';
import { formatOpeningHours } from '@/lib/hours';
import type { ObsKind } from '@/lib/reporting/reports';
import type { SimulatedFacility } from '@/lib/simulation/nagpurFacilities';
import { formatDistance, formatReportAge } from '@/lib/zones/filterAndRank';
import { zoneMetric, zoneStatus, type ZoneStatusKey } from '@/lib/zones/presentation';
import { getMappedSlotsForGroup, type RankedZone } from '@/lib/zones/types';

interface ZoneSheetProps {
  item: RankedZone | null;
  hasDestination: boolean;
  slotDurationSeconds?: number;
  onChangeSlotDuration?: (seconds: number) => void;
  onGo: (item: RankedZone) => Promise<void>;
  onSimulateArrival: (item: RankedZone) => void;
  onSimReport: (
    item: RankedZone,
    kind: Extract<ObsKind, 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL'>,
  ) => void;
  onClose: () => void;
}

const STATUS_BADGE_CLASS: Record<ZoneStatusKey, string> = {
  FREE: 'bg-green-700 text-white border-green-700',
  LIKELY_FREE: 'bg-green-200 text-green-950 border-green-300',
  USUALLY: 'bg-slate-400 text-white border-slate-400',
  TIGHT: 'bg-amber-400 text-amber-950 border-amber-400',
  FULL: 'bg-red-600 text-white border-red-600',
  CLOSED: 'bg-slate-200 text-slate-700 border-slate-300',
};

const ONE_HOUR_SECONDS = 60 * 60;
const TWO_HOURS_SECONDS = 2 * ONE_HOUR_SECONDS;

function getInitialCustomDuration(seconds: number): {
  value: string;
  unit: 'hrs' | 'mins';
} {
  if (seconds > 0 && seconds % ONE_HOUR_SECONDS === 0) {
    return { value: String(seconds / ONE_HOUR_SECONDS), unit: 'hrs' };
  }

  return { value: String(seconds / 60), unit: 'mins' };
}

export function ZoneSheet({
  item,
  hasDestination,
  slotDurationSeconds = ONE_HOUR_SECONDS,
  onChangeSlotDuration,
  onGo,
  onSimulateArrival,
  onSimReport,
  onClose,
}: ZoneSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  const [goBusy, setGoBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const initialCustomDuration = getInitialCustomDuration(slotDurationSeconds);
  const [customDuration, setCustomDuration] = useState(initialCustomDuration.value);
  const [customUnit, setCustomUnit] = useState<'hrs' | 'mins'>(
    initialCustomDuration.unit,
  );
  const [isCustomDurationSelected, setIsCustomDurationSelected] = useState(
    slotDurationSeconds !== ONE_HOUR_SECONDS &&
      slotDurationSeconds !== TWO_HOURS_SECONDS,
  );
  const swipeDown = useSheetSwipeDown(onClose);

  const durationSelectValue = isCustomDurationSelected
    ? 'custom'
    : String(slotDurationSeconds);

  const updateCustomDuration = (value: string, unit: 'hrs' | 'mins') => {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      onChangeSlotDuration?.(parsed * (unit === 'hrs' ? ONE_HOUR_SECONDS : 60));
    }
  };

  const handleDurationChange = (value: string) => {
    if (value === 'custom') {
      setIsCustomDurationSelected(true);
      updateCustomDuration(customDuration, customUnit);
      return;
    }

    setIsCustomDurationSelected(false);
    onChangeSlotDuration?.(Number(value));
  };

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

    let cleanupFallback: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return (
          e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
        );
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback?.();
    };
  }, []);

  const status = item ? zoneStatus(item) : null;
  const metric = item ? zoneMetric(item, hasDestination) : null;
  const trustLine = item
    ? item.availability && item.availability.state !== 'NO_RECENT_DATA'
      ? `${formatReportAge(item.availability.latestReportAgeSeconds)} · ${item.availability.confidence.toLowerCase()} confidence`
      : 'No recent reports — based on the usual pattern'
    : '';

  const simMeta = item?.zone as SimulatedFacility | undefined;
  const mappedSlots = item ? getMappedSlotsForGroup(item.zone, item.group) : [];
  const legalLine = item
    ? [
        item.isOpen ? 'Legal parking' : 'Legal parking (closed now)',
        simMeta?.facilityType ?? 'marked zone',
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

  const handleSpotReport = (kind: Extract<ObsKind, 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL'>) => {
    if (!item) return;
    onSimReport(item, kind);
    setFeedback('Report added — estimate updated.');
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
              {item.zone.isDemo && (
                <p className="mt-0.5 text-[11px] font-bold uppercase tracking-wider text-blue-700">Demo data</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                onClose();
              }}
              autoFocus
              aria-label="Close zone details"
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
            {item.availability && item.availability.headingThere > 0 && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                {item.availability.headingThere} heading there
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
              More about this zone
            </summary>
            <div className="pb-3">
              <dl className="mt-1 grid grid-cols-2 gap-2.5 text-sm">
                <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                  <dt className="text-xs font-semibold text-slate-500">Drive distance</dt>
                  <dd className="mt-0.5 text-base font-extrabold tabular-nums text-slate-950">
                    {formatDistance(item.driveMetres)}
                  </dd>
                </div>
                {hasDestination ? (
                  <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                    <dt className="text-xs font-semibold text-slate-500">Walk to pin</dt>
                    <dd className="mt-0.5 text-base font-extrabold tabular-nums text-slate-950">
                      {formatDistance(item.walkMetres)}
                    </dd>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                    <dt className="text-xs font-semibold text-slate-500">Hours</dt>
                    <dd className="mt-0.5 text-base font-bold text-slate-950">
                      {formatOpeningHours(item.zone.openFrom, item.zone.openTo)}
                    </dd>
                  </div>
                )}
                <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                  <dt className="text-xs font-semibold text-slate-500">Estimated zone capacity</dt>
                  <dd className="mt-0.5 font-bold text-slate-950">
                    ~{item.spaces} {item.group === 'TWO_WHEELER' ? '2-wheeler' : '4-wheeler'} capacity
                  </dd>
                </div>
                {hasDestination && (
                  <div className="rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                    <dt className="text-xs font-semibold text-slate-500">Hours</dt>
                    <dd className="mt-0.5 font-bold text-slate-950">
                      {formatOpeningHours(item.zone.openFrom, item.zone.openTo)}
                    </dd>
                  </div>
                )}
                <div className={hasDestination ? 'col-span-2 rounded-2xl border border-slate-100 bg-slate-50/90 p-3' : 'rounded-2xl border border-slate-100 bg-slate-50/90 p-3'}>
                  <dt className="text-xs font-semibold text-slate-500">Fee note</dt>
                  <dd className="mt-0.5 font-bold text-slate-950">
                    {item.zone.feeNote || 'Check local signage'}
                  </dd>
                </div>
                <div className="col-span-2 rounded-2xl border border-slate-100 bg-slate-50/90 p-3">
                  <dt className="text-xs font-semibold text-slate-500">Mapping representation</dt>
                  <dd className="mt-0.5 text-xs font-semibold text-slate-800">
                    {mappedSlots.length > 0
                      ? `Verified zone polygon + ${mappedSlots.length} individually mapped slot record(s)`
                      : 'Zone polygon only (individual spaces not mapped)'}
                  </dd>
                </div>
              </dl>

              <details className="mt-3 rounded-2xl border border-slate-200 bg-white px-3.5 py-1.5">
                <summary className="min-h-10 cursor-pointer py-2 text-sm font-bold text-slate-800">
                  About this zone
                </summary>
                <dl className="space-y-2 pb-2.5 text-xs text-slate-600">
                  {mappedSlots.length > 0 && (
                    <div>
                      <dt className="font-bold text-slate-700">Individually mapped slots</dt>
                      <dd className="mt-1 flex flex-wrap gap-1.5">
                        {mappedSlots.map((slot) => (
                          <span
                            key={slot.id}
                            title={`${slot.mappedSource} (${slot.mappedAt})`}
                            className="rounded-md border border-teal-700/30 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-900"
                          >
                            {slot.label}
                          </span>
                        ))}
                      </dd>
                    </div>
                  )}
                  {simMeta?.verificationStatus && (
                    <div>
                      <dt className="font-bold text-slate-700">Sheet status</dt>
                      <dd className="mt-0.5">
                        {simMeta.verificationStatus}
                        {simMeta.capacityEstimated === 'YES' ? ' · Rough estimated capacity' : ''}
                        {simMeta.sourceNote ? ` (${simMeta.sourceNote})` : ''}
                      </dd>
                    </div>
                  )}
                  {item.zone.verifiedAt && (
                    <div>
                      <dt className="font-bold text-slate-700">Reference date</dt>
                      <dd className="mt-0.5">{item.zone.verifiedAt}</dd>
                    </div>
                  )}
                </dl>
              </details>

              {item.isOpen && onChangeSlotDuration && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2.5 text-sm">
                  <label htmlFor="slot-duration-select" className="font-bold text-blue-950">
                    Parking stay timer
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      id="slot-duration-select"
                      value={durationSelectValue}
                      onChange={(e) => handleDurationChange(e.target.value)}
                      className="min-h-10 rounded-xl border border-blue-200 bg-white px-3 text-xs font-bold text-slate-900"
                    >
                      <option value={ONE_HOUR_SECONDS}>1 hr</option>
                      <option value={TWO_HOURS_SECONDS}>2 hr</option>
                      <option value="custom">Custom</option>
                    </select>
                    {durationSelectValue === 'custom' && (
                      <>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={customDuration}
                          onChange={(e) => {
                            const value = e.target.value;
                            setCustomDuration(value);
                            updateCustomDuration(value, customUnit);
                          }}
                          aria-label="Custom parking stay duration"
                          className="min-h-10 w-20 rounded-xl border border-blue-200 bg-white px-3 text-xs font-bold text-slate-900"
                        />
                        <select
                          value={customUnit}
                          onChange={(e) => {
                            const unit = e.target.value as 'hrs' | 'mins';
                            setCustomUnit(unit);
                            updateCustomDuration(customDuration, unit);
                          }}
                          aria-label="Custom parking stay duration unit"
                          className="min-h-10 rounded-xl border border-blue-200 bg-white px-3 text-xs font-bold text-slate-900"
                        >
                          <option value="hrs">hrs</option>
                          <option value="mins">mins</option>
                        </select>
                      </>
                    )}
                  </div>
                </div>
              )}

              {item.isOpen && (
                <section aria-label="On-site reporting" className="mt-4 border-t border-slate-100 pt-3.5">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    At this zone right now?
                  </h2>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSpotReport('SEEN_PLENTY')}
                        className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-emerald-300 bg-emerald-50/80 px-2 py-2 text-sm font-extrabold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-60"
                      >
                        Plenty
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSpotReport('SEEN_FEW')}
                        className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-amber-300 bg-amber-50/80 px-2 py-2 text-sm font-extrabold text-amber-950 transition hover:bg-amber-100 disabled:opacity-60"
                      >
                        A few
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSpotReport('SEEN_FULL')}
                        className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-rose-300 bg-rose-50/80 px-2 py-2 text-sm font-extrabold text-rose-900 transition hover:bg-rose-100 disabled:opacity-60"
                      >
                        Full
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
            Follow signs on the road. ParkPulse cannot guarantee a space.
          </p>
        </div>
      )}
    </dialog>
  );
}
