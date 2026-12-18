'use client';

import Image from 'next/image';
import Link from 'next/link';
import { VEHICLE_OPTIONS, type VehicleClass } from '@/lib/zones/types';

interface VehiclePickerProps {
  selected: VehicleClass | null;
  onSelect: (vehicle: VehicleClass) => void;
  onClose?: () => void;
  isModal?: boolean;
}

const VEHICLE_DETAILS: Record<
  VehicleClass,
  { subtitle: string; icon: React.ReactNode }
> = {
  TWO_WHEELER: {
    subtitle: 'Bikes & scooters',
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="5.5" cy="17.5" r="3" />
        <circle cx="18.5" cy="17.5" r="3" />
        <path d="M8.5 17.5h4l3-7h-4l-2.5 3.5" />
        <path d="M14.5 7.5h3l1 3" />
      </svg>
    ),
  },
  HATCHBACK: {
    subtitle: 'Compact 4-wheeler',
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 14.5V11l3-4.5h8.5L18 11l3 1v2.5h-1.5" />
        <path d="M8.5 14.5h7" />
        <circle cx="6.5" cy="15.5" r="2" />
        <circle cx="17.5" cy="15.5" r="2" />
      </svg>
    ),
  },
  SEDAN: {
    subtitle: 'Standard 4-door car',
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 14.5V12l2.5-1.5 2.5-4h8l3 4 3 1v3h-1.5" />
        <path d="M8.5 14.5h7" />
        <circle cx="6.5" cy="15.5" r="2" />
        <circle cx="17.5" cy="15.5" r="2" />
      </svg>
    ),
  },
  SUV: {
    subtitle: 'Large & tall vehicle',
    icon: (
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2.5 14.5V9.5L4.5 6h10l3.5 3.5 3.5 1v4H20" />
        <path d="M8.5 14.5h7" />
        <circle cx="6.5" cy="15.5" r="2" />
        <circle cx="17.5" cy="15.5" r="2" />
      </svg>
    ),
  },
};

export function VehiclePicker({ selected, onSelect, onClose, isModal = false }: VehiclePickerProps) {
  return (
    <section
      aria-labelledby="vehicle-picker-title"
      className="w-full max-w-md rounded-3xl border border-slate-200/90 bg-white p-6 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {!isModal && (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600 shadow-sm">
              <Image src="/header-pin.svg" alt="" width={24} height={28} className="h-7 w-6 object-contain" />
            </div>
          )}
          <div>
            {!isModal && (
              <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700">
                ParkPulse · Nagpur
              </p>
            )}
            <h1 id="vehicle-picker-title" className="text-xl font-extrabold tracking-tight text-slate-950">
              Choose your vehicle
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-600">
              We&apos;ll only show legal zones sized and permitted for your ride.
            </p>
          </div>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-100"
          >
            Close
          </button>
        )}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3" role="group" aria-label="Vehicle types">
        {VEHICLE_OPTIONS.map((option) => {
          const active = selected === option.value;
          const details = VEHICLE_DETAILS[option.value];
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onSelect(option.value)}
              aria-pressed={active}
              className={`group flex min-h-24 flex-col justify-between rounded-2xl border-2 p-3.5 text-left transition ${
                active
                  ? 'border-blue-600 bg-blue-50/75 text-blue-950 shadow-xs'
                  : 'border-slate-200 bg-slate-50/70 text-slate-900 hover:border-blue-300 hover:bg-white'
              }`}
            >
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-slate-700 shadow-2xs group-hover:text-blue-700'
                }`}
              >
                {details.icon}
              </div>
              <div className="mt-2.5">
                <span className="block text-base font-bold leading-tight">{option.label}</span>
                <span className="mt-0.5 block text-xs font-medium text-slate-500">
                  {details.subtitle}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600">
        <svg viewBox="0 0 20 20" fill="currentColor" className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true">
          <path fillRule="evenodd" d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z" clipRule="evenodd" />
        </svg>
        <p>
          Location stays on your phone to rank nearby zones and is never stored for discovery.{' '}
          <Link href="/privacy" className="font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-900">
            Privacy notice
          </Link>
          .
        </p>
      </div>
    </section>
  );
}
