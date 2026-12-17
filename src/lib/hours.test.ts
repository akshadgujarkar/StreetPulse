import { describe, expect, it } from 'vitest';
import { formatOpeningHours, isZoneOpenAt } from './hours';

// Helper: build a Date corresponding to a given IST (UTC+05:30) HH:MM
function istDate(hh: number, mm: number): Date {
  const utcMinutes = hh * 60 + mm - 330;
  const base = Date.UTC(2026, 11, 17, 0, 0, 0);
  return new Date(base + utcMinutes * 60_000);
}

describe('opening hours (Asia/Kolkata)', () => {
  it('treats null hours as open 24 hours', () => {
    expect(isZoneOpenAt(null, null, istDate(3, 0))).toBe(true);
    expect(formatOpeningHours(null, null)).toBe('Open 24 hours');
  });

  it('checks normal daytime opening windows', () => {
    expect(isZoneOpenAt('08:00', '22:00', istDate(8, 0))).toBe(true);
    expect(isZoneOpenAt('08:00', '22:00', istDate(14, 30))).toBe(true);
    expect(isZoneOpenAt('08:00', '22:00', istDate(22, 0))).toBe(false);
    expect(isZoneOpenAt('08:00', '22:00', istDate(7, 59))).toBe(false);
  });

  it('checks overnight windows crossing midnight', () => {
    expect(isZoneOpenAt('20:00', '06:00', istDate(21, 0))).toBe(true);
    expect(isZoneOpenAt('20:00', '06:00', istDate(0, 30))).toBe(true);
    expect(isZoneOpenAt('20:00', '06:00', istDate(5, 59))).toBe(true);
    expect(isZoneOpenAt('20:00', '06:00', istDate(6, 0))).toBe(false);
    expect(isZoneOpenAt('20:00', '06:00', istDate(15, 0))).toBe(false);
  });
});
