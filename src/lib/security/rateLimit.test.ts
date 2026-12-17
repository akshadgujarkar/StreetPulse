import { beforeEach, describe, expect, it } from 'vitest';
import { checkRateLimit, resetRateLimitsForTests } from './rateLimit';

describe('checkRateLimit', () => {
  beforeEach(() => {
    resetRateLimitsForTests();
  });

  it('allows requests up to the limit and blocks excess until window resets', () => {
    const t0 = 1_000_000;
    expect(checkRateLimit('zones:1.2.3.4', 2, 60_000, t0).allowed).toBe(true);
    expect(checkRateLimit('zones:1.2.3.4', 2, 60_000, t0 + 1000).allowed).toBe(true);

    const blocked = checkRateLimit('zones:1.2.3.4', 2, 60_000, t0 + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(58);

    // After window expires, requests are allowed again
    expect(checkRateLimit('zones:1.2.3.4', 2, 60_000, t0 + 61_000).allowed).toBe(true);
  });
});
