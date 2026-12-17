const KOLKATA_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function parseTimeToMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) {
    throw new Error(`Invalid time string: ${value}`);
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new Error(`Out-of-range time string: ${value}`);
  }
  return hours * 60 + minutes;
}

export function kolkataMinutesOfDay(date: Date = new Date()): number {
  const parts = KOLKATA_TIME_FORMATTER.formatToParts(date);
  const hourPart = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const minutePart = parts.find((p) => p.type === 'minute')?.value ?? '0';
  // Intl may format midnight as "24" in some engines
  const hour = Number(hourPart) % 24;
  const minute = Number(minutePart);
  return hour * 60 + minute;
}

/**
 * Checks if a zone is open at `now` in Asia/Kolkata.
 * Handles 24h (null/null), normal daytime (e.g. 08:00-22:00), and overnight (e.g. 20:00-06:00).
 */
export function isZoneOpenAt(
  openFrom: string | null | undefined,
  openTo: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!openFrom || !openTo) {
    return true;
  }
  const fromMin = parseTimeToMinutes(openFrom);
  const toMin = parseTimeToMinutes(openTo);
  if (fromMin === toMin) {
    return true;
  }
  const current = kolkataMinutesOfDay(now);
  if (fromMin < toMin) {
    return current >= fromMin && current < toMin;
  }
  // Overnight window (e.g. 20:00 -> 06:00)
  return current >= fromMin || current < toMin;
}

export function formatOpeningHours(
  openFrom: string | null | undefined,
  openTo: string | null | undefined,
): string {
  if (!openFrom || !openTo) {
    return 'Open 24 hours';
  }
  const short = (t: string) => t.slice(0, 5);
  return `${short(openFrom)} – ${short(openTo)}`;
}
