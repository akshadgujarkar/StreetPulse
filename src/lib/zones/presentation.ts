import { CONFIG } from '@/lib/availability/estimator';
import type { RankedZone } from './types';

/**
 * One visual vocabulary for a zone, shared by map chips, list cards and the zone sheet,
 * so the map and the list always say the same thing.
 */
export type ZoneStatusKey = 'FREE' | 'LIKELY_FREE' | 'USUALLY' | 'TIGHT' | 'FULL' | 'CLOSED';

export interface ZoneStatus {
  key: ZoneStatusKey;
  label: string;
  /** Short glyph so colour is never the only signal. */
  glyph: string;
}

export function zoneStatus(item: RankedZone): ZoneStatus {
  if (!item.isOpen) return { key: 'CLOSED', label: 'Closed now', glyph: '–' };
  const a = item.availability;
  if (!a || a.state === 'NO_RECENT_DATA') {
    const p = a?.p ?? 0.5;
    const label =
      p >= CONFIG.freeAt ? 'Usually free' : p >= CONFIG.fullBelow ? 'Usually busy' : 'Usually full';
    return { key: 'USUALLY', label, glyph: '◷' };
  }
  if (a.state === 'LIKELY_FREE') {
    return a.confidence === 'LOW'
      ? { key: 'LIKELY_FREE', label: 'Likely free', glyph: '?' }
      : { key: 'FREE', label: 'Free', glyph: '✓' };
  }
  if (a.state === 'MAY_BE_TIGHT') return { key: 'TIGHT', label: 'Tight', glyph: '!' };
  return { key: 'FULL', label: 'Full', glyph: '✕' };
}

const ROAD_FACTOR = 1.3;
const WALK_MPS = 1.2;
const DRIVE_MPS = 4.2;

export interface ZoneMetric {
  minutes: number;
  kind: 'walk' | 'drive';
  /** e.g. "2 min" */
  short: string;
  /** e.g. "2 min walk to destination" */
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
