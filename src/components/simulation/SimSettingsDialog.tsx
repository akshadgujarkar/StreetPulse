'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useSheetSwipeDown } from '@/hooks/useSheetSwipeDown';
import type { SimDataSource, SimFeedEvent, SimRole } from '@/lib/simulation/simClientStore';

interface SimSettingsDialogProps {
  open: boolean;
  simulationMode: boolean;
  dataSource: SimDataSource;
  role: SimRole;
  view3D: boolean;
  liveFeedRunning: boolean;
  feedEvents: SimFeedEvent[];
  onClose: () => void;
  onChangeDataSource: (source: SimDataSource) => void;
  onChangeRole: (role: SimRole) => void;
  onToggle3D: () => void;
  onToggleLiveFeed: () => void;
  onResetDemo: () => void;
  onToggleSimulationMode: (enabled: boolean) => void;
}

export function SimSettingsDialog({
  open,
  simulationMode,
  dataSource,
  role,
  view3D,
  liveFeedRunning,
  feedEvents,
  onClose,
  onChangeDataSource,
  onChangeRole,
  onToggle3D,
  onToggleLiveFeed,
  onResetDemo,
  onToggleSimulationMode,
}: SimSettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const closeRef = useRef(onClose);
  const swipeDown = useSheetSwipeDown(onClose);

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
      aria-labelledby="sim-settings-title"
      className="sheet-shell fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-slate-200 bg-white px-5 pt-2 text-slate-900 shadow-2xl sm:inset-0 sm:m-auto sm:rounded-2xl"
      onPointerDown={swipeDown.onPointerDown}
      onPointerUp={swipeDown.onPointerUp}
    >
      <div aria-hidden="true" className="sheet-grabber" />
      <div className="flex items-center justify-between gap-3">
        <h1 id="sim-settings-title" className="text-xl font-bold text-slate-950">
          Simulation &amp; tools
        </h1>
        <button
          type="button"
          autoFocus
          onClick={onClose}
          className="min-h-12 min-w-12 rounded-xl border border-slate-300 px-3 text-base font-medium text-slate-800 hover:bg-slate-100"
        >
          Close
        </button>
      </div>

      <div className="mt-4 space-y-4 text-base">
        <div className="rounded-xl bg-slate-50 p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-900">Mode</span>
            <button
              type="button"
              onClick={() => onToggleSimulationMode(!simulationMode)}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
            >
              {simulationMode ? 'Nagpur Demo (Active)' : 'Live GPS / DB (Active)'}
            </button>
          </div>

          {simulationMode && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">Map perspective</span>
                <button
                  type="button"
                  onClick={onToggle3D}
                  aria-pressed={view3D}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
                >
                  {view3D ? '3D Extruded' : '2D Flat'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">Dataset source</span>
                <button
                  type="button"
                  onClick={() => onChangeDataSource(dataSource === 'excel' ? 'proxy' : 'excel')}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
                >
                  {dataSource === 'excel' ? 'Excel (25 Nagpur zones)' : 'Static Proxy Areas'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">Live crowd feed</span>
                <button
                  type="button"
                  onClick={onToggleLiveFeed}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
                >
                  {liveFeedRunning ? 'Pause feed' : 'Resume feed'}
                </button>
              </div>

              <div>
                <label htmlFor="settings-role" className="block text-sm font-semibold text-slate-700">
                  Simulate user role
                </label>
                <select
                  id="settings-role"
                  value={role}
                  onChange={(e) => onChangeRole(e.target.value as SimRole)}
                  className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base font-medium text-slate-900"
                >
                  <option value="GUEST">Guest (browse only)</option>
                  <option value="DRIVER">Driver (navigate &amp; report)</option>
                  <option value="ATTENDANT">Attendant (6x report weight)</option>
                  <option value="ADMIN">Admin (zone editor)</option>
                </select>
              </div>
            </>
          )}
        </div>

        {simulationMode && feedEvents.length > 0 && (
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wide text-slate-600">
              Recent live feed activity
            </h2>
            <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto text-sm text-slate-700">
              {feedEvents.slice(0, 5).map((ev) => (
                <li key={ev.id} className="rounded-lg bg-slate-50 px-2.5 py-1.5">
                  {ev.summary}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          {simulationMode && (
            <button
              type="button"
              onClick={onResetDemo}
              className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
            >
              Reset demo data
            </button>
          )}
          {(role === 'ATTENDANT' || role === 'ADMIN') && (
            <Link
              href="/attendant"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white"
            >
              Attendant view
            </Link>
          )}
          {role === 'ADMIN' && (
            <Link
              href="/admin"
              className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white"
            >
              Admin editor
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-sm text-slate-600">
          <div className="flex gap-3">
            <Link href="/privacy" className="underline">
              Privacy
            </Link>
            <Link href="/terms" className="underline">
              Terms
            </Link>
          </div>
          <a
            href="mailto:parkpulse-admin@example.com?subject=Wrong%20parking%20zone%20report"
            className="underline"
          >
            Report wrong zone
          </a>
        </div>
      </div>
    </dialog>
  );
}
