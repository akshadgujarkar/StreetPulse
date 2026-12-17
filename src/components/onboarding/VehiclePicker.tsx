'use client';

import Link from 'next/link';
import { VEHICLE_OPTIONS, type VehicleClass } from '@/lib/zones/types';

interface VehiclePickerProps {
  selected: VehicleClass | null;
  onSelect: (vehicle: VehicleClass) => void;
  onClose?: () => void;
  isModal?: boolean;
}

export function VehiclePicker({ selected, onSelect, onClose, isModal = false }: VehiclePickerProps) {
  return (
    <section
      aria-labelledby="vehicle-picker-title"
      className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl border border-slate-200"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 id="vehicle-picker-title" className="text-xl font-bold text-slate-950">
            Choose your vehicle
          </h1>
          <p className="mt-1 text-base text-slate-700">
            Find legal parking near you or your destination in Nagpur.
          </p>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 min-w-12 rounded-xl border border-slate-300 px-3 text-base font-medium text-slate-800 hover:bg-slate-100"
          >
            Close
          </button>
        )}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3" role="group" aria-label="Vehicle types">
        {VEHICLE_OPTIONS.map((option) => {
          const active = selected === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onSelect(option.value)}
              aria-pressed={active}
              className={`min-h-14 rounded-xl border-2 px-4 py-3 text-left text-base font-semibold transition ${
                active
                  ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                  : 'border-slate-200 bg-slate-50 text-slate-900 hover:border-slate-400'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <p className="mt-4 text-sm leading-snug text-slate-600">
        Location is checked on your phone to rank nearby zones and is never stored or sent for
        discovery.{' '}
        <Link href="/privacy" className="underline font-medium text-slate-900">
          Privacy notice
        </Link>
        .
      </p>
    </section>
  );
}
