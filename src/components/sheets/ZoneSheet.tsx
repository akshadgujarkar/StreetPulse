'use client';

import { useEffect, useRef, useState } from 'react';
import type { LiveFix } from '@/hooks/useLocation';
import { useSheetSwipeDown } from '@/hooks/useSheetSwipeDown';
import { formatOpeningHours } from '@/lib/hours';
import {
  distanceToZoneMeters,
  isMovingTooFast,
  type ObsKind,
} from '@/lib/reporting/reports';
import { submitObservation } from '@/lib/reporting/submitObservation';
import type { SimulatedFacility } from '@/lib/simulation/nagpurFacilities';
import {
  formatDistance,
  formatReportAge,
  stateLabel,
} from '@/lib/zones/filterAndRank';
import { getMappedSlotsForGroup, type RankedZone } from '@/lib/zones/types';

interface ZoneSheetProps {
  item: RankedZone | null;
  hasDestination: boolean;
  liveFix: LiveFix | null;
  isSignedIn: boolean;
  isPassenger: boolean;
  simulationMode: boolean;
  slotDurationSeconds?: number;
  onChangeSlotDuration?: (seconds: number) => void;
  onTogglePassenger: () => void;
  onRequireAuth: (reason: string) => void;
  onGo: (item: RankedZone) => Promise<void>;
  onSimulateArrival?: (item: RankedZone) => void;
  onSimReport?: (
    item: RankedZone,
    kind: Extract<ObsKind, 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL'>,
  ) => void;
  onObservationSuccess: () => void;
  onClose: () => void;
}

const STATE_BADGE_CLASS: Record<string, string> = {
  LIKELY_FREE: 'bg-emerald-50 text-emerald-900 border-emerald-600/50',
  MAY_BE_TIGHT: 'bg-amber-50 text-amber-950 border-amber-500/60',
  LIKELY_FULL: 'bg-rose-50 text-rose-900 border-rose-500/60',
  NO_RECENT_DATA: 'bg-slate-100 text-slate-900 border-slate-300',
  CLOSED: 'bg-zinc-100 text-zinc-800 border-zinc-300',
};

const STATE_DOT_CLASS: Record<string, string> = {
  LIKELY_FREE: 'bg-emerald-600',
  MAY_BE_TIGHT: 'bg-amber-500',
  LIKELY_FULL: 'bg-rose-600',
  NO_RECENT_DATA: 'bg-slate-400',
  CLOSED: 'bg-zinc-400',
};

