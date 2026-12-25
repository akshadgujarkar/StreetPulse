import type { RankedZone } from './types';

/**
 * Shared green / amber / red visual vocabulary for map chips, lane list cards, and detail sheets.
 */
export type ZoneStatusKey = 'LIKELY' | 'UNCERTAIN' | 'UNLIKELY' | 'CLOSED';

export interface ZoneStatus {
  key: ZoneStatusKey;
  label: string;
  /** Short glyph so colour is never the only signal. */
  glyph: string;
}

export function zoneStatus(item: RankedZone): ZoneStatus {
  if (!item.isOpen) return { key: 'CLOSED', label: 'Closed now', glyph: '–' };
  const a = item.availability;
  if (!a) {
    return { key: 'UNCERTAIN', label: 'Uncertain', glyph: '?' };
  }
  if (a.state === 'LIKELY') {
    return { key: 'LIKELY', label: `Likely · ${a.chanceOfParking}%`, glyph: '✓' };
  }
  if (a.state === 'UNCERTAIN') {
    return { key: 'UNCERTAIN', label: `Uncertain · ${a.chanceOfParking}%`, glyph: '!' };
  }
  return { key: 'UNLIKELY', label: `Unlikely · ${a.chanceOfParking}%`, glyph: '✕' };
}

const ROAD_FACTOR = 1.3;
const WALK_MPS = 1.2;
const DRIVE_MPS = 4.2;

export interface ZoneMetric {
  minutes: number;
  kind: 'walk' | 'drive';
  short: string;
  long: string;
}

/** Walk minutes to the destination when one is set, otherwise drive minutes from you. */
export function zoneMetric(item: RankedZone, hasDestination: boolean): ZoneMetric {
  const kind = hasDestination ? 'walk' : 'drive';
  const metres = hasDestination ? item.walkMetres : item.driveMetres;
  const speed = hasDestination ? WALK_MPS : DRIVE_MPS;
  const minutes = Math.max(1, Math.ceil((metres * ROAD_FACTOR) / speed / 60));
  return {
    minutes,
    kind,
    short: `${minutes} min`,
    long: hasDestination ? `${minutes} min walk to destination` : `${minutes} min drive from you`,
  };
}
