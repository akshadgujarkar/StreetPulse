import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cellWithNeighbours, encodeGeohash6 } from '@/lib/geo/geohash';
import {
  createAnonClient,
  createAuthenticatedClient,
  createServiceClient,
} from '@/lib/supabase/clients';
import { hasSupabaseEnv } from '@/lib/supabase/env';

const DEMO_ZONE_1 = '11111111-1111-4111-8111-000000000001';
const DEMO_ZONE_5 = '11111111-1111-4111-8111-000000000005';
const NAGPUR_CENTER = { lat: 21.1458, lng: 79.0882 };

describe.skipIf(!hasSupabaseEnv())('Supabase database rules and RPCs', () => {
  const createdUserIds: string[] = [];
  const createdZoneIds: string[] = [];

  async function createTestDriver(tag: string) {
    const service = createServiceClient();
    const anon = createAnonClient();
    const email = `parkpulse-test-${tag}-${crypto.randomUUID()}@example.com`;
    const password = `TestPass!${crypto.randomUUID()}`;

    const { data: created, error: createErr } = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (createErr || !created.user) {
      throw new Error(`Failed to create test user: ${createErr?.message}`);
    }
    createdUserIds.push(created.user.id);

    const { data: signedIn, error: signInErr } = await anon.auth.signInWithPassword({
      email,
      password,
    });
    if (signInErr || !signedIn.session) {
      throw new Error(`Failed to sign in test user: ${signInErr?.message}`);
    }

    return {
      userId: created.user.id,
      client: createAuthenticatedClient(signedIn.session.access_token),
    };
  }

  let driver1: Awaited<ReturnType<typeof createTestDriver>>;
  let driver2: Awaited<ReturnType<typeof createTestDriver>>;
  let driver3: Awaited<ReturnType<typeof createTestDriver>>;
  let draftZoneId: string;

  beforeAll(async () => {
    driver1 = await createTestDriver('d1');
    driver2 = await createTestDriver('d2');
    driver3 = await createTestDriver('d3');

    const service = createServiceClient();
    const { data: draftZone, error: draftErr } = await service
      .from('parking_zones')
      .insert({
        name: 'Test Draft Zone',
        geom: {
          type: 'Polygon',
          coordinates: [
            [
              [79.092, 21.145],
              [79.0925, 21.145],
              [79.0925, 21.1453],
              [79.092, 21.1453],
              [79.092, 21.145],
            ],
          ],
        },
        legal_status: 'DRAFT',
        is_demo: true,
      })
      .select('id')
      .single();
    if (draftErr || !draftZone) {
      throw new Error(`Failed to create draft test zone: ${draftErr?.message}`);
    }
    draftZoneId = draftZone.id;
    createdZoneIds.push(draftZoneId);

    const { error: capErr } = await service.from('zone_capacity').insert({
      zone_id: draftZoneId,
      vehicle_group: 'TWO_WHEELER',
      capacity: 5,
      allowed_classes: ['TWO_WHEELER'],
      survey_p: 0.5,
    });
    if (capErr) {
      throw new Error(`Failed to create draft zone capacity: ${capErr.message}`);
    }
  });

  afterAll(async () => {
    const service = createServiceClient();
    if (createdUserIds.length > 0) {
      await service.from('observations').delete().in('user_id', createdUserIds);
      for (const id of createdUserIds) {
        await service.auth.admin.deleteUser(id);
      }
    }
    if (createdZoneIds.length > 0) {
      await service.from('parking_zones').delete().in('id', createdZoneIds);
    }
  });

  it('returns all 12 demo zones from zones_in_cells near Nagpur center', async () => {
    const anon = createAnonClient();
    const cells = cellWithNeighbours(encodeGeohash6(NAGPUR_CENTER.lat, NAGPUR_CENTER.lng));
    const { data, error } = await anon.rpc('zones_in_cells', { p_cells: cells });
    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);

    const zones = data as Array<{ id: string; isDemo: boolean; capacity: unknown[] }>;
    const demoZones = zones.filter((z) => z.isDemo && z.id.startsWith('11111111-1111-4111-8111-'));
    expect(demoZones).toHaveLength(12);
    for (const z of demoZones) {
      expect(Array.isArray(z.capacity)).toBe(true);
      expect(z.capacity.length).toBeGreaterThan(0);
    }
  });

  it('rejects anonymous calls to submit_observation and set_intent', async () => {
    const anon = createAnonClient();
    const obsRes = await anon.rpc('submit_observation', {
      p_client_id: crypto.randomUUID(),
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
      p_kind: 'SEEN_PLENTY',
      p_lat: 21.1457,
      p_lng: 79.0882,
      p_accuracy_m: 10,
    });
    expect(obsRes.error).not.toBeNull();

    const intentRes = await anon.rpc('set_intent', {
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
    });
    expect(intentRes.error).not.toBeNull();
  });

  it('rejects weak or negative GPS accuracy with GPS_TOO_WEAK', async () => {
    const weak = await driver1.client.rpc('submit_observation', {
      p_client_id: crypto.randomUUID(),
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
      p_kind: 'SEEN_PLENTY',
      p_lat: 21.1457,
      p_lng: 79.0882,
      p_accuracy_m: 60,
    });
    expect(weak.error?.message).toContain('GPS_TOO_WEAK');

    const negative = await driver1.client.rpc('submit_observation', {
      p_client_id: crypto.randomUUID(),
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
      p_kind: 'SEEN_PLENTY',
      p_lat: 21.1457,
      p_lng: 79.0882,
      p_accuracy_m: -5,
    });
    expect(negative.error?.message).toContain('GPS_TOO_WEAK');
  });

  it('enforces NOT_AT_ZONE (50 m normal, 300 m for PARKED/COULD_NOT_PARK after set_intent)', async () => {
    const far = await driver1.client.rpc('submit_observation', {
      p_client_id: crypto.randomUUID(),
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
      p_kind: 'SEEN_PLENTY',
      p_lat: 21.155,
      p_lng: 79.095,
      p_accuracy_m: 10,
    });
    expect(far.error?.message).toContain('NOT_AT_ZONE');

    const intentRes = await driver1.client.rpc('set_intent', {
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
    });
    expect(intentRes.error).toBeNull();

    // ~190 m north of DEMO_ZONE_1: outside 50 m, inside 300 m post-Go window
    const arrivalRes = await driver1.client.rpc('submit_observation', {
      p_client_id: crypto.randomUUID(),
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
      p_kind: 'PARKED',
      p_lat: 21.1475,
      p_lng: 79.0882,
      p_accuracy_m: 10,
    });
    expect(arrivalRes.error).toBeNull();
    expect(arrivalRes.data).toBe('OK');
  });

  it('returns DUPLICATE for repeated client_id and TOO_SOON for a second report within 2 minutes', async () => {
    const clientId = crypto.randomUUID();
    const first = await driver2.client.rpc('submit_observation', {
      p_client_id: clientId,
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
      p_kind: 'SEEN_PLENTY',
      p_lat: 21.1457,
      p_lng: 79.0882,
      p_accuracy_m: 10,
    });
    expect(first.error).toBeNull();
    expect(first.data).toBe('OK');

    const dup = await driver2.client.rpc('submit_observation', {
      p_client_id: clientId,
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
      p_kind: 'SEEN_PLENTY',
      p_lat: 21.1457,
      p_lng: 79.0882,
      p_accuracy_m: 10,
    });
    expect(dup.error).toBeNull();
    expect(dup.data).toBe('DUPLICATE');

    const tooSoon = await driver2.client.rpc('submit_observation', {
      p_client_id: crypto.randomUUID(),
      p_zone: DEMO_ZONE_1,
      p_group: 'TWO_WHEELER',
      p_kind: 'SEEN_FEW',
      p_lat: 21.1457,
      p_lng: 79.0882,
      p_accuracy_m: 10,
    });
    expect(tooSoon.error?.message).toContain('TOO_SOON');
  });

  it('enforces DAILY_LIMIT after 30 observations in 24 hours', async () => {
    const service = createServiceClient();
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const rows = Array.from({ length: 30 }, () => ({
      client_id: crypto.randomUUID(),
      zone_id: DEMO_ZONE_5,
      vehicle_group: 'TWO_WHEELER',
      user_id: driver3.userId,
      source: 'DRIVER',
      kind: 'SEEN_PLENTY',
      created_at: tenMinutesAgo,
    }));
    const { error: seedErr } = await service.from('observations').insert(rows);
    expect(seedErr).toBeNull();

    const overLimit = await driver3.client.rpc('submit_observation', {
      p_client_id: crypto.randomUUID(),
      p_zone: DEMO_ZONE_5,
      p_group: 'TWO_WHEELER',
      p_kind: 'SEEN_FEW',
      p_lat: 21.1461,
      p_lng: 79.0901,
      p_accuracy_m: 10,
    });
    expect(overLimit.error?.message).toContain('DAILY_LIMIT');
  });

  it('rejects set_intent on non-VERIFIED zones with ZONE_UNAVAILABLE', async () => {
    const res = await driver1.client.rpc('set_intent', {
      p_zone: draftZoneId,
      p_group: 'TWO_WHEELER',
    });
    expect(res.error?.message).toContain('ZONE_UNAVAILABLE');
  });

  it('denies admin actions and role self-promotion to anon and DRIVER', async () => {
    const anon = createAnonClient();
    const geojson = {
      type: 'Polygon',
      coordinates: [
        [
          [79.088, 21.145],
          [79.0885, 21.145],
          [79.0885, 21.1453],
          [79.088, 21.1453],
          [79.088, 21.145],
        ],
      ],
    };

    const anonAdmin = await anon.rpc('admin_create_zone', {
      p_name: 'Illegal Anon Zone',
      p_geojson: geojson,
      p_source_ref: 'NONE',
    });
    expect(anonAdmin.error).not.toBeNull();

    const driverAdmin = await driver1.client.rpc('admin_create_zone', {
      p_name: 'Illegal Driver Zone',
      p_geojson: geojson,
      p_source_ref: 'NONE',
    });
    expect(driverAdmin.error?.message).toContain('FORBIDDEN');

    const directZoneInsert = await driver1.client.from('parking_zones').insert({
      name: 'Direct Insert Attempt',
      geom: geojson,
      legal_status: 'VERIFIED',
      is_demo: true,
    });
    expect(directZoneInsert.error).not.toBeNull();

    const roleUpdate = await driver1.client
      .from('profiles')
      .update({ role: 'ADMIN' })
      .eq('id', driver1.userId);
    expect(roleUpdate.error).not.toBeNull();

    const vehicleUpdate = await driver1.client
      .from('profiles')
      .update({ vehicle_class: 'HATCHBACK' })
      .eq('id', driver1.userId);
    expect(vehicleUpdate.error).toBeNull();
  });

  it('denies availability_inputs to anon and DRIVER while allowing service_role', async () => {
    const anon = createAnonClient();
    const service = createServiceClient();
    const cells = cellWithNeighbours(encodeGeohash6(NAGPUR_CENTER.lat, NAGPUR_CENTER.lng));

    const anonRes = await anon.rpc('availability_inputs', { p_cells: cells });
    expect(anonRes.error).not.toBeNull();

    const driverRes = await driver1.client.rpc('availability_inputs', { p_cells: cells });
    expect(driverRes.error).not.toBeNull();

    const serviceRes = await service.rpc('availability_inputs', { p_cells: cells });
    expect(serviceRes.error).toBeNull();
    expect(Array.isArray(serviceRes.data)).toBe(true);
    expect((serviceRes.data as unknown[]).length).toBeGreaterThanOrEqual(12);
  });
});
