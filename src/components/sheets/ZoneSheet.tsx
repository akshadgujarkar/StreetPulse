'use client';

import { useEffect, useRef, useState } from 'react';
import type { LiveFix } from '@/hooks/useLocation';
import { formatOpeningHours } from '@/lib/hours';
import {
  distanceToZoneMeters,
  isMovingTooFast,
  type ObsKind,
} from '@/lib/reporting/reports';
import { submitObservation } from '@/lib/reporting/submitObservation';
import {
  formatDistance,
  formatReportAge,
  stateLabel,
} from '@/lib/zones/filterAndRank';
import type { RankedZone } from '@/lib/zones/types';

interface ZoneSheetProps {
  item: RankedZone | null;
  hasDestination: boolean;
  liveFix: LiveFix | null;
  isSignedIn: boolean;
  isPassenger: boolean;
  onTogglePassenger: () => void;
  onRequireAuth: (reason: string) => void;
  onGo: (item: RankedZone) => Promise<void>;
  onObservationSuccess: () => void;
  onClose: () => void;
}

const STATE_BADGE_CLASS: Record<string, string> = {
  LIKELY_FREE: 'bg-emerald-100 text-emerald-900 border-emerald-700',
  MAY_BE_TIGHT: 'bg-amber-100 text-amber-900 border-amber-700',
  LIKELY_FULL: 'bg-rose-100 text-rose-900 border-rose-700',
  NO_RECENT_DATA: 'bg-slate-100 text-slate-900 border-slate-500',
  CLOSED: 'bg-zinc-200 text-zinc-900 border-zinc-500',
};

export function ZoneSheet({
  item,
  hasDestination,
  liveFix,
  isSignedIn,
  isPassenger,
  onTogglePassenger,
  onRequireAuth,
  onGo,
  onObservationSuccess,
  onClose,
}: ZoneSheetProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  const [reportBusy, setReportBusy] = useState(false);
  const [goBusy, setGoBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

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
  const isAtZone = hasGoodGps && distanceToZone <= 50 + liveFix.accuracy;
  const tooFast = isMovingTooFast(liveFix?.speed, isPassenger);

  const handleGoClick = async () => {
    if (!item) return;
    setGoBusy(true);
    setFeedback(null);
    await onGo(item);
    setGoBusy(false);
  };

  const handleSpotReport = async (kind: Extract<ObsKind, 'SEEN_PLENTY' | 'SEEN_FEW' | 'SEEN_FULL'>) => {
    if (!item || !liveFix) return;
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
      className="fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl"
    >
      {item && (
        <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              {item.zone.isDemo && (
                <span className="mb-1 inline-block rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-900">
                  Demo data
                </span>
              )}
              <h1 id="zone-sheet-title" className="text-xl font-bold text-slate-950">
                {item.zone.name}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                onClose();
              }}
              autoFocus
              className="min-h-12 min-w-12 rounded-xl border border-slate-300 px-3 text-base font-medium text-slate-800 hover:bg-slate-100"
            >
              Close
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center rounded-lg border-2 px-3 py-1 text-base font-bold ${STATE_BADGE_CLASS[visualKey]}`}
            >
              {labelInfo.title}
            </span>
            <span className="text-base text-slate-700">
              {formatReportAge(item.availability?.latestReportAgeSeconds ?? null)}
            </span>
          </div>
          <p className="mt-1 text-base text-slate-700">{labelInfo.subtitle}</p>

          <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-base">
            <div>
              <dt className="text-sm text-slate-600">Drive distance</dt>
              <dd className="font-semibold text-slate-950">{formatDistance(item.driveMetres)}</dd>
            </div>
            {hasDestination && (
              <div>
                <dt className="text-sm text-slate-600">Walk to pin</dt>
                <dd className="font-semibold text-slate-950">{formatDistance(item.walkMetres)}</dd>
              </div>
            )}
            <div>
              <dt className="text-sm text-slate-600">Zone size</dt>
              <dd className="font-semibold text-slate-950">
                {item.spaces} total {item.group === 'TWO_WHEELER' ? '2-wheeler' : '4-wheeler'} bays
              </dd>
            </div>
            <div>
              <dt className="text-sm text-slate-600">Hours</dt>
              <dd className="font-semibold text-slate-950">
                {formatOpeningHours(item.zone.openFrom, item.zone.openTo)}
              </dd>
            </div>
            {item.zone.feeNote && (
              <div className="col-span-2">
                <dt className="text-sm text-slate-600">Fee note</dt>
                <dd className="font-semibold text-slate-950">{item.zone.feeNote}</dd>
              </div>
            )}
            {item.zone.verifiedAt && (
              <div className="col-span-2">
                <dt className="text-sm text-slate-600">Verification</dt>
                <dd className="font-semibold text-slate-950">
                  Verified on {item.zone.verifiedAt}
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-4">
            <button
              type="button"
              disabled={!item.isOpen || goBusy}
              onClick={handleGoClick}
              className="min-h-12 w-full rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-600"
            >
              {!item.isOpen ? 'Closed now' : goBusy ? 'Starting navigation…' : 'Go'}
            </button>
          </div>

          {item.isOpen && (
            <section aria-label="On-site reporting" className="mt-4 border-t border-slate-200 pt-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
                At this zone right now?
              </h2>
              {tooFast ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3">
                  <p className="text-base font-semibold text-amber-950">Report when stopped</p>
                  <button
                    type="button"
                    onClick={onTogglePassenger}
                    className="min-h-12 rounded-xl border border-amber-700 bg-white px-3 text-sm font-semibold text-amber-950"
                  >
                    I am a passenger
                  </button>
                </div>
              ) : isAtZone ? (
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={reportBusy}
                    onClick={() => handleSpotReport('SEEN_PLENTY')}
                    className="min-h-12 rounded-xl border-2 border-emerald-700 bg-emerald-50 px-2 py-2 text-sm font-bold text-emerald-950 disabled:opacity-60"
                  >
                    Plenty
                  </button>
                  <button
                    type="button"
                    disabled={reportBusy}
                    onClick={() => handleSpotReport('SEEN_FEW')}
                    className="min-h-12 rounded-xl border-2 border-amber-700 bg-amber-50 px-2 py-2 text-sm font-bold text-amber-950 disabled:opacity-60"
                  >
                    A few
                  </button>
                  <button
                    type="button"
                    disabled={reportBusy}
                    onClick={() => handleSpotReport('SEEN_FULL')}
                    className="min-h-12 rounded-xl border-2 border-rose-700 bg-rose-50 px-2 py-2 text-sm font-bold text-rose-950 disabled:opacity-60"
                  >
                    Full
                  </button>
                </div>
              ) : (
                <p className="mt-1.5 text-sm text-slate-600">
                  {hasGoodGps
                    ? 'Move within 50 m of this zone to share a live report.'
                    : 'Allow GPS with 50 m or better accuracy to report here.'}
                </p>
              )}
            </section>
          )}

          {feedback && (
            <p role="status" className="mt-3 rounded-xl bg-slate-100 px-3 py-2 text-sm font-medium text-slate-900">
              {feedback}
            </p>
          )}

          <p className="mt-3 text-sm text-slate-600">
            Follow signs on the road. ParkPulse cannot guarantee a space.
          </p>
        </div>
      )}
    </dialog>
  );
}
