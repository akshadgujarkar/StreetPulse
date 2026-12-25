import { describe, expect, it } from 'vitest';
import {
  checkDestinationParkingAvailability,
  searchLowWalkDestinations,
} from './lowWalkPlaces';

const CENTRAL_SITABULDI = { lat: 21.1462, lng: 79.0846 };

describe('lowWalkPlaces simulated destination lookup', () => {
  it('lists nearest destinations sorted by distance when query is empty', () => {
    const results = searchLowWalkDestinations('', CENTRAL_SITABULDI);
    expect(results.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < results.length; i++) {
      expect(results[i].distanceMeters).toBeGreaterThanOrEqual(results[i - 1].distanceMeters);
    }
  });

  it('filters destinations by search query and supports custom simulated fallback', () => {
    const mallResults = searchLowWalkDestinations('Fortune', CENTRAL_SITABULDI);
    expect(mallResults[0].id).toBe('place-fortune-mall');
    expect(mallResults[0].hasExistingParking).toBe(true);

    const customResults = searchLowWalkDestinations('City Care Hospital', CENTRAL_SITABULDI);
    expect(customResults).toHaveLength(1);
    expect(customResults[0].name).toBe('City Care Hospital');
    expect(customResults[0].hasExistingParking).toBe(false);
  });

  it('returns reassuring message when parking already exists and fallback guidance when not', () => {
    const all = searchLowWalkDestinations('', CENTRAL_SITABULDI);
    const withParking = all.find((p) => p.hasExistingParking)!;
    const withoutParking = all.find((p) => !p.hasExistingParking)!;

    const okCheck = checkDestinationParkingAvailability(withParking);
    expect(okCheck.hasExistingParking).toBe(true);
    expect(okCheck.message).toContain('No need to worry');

    const fallbackCheck = checkDestinationParkingAvailability(withoutParking);
    expect(fallbackCheck.hasExistingParking).toBe(false);
    expect(fallbackCheck.message).toContain('Pay & Park');
  });
});