export function ZoneSheet({
  item,
  hasDestination,
  liveFix,
  isSignedIn,
  isPassenger,
  simulationMode,
  slotDurationSeconds = 20,
  onChangeSlotDuration,
  onTogglePassenger,
  onRequireAuth,
  onGo,
  onSimulateArrival,
  onSimReport,
  onObservationSuccess,
  onClose,
}: ZoneSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  const [reportBusy, setReportBusy] = useState(false);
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

  const visualKey = !item
    ? 'NO_RECENT_DATA'
    : !item.isOpen
      ? 'CLOSED'
      : (item.availability?.state ?? 'NO_RECENT_DATA');

  const labelInfo = item
    ? stateLabel(item.availability?.state ?? null, item.availability?.p ?? null, item.isOpen)
    : { title: '', subtitle: '' };

  const distanceToZone =
    item && liveFix ? distanceToZoneMeters(liveFix, item.zone.geometry) : Number.POSITIVE_INFINITY;
  const hasGoodGps = liveFix !== null && liveFix.accuracy <= 50;
  const isAtZone = simulationMode || (hasGoodGps && distanceToZone <= 50 + liveFix.accuracy);
  const tooFast = !simulationMode && isMovingTooFast(liveFix?.speed, isPassenger);

  const simMeta = item?.zone as SimulatedFacility | undefined;
  const mappedSlots = item ? getMappedSlotsForGroup(item.zone, item.group) : [];

  const handleGoClick = async () => {
    if (!item) return;
    setGoBusy(true);
    setFeedback(null);
    await onGo(item);
    setGoBusy(false);
  };

  const handleSpotReport = async (kind: Extract<ObsKind, 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL'>) => {
    if (!item) return;
    if (simulationMode && onSimReport) {
      if (!isSignedIn) {
        onRequireAuth('Switch role from Guest to Driver or Attendant to submit simulated reports.');
        return;
      }
      onSimReport(item, kind);
      setFeedback('Simulated report added — estimate updated.');
      return;
    }

    if (!liveFix) return;
    if (!isSignedIn) {
      onRequireAuth('Sign in with Google to share a live parking report.');
      return;
    }

    setReportBusy(true);
    setFeedback(null);
    const res = await submitObservation({
      zoneId: item.zone.id,
      zoneName: item.zone.name,
      group: item.group,
      kind,
      lat: liveFix.lat,
      lng: liveFix.lng,
      accuracyM: liveFix.accuracy,
      distanceToZoneM: distanceToZone,
    });
    setReportBusy(false);

    if (res.ok) {
      onObservationSuccess();
      setFeedback('Thanks — report saved.');
    } else if (res.code === 'AUTH_REQUIRED') {
      onRequireAuth('Please sign in again to share your report.');
    } else {
      setFeedback(res.message);
    }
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
      {item && (
        <div>
          <div aria-hidden="true" className="sheet-grabber" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap gap-1.5">
                {item.zone.isDemo && (
                  <span className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                    {simulationMode ? 'Simulation data' : 'Demo data'}
                  </span>
                )}
                {simMeta?.area && (
                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                    {simMeta.area}
                  </span>
                )}
                {simMeta?.facilityType && (
                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                    {simMeta.facilityType}
                  </span>
                )}
              </div>
              <h1 id="zone-sheet-title" className="text-xl font-extrabold tracking-tight text-slate-950">
                {item.zone.name}
              </h1>
              {simMeta?.address && (
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{simMeta.address}</p>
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

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-sm font-extrabold ${STATE_BADGE_CLASS[visualKey]}`}
            >
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${STATE_DOT_CLASS[visualKey]}`} />
              {labelInfo.title}
            </span>
            <span className="text-sm font-medium text-slate-600">
              {formatReportAge(item.availability?.latestReportAgeSeconds ?? null)}
            </span>
            {item.availability && item.availability.headingThere > 0 && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                {item.availability.headingThere} heading there
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-slate-600">{labelInfo.subtitle}</p>

          <dl className="mt-4 grid grid-cols-2 gap-2.5 text-sm">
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

          {simulationMode && item.isOpen && onChangeSlotDuration && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2.5 text-sm">
              <label htmlFor="slot-duration-select" className="font-bold text-blue-950">
                Parking stay timer
              </label>
              <select
                id="slot-duration-select"
                value={slotDurationSeconds}
                onChange={(e) => onChangeSlotDuration(Number(e.target.value))}
                className="min-h-10 rounded-xl border border-blue-200 bg-white px-3 text-xs font-bold text-slate-900"
              >
                <option value={15}>15 sec (quick expiry)</option>
                <option value={30}>30 sec</option>
                <option value={60}>1 min</option>
                <option value={900}>15 min</option>
              </select>
            </div>
          )}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            {simulationMode && onSimulateArrival && item.isOpen ? (
              <>
                <button
                  type="button"
                  onClick={() => onSimulateArrival(item)}
                  className="min-h-12 flex-1 rounded-2xl bg-blue-600 px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-blue-700"
                >
                  Drive &amp; Park here
                </button>
                <button
                  type="button"
                  disabled={goBusy}
                  onClick={handleGoClick}
                  className="min-h-12 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-slate-100"
                >
                  {goBusy ? 'Opening…' : 'Open Maps'}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!item.isOpen || goBusy}
                onClick={handleGoClick}
                className="min-h-12 w-full rounded-2xl bg-blue-600 px-4 py-3 text-base font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500"
              >
                {!item.isOpen ? 'Closed now' : goBusy ? 'Starting navigation…' : 'Go'}
              </button>
            )}
          </div>

          {item.isOpen && (
            <section aria-label="On-site reporting" className="mt-4 border-t border-slate-100 pt-3.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                {simulationMode ? 'Simulate live report' : 'At this zone right now?'}
              </h2>
              {tooFast ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-sm font-bold text-amber-950">Report when stopped</p>
                  <button
                    type="button"
                    onClick={onTogglePassenger}
                    className="min-h-10 rounded-xl border border-amber-400 bg-white px-3 text-xs font-bold text-amber-950 hover:bg-amber-100/50"
                  >
                    I am a passenger
                  </button>
                </div>
              ) : isAtZone ? (
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={reportBusy}
                    onClick={() => void handleSpotReport('SEEN_PLENTY')}
                    className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-emerald-300 bg-emerald-50/80 px-2 py-2 text-sm font-extrabold text-emerald-900 transition hover:bg-emerald-100 disabled:opacity-60"
                  >
                    Plenty
                  </button>
                  <button
                    type="button"
                    disabled={reportBusy}
                    onClick={() => void handleSpotReport('SEEN_FEW')}
                    className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-amber-300 bg-amber-50/80 px-2 py-2 text-sm font-extrabold text-amber-950 transition hover:bg-amber-100 disabled:opacity-60"
                  >
                    A few
                  </button>
                  <button
                    type="button"
                    disabled={reportBusy}
                    onClick={() => void handleSpotReport('SEEN_FULL')}
                    className="flex min-h-12 flex-col items-center justify-center rounded-2xl border border-rose-300 bg-rose-50/80 px-2 py-2 text-sm font-extrabold text-rose-900 transition hover:bg-rose-100 disabled:opacity-60"
                  >
                    Full
                  </button>
                </div>
              ) : (
                <p className="mt-1.5 text-xs text-slate-500">
                  {hasGoodGps
                    ? 'Move within 50 m of this zone to share a live report.'
                    : 'Allow GPS with 50 m or better accuracy to report here.'}
                </p>
              )}
            </section>
          )}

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
