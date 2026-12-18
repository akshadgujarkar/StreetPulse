'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ZoneDrawMap } from '@/components/admin/ZoneDrawMap';
import { useAuth } from '@/hooks/useAuth';
import {
  canVerifyZone,
  validateCapacityInput,
  validateMappedSlotInput,
  validateZonePolygon,
} from '@/lib/admin/zones';
import {
  getServerSimSnapshot,
  readSimState,
  subscribeSimState,
  writeSimState,
  type SimZoneRecord,
} from '@/lib/simulation/simClientStore';
import { getBrowserSupabaseClient } from '@/lib/supabase/browser';
import { polygonCenter } from '@/lib/zones/filterAndRank';
import type {
  GeoJsonPolygon,
  MappedSlotRecord,
  VehicleClass,
  VehicleGroup,
} from '@/lib/zones/types';

interface CapacityRow {
  zone_id: string;
  vehicle_group: VehicleGroup;
  capacity: number;
  allowed_classes: VehicleClass[];
  survey_p: number;
}

interface AttendantRow {
  zone_id: string;
  user_id: string;
}

interface AdminZoneRow {
  id: string;
  name: string;
  geom: GeoJsonPolygon;
  legal_status: 'DRAFT' | 'VERIFIED' | 'SUSPENDED';
  source_ref: string | null;
  verified_at: string | null;
  open_from: string | null;
  open_to: string | null;
  fee_note: string | null;
  is_demo: boolean;
  zone_capacity: CapacityRow[];
  zone_attendants: AttendantRow[];
  mapped_slots: MappedSlotRecord[];
}

const noopSync = () => { };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LEGAL_STATUS_BADGE: Record<'DRAFT' | 'VERIFIED' | 'SUSPENDED', string> = {
  VERIFIED: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  DRAFT: 'border-blue-200 bg-blue-50 text-blue-900',
  SUSPENDED: 'border-rose-200 bg-rose-50 text-rose-900',
};

export default function AdminPage() {
  const auth = useAuth(null, noopSync);
  const simState = useSyncExternalStore(
    subscribeSimState,
    readSimState,
    getServerSimSnapshot,
  );
  const [zones, setZones] = useState<AdminZoneRow[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'VERIFIED' | 'SUSPENDED'>('ALL');
  const [zoneQuery, setZoneQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create draft zone form
  const [drawnPolygon, setDrawnPolygon] = useState<GeoJsonPolygon | null>(null);
  const [newName, setNewName] = useState('');
  const [newSourceRef, setNewSourceRef] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit selected zone form
  const [editName, setEditName] = useState('');
  const [editSourceRef, setEditSourceRef] = useState('');
  const [editVerifiedAt, setEditVerifiedAt] = useState('');
  const [editOpenFrom, setEditOpenFrom] = useState('');
  const [editOpenTo, setEditOpenTo] = useState('');
  const [editFeeNote, setEditFeeNote] = useState('');

  // Capacity editor
  const [capGroup, setCapGroup] = useState<VehicleGroup>('TWO_WHEELER');
  const [capSpaces, setCapSpaces] = useState('15');
  const [capSurveyP, setCapSurveyP] = useState('0.5');
  const [capClasses, setCapClasses] = useState<VehicleClass[]>(['TWO_WHEELER']);

  // Attendant editor
  const [attendantUid, setAttendantUid] = useState('');

  // Optional individually mapped slot editor
  const [slotLabel, setSlotLabel] = useState('');
  const [slotGroup, setSlotGroup] = useState<VehicleGroup>('FOUR_WHEELER');
  const [slotSourceRef, setSlotSourceRef] = useState('');
  const [slotMappedAt, setSlotMappedAt] = useState('');

  const loadZones = useCallback(async () => {
    if (simState.enabled) return;
    setLoadingZones(true);
    try {
      const supabase = getBrowserSupabaseClient();
      const { data, error } = await supabase
        .from('parking_zones')
        .select(
          'id, name, geom, legal_status, source_ref, verified_at, open_from, open_to, fee_note, is_demo, zone_capacity(zone_id, vehicle_group, capacity, allowed_classes, survey_p), zone_attendants(zone_id, user_id), parking_zone_slots(id, zone_id, slot_label, vehicle_group, geom, source_ref, mapped_at)',
        )
        .order('updated_at', { ascending: false });

      if (error) {
        setFeedback(error.message);
        return;
      }
      const rows = (data ?? []).map((row: Record<string, unknown>) => ({
        ...(row as unknown as Omit<AdminZoneRow, 'mapped_slots'>),
        mapped_slots: Array.isArray(row.parking_zone_slots)
          ? (
            row.parking_zone_slots as Array<{
              id: string;
              zone_id: string;
              slot_label: string;
              vehicle_group: VehicleGroup;
              geom: GeoJsonPolygon;
              source_ref: string;
              mapped_at: string;
            }>
          ).map((s) => ({
            id: s.id,
            zoneId: s.zone_id,
            label: s.slot_label,
            vehicleGroup: s.vehicle_group,
            geometry: s.geom,
            mappedSource: s.source_ref,
            mappedAt: s.mapped_at,
          }))
          : [],
      }));
      setZones(rows);
    } finally {
      setLoadingZones(false);
    }
  }, [simState.enabled]);

  useEffect(() => {
    if (simState.enabled || !auth.user || auth.role !== 'ADMIN') return;
    const timer = window.setTimeout(() => {
      void loadZones();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [simState.enabled, auth.user, auth.role, loadZones]);

  const simAdminRows: AdminZoneRow[] = useMemo(
    () =>
      simState.zones.map((z) => ({
        id: z.id,
        name: z.name,
        geom: z.geometry,
        legal_status: z.legalStatus,
        source_ref: z.sourceRef,
        verified_at: z.verifiedAt,
        open_from: z.openFrom,
        open_to: z.openTo,
        fee_note: z.feeNote,
        is_demo: z.isDemo,
        zone_capacity: z.capacity.map((c) => ({
          zone_id: z.id,
          vehicle_group: c.group,
          capacity: c.spaces,
          allowed_classes: c.classes,
          survey_p: 0.6,
        })),
        zone_attendants: simState.attendantZoneIds.includes(z.id)
          ? [{ zone_id: z.id, user_id: 'demo-attendant' }]
          : [],
        mapped_slots: z.mappedSlots ?? [],
      })),
    [simState.zones, simState.attendantZoneIds],
  );

  const displayedZones = simState.enabled ? simAdminRows : zones;

  const selectedZone = useMemo(
    () => displayedZones.find((z) => z.id === selectedId) ?? null,
    [displayedZones, selectedId],
  );

  const selectZoneForEdit = (zone: AdminZoneRow) => {
    setSelectedId(zone.id);
    setEditName(zone.name);
    setEditSourceRef(zone.source_ref ?? '');
    setEditVerifiedAt(zone.verified_at ?? new Date().toISOString().slice(0, 10));
    setEditOpenFrom(zone.open_from ? zone.open_from.slice(0, 5) : '');
    setEditOpenTo(zone.open_to ? zone.open_to.slice(0, 5) : '');
    setEditFeeNote(zone.fee_note ?? '');
    setFeedback(null);
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!drawnPolygon) {
      setFeedback('Draw a zone polygon on the map first.');
      return;
    }
    const polyCheck = validateZonePolygon(drawnPolygon);
    if (!polyCheck.valid) {
      setFeedback(polyCheck.reason ?? 'Invalid polygon.');
      return;
    }
    if (!newName.trim()) {
      setFeedback('Enter a zone name (include the side of the road).');
      return;
    }

    if (simState.enabled) {
      const id = crypto.randomUUID();
      const newRecord: SimZoneRecord = {
        id,
        name: newName.trim(),
        area: 'Nagpur (Simulated)',
        address: 'Drawn in Admin editor',
        facilityType: 'Admin drawn zone',
        geometry: drawnPolygon,
        center: polygonCenter(drawnPolygon),
        openFrom: null,
        openTo: null,
        feeNote: null,
        verifiedAt: null,
        isDemo: true,
        legalStatus: 'DRAFT',
        sourceRef: newSourceRef.trim() || null,
        verificationStatus: 'Draft (admin)',
        sourceNote: newSourceRef.trim(),
        capacityEstimated: 'YES',
        notes: 'Created in static simulation admin editor.',
        capacity: [],
      };
      writeSimState((prev) => ({ ...prev, zones: [newRecord, ...prev.zones] }));
      setNewName('');
      setNewSourceRef('');
      setDrawnPolygon(null);
      setSelectedId(id);
      setFeedback('Created simulated DRAFT zone. Add capacity, proof, and verify it below.');
      return;
    }

    setCreating(true);
    setFeedback(null);
    const supabase = getBrowserSupabaseClient();
    const { data, error } = await supabase.rpc('admin_create_zone', {
      p_name: newName.trim(),
      p_geojson: drawnPolygon,
      p_source_ref: newSourceRef.trim() || null,
    });
    setCreating(false);

    if (error) {
      setFeedback(error.message);
      return;
    }

    setNewName('');
    setNewSourceRef('');
    setDrawnPolygon(null);
    setFeedback('Created DRAFT zone. Add capacity, proof, and verify it below.');
    await loadZones();
    if (typeof data === 'string') {
      setSelectedId(data);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZone) return;

    if (simState.enabled) {
      writeSimState((prev) => ({
        ...prev,
        zones: prev.zones.map((z) =>
          z.id === selectedZone.id
            ? {
              ...z,
              name: editName.trim(),
              sourceRef: editSourceRef.trim() || null,
              verifiedAt: editVerifiedAt.trim() || null,
              openFrom: editOpenFrom.trim() || null,
              openTo: editOpenTo.trim() || null,
              feeNote: editFeeNote.trim() || null,
            }
            : z,
        ),
      }));
      setFeedback('Simulated zone details saved.');
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase
      .from('parking_zones')
      .update({
        name: editName.trim(),
        source_ref: editSourceRef.trim() || null,
        verified_at: editVerifiedAt.trim() || null,
        open_from: editOpenFrom.trim() || null,
        open_to: editOpenTo.trim() || null,
        fee_note: editFeeNote.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', selectedZone.id);

    if (error) {
      setFeedback(error.message);
      return;
    }
    setFeedback('Zone details saved.');
    await loadZones();
  };

  const handleVerify = async () => {
    if (!selectedZone) return;
    const check = canVerifyZone({
      sourceRef: editSourceRef,
      verifiedAt: editVerifiedAt,
      isDemo: selectedZone.is_demo,
      capacityCount: selectedZone.zone_capacity.length,
    });
    if (!check.ok) {
      setFeedback(check.reason ?? 'Cannot verify zone yet.');
      return;
    }

    if (simState.enabled) {
      writeSimState((prev) => ({
        ...prev,
        zones: prev.zones.map((z) =>
          z.id === selectedZone.id
            ? {
              ...z,
              legalStatus: 'VERIFIED',
              sourceRef: editSourceRef.trim() || null,
              verifiedAt: editVerifiedAt.trim() || null,
            }
            : z,
        ),
      }));
      setFeedback(`Verified "${selectedZone.name}" — now visible on the simulation map.`);
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase
      .from('parking_zones')
      .update({
        legal_status: 'VERIFIED',
        source_ref: editSourceRef.trim() || null,
        verified_at: editVerifiedAt.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', selectedZone.id);

    if (error) {
      setFeedback(error.message);
      return;
    }
    setFeedback(`Verified "${selectedZone.name}" — now visible to drivers.`);
    await loadZones();
  };

  const handleSuspend = async () => {
    if (!selectedZone) return;
    if (simState.enabled) {
      writeSimState((prev) => ({
        ...prev,
        zones: prev.zones.map((z) =>
          z.id === selectedZone.id ? { ...z, legalStatus: 'SUSPENDED' } : z,
        ),
      }));
      setFeedback(`Suspended "${selectedZone.name}" — hidden from driver map.`);
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase
      .from('parking_zones')
      .update({ legal_status: 'SUSPENDED', updated_at: new Date().toISOString() })
      .eq('id', selectedZone.id);

    if (error) {
      setFeedback(error.message);
      return;
    }
    setFeedback(`Suspended "${selectedZone.name}".`);
    await loadZones();
  };

  const handleSaveCapacity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZone) return;
    const parsedCap = Number(capSpaces);
    const parsedP = Number(capSurveyP);
    const check = validateCapacityInput({
      group: capGroup,
      capacity: parsedCap,
      surveyP: parsedP,
      allowedClasses: capClasses,
    });
    if (!check.ok) {
      setFeedback(check.reason ?? 'Invalid capacity input.');
      return;
    }

    if (simState.enabled) {
      writeSimState((prev) => ({
        ...prev,
        zones: prev.zones.map((z) => {
          if (z.id !== selectedZone.id) return z;
          const others = z.capacity.filter((c) => c.group !== capGroup);
          return {
            ...z,
            capacity: [...others, { group: capGroup, spaces: parsedCap, classes: capClasses }],
          };
        }),
      }));
      setFeedback(`Saved simulated ${capGroup} capacity.`);
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase.from('zone_capacity').upsert({
      zone_id: selectedZone.id,
      vehicle_group: capGroup,
      capacity: parsedCap,
      allowed_classes: capClasses,
      survey_p: parsedP,
    });
    if (error) {
      setFeedback(error.message);
      return;
    }
    setFeedback(`Saved ${capGroup} capacity.`);
    await loadZones();
  };

  const handleAddAttendant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZone) return;
    if (simState.enabled) {
      writeSimState((prev) => ({
        ...prev,
        attendantZoneIds: prev.attendantZoneIds.includes(selectedZone.id)
          ? prev.attendantZoneIds
          : [...prev.attendantZoneIds, selectedZone.id],
      }));
      setFeedback('Assigned demo attendant to this zone.');
      return;
    }

    const uid = attendantUid.trim();
    if (!UUID_RE.test(uid)) {
      setFeedback('Enter a valid user UUID from the /attendant page.');
      return;
    }
    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase.from('zone_attendants').insert({
      zone_id: selectedZone.id,
      user_id: uid,
    });
    if (error) {
      setFeedback(error.message);
      return;
    }
    setAttendantUid('');
    setFeedback('Attendant assigned.');
    await loadZones();
  };

  const handleRemoveAttendant = async (zoneId: string, userId: string) => {
    if (simState.enabled) {
      writeSimState((prev) => ({
        ...prev,
        attendantZoneIds: prev.attendantZoneIds.filter((id) => id !== zoneId),
      }));
      setFeedback('Removed demo attendant.');
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase
      .from('zone_attendants')
      .delete()
      .eq('zone_id', zoneId)
      .eq('user_id', userId);
    if (error) {
      setFeedback(error.message);
      return;
    }
    setFeedback('Attendant removed.');
    await loadZones();
  };

  const handleAddMappedSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedZone) return;
    if (!drawnPolygon) {
      setFeedback('Draw the individual parking slot polygon inside this zone on the map above first.');
      return;
    }
    const mappedDate = slotMappedAt.trim() || new Date().toISOString().slice(0, 10);
    const check = validateMappedSlotInput({
      label: slotLabel,
      geometry: drawnPolygon,
      parentZoneGeometry: selectedZone.geom,
      mappedSource: slotSourceRef,
      mappedAt: mappedDate,
    });
    if (!check.ok) {
      setFeedback(check.reason ?? 'Invalid individual slot mapping.');
      return;
    }

    if (simState.enabled) {
      const slotRecord: MappedSlotRecord = {
        id: crypto.randomUUID(),
        zoneId: selectedZone.id,
        label: slotLabel.trim(),
        vehicleGroup: slotGroup,
        geometry: drawnPolygon,
        mappedSource: slotSourceRef.trim(),
        mappedAt: mappedDate,
      };
      writeSimState((prev) => ({
        ...prev,
        zones: prev.zones.map((z) =>
          z.id === selectedZone.id
            ? { ...z, mappedSlots: [...(z.mappedSlots ?? []), slotRecord] }
            : z,
        ),
      }));
      setSlotLabel('');
      setDrawnPolygon(null);
      setFeedback(`Added mapped individual slot "${slotRecord.label}".`);
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase.from('parking_zone_slots').insert({
      zone_id: selectedZone.id,
      slot_label: slotLabel.trim(),
      vehicle_group: slotGroup,
      geom: drawnPolygon,
      source_ref: slotSourceRef.trim(),
      mapped_at: mappedDate,
    });
    if (error) {
      setFeedback(error.message);
      return;
    }
    setSlotLabel('');
    setDrawnPolygon(null);
    setFeedback('Saved individually mapped slot record.');
    await loadZones();
  };

  const handleRemoveMappedSlot = async (zoneId: string, slotId: string) => {
    if (simState.enabled) {
      writeSimState((prev) => ({
        ...prev,
        zones: prev.zones.map((z) =>
          z.id === zoneId
            ? { ...z, mappedSlots: (z.mappedSlots ?? []).filter((s) => s.id !== slotId) }
            : z,
        ),
      }));
      setFeedback('Removed mapped slot record.');
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { error } = await supabase.from('parking_zone_slots').delete().eq('id', slotId);
    if (error) {
      setFeedback(error.message);
      return;
    }
    setFeedback('Mapped slot record deleted.');
    await loadZones();
  };

  const handleGroupChange = (nextGroup: VehicleGroup) => {
    setCapGroup(nextGroup);
    setCapClasses(
      nextGroup === 'TWO_WHEELER' ? ['TWO_WHEELER'] : ['HATCHBACK', 'SEDAN', 'SUV'],
    );
  };

  const toggleClass = (cls: VehicleClass) => {
    setCapClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls],
    );
  };

  const statusCounts = useMemo(
    () => ({
      ALL: displayedZones.length,
      VERIFIED: displayedZones.filter((z) => z.legal_status === 'VERIFIED').length,
      DRAFT: displayedZones.filter((z) => z.legal_status === 'DRAFT').length,
      SUSPENDED: displayedZones.filter((z) => z.legal_status === 'SUSPENDED').length,
    }),
    [displayedZones],
  );

  const normalizedQuery = zoneQuery.trim().toLowerCase();
  const filteredZones = displayedZones.filter((z) => {
    const matchesStatus = statusFilter === 'ALL' ? true : z.legal_status === statusFilter;
    const matchesQuery = !normalizedQuery || z.name.toLowerCase().includes(normalizedQuery);
    return matchesStatus && matchesQuery;
  });

  const simAuthorized = simState.enabled && simState.role === 'ADMIN';

  const verifyCheck = selectedZone
    ? canVerifyZone({
        sourceRef: editSourceRef,
        verifiedAt: editVerifiedAt,
        isDemo: selectedZone.is_demo,
        capacityCount: selectedZone.zone_capacity.length,
      })
    : null;

  return (
    <div className="min-h-dvh bg-[#f4f7fb] text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Image src="/header-pin.svg" alt="" width={28} height={32} className="h-8 w-7 object-contain" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-950 sm:text-xl">
                  Admin zone editor
                </h1>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    simState.enabled
                      ? 'border-blue-200 bg-blue-50 text-blue-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  {simState.enabled ? 'Simulation mode' : 'Live database'}
                </span>
              </div>
              <p className="text-xs text-slate-500 sm:text-sm">
                {simState.enabled
                  ? 'Static Nagpur simulation dataset (Parking_slots.xlsx)'
                  : 'Draw zones, attach proof, verify, suspend, and assign attendants'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/attendant"
              className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-100 sm:text-sm"
            >
              Attendant view
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 sm:text-sm"
            >
              <span>← Map</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
        {simState.enabled && !simAuthorized ? (
          <section className="mx-auto max-w-xl rounded-3xl border border-amber-200 bg-white p-6 shadow-sm">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-700">
              Role restricted
            </p>
            <h2 className="mt-1 text-xl font-extrabold text-slate-950">Switch simulation role</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Your simulation role is{' '}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-900">
                {simState.role}
              </span>
              . Switch to <strong>Admin</strong> in Controls on the home map to manage simulated zones.
            </p>
            <Link
              href="/"
              className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800"
            >
              Return to map
            </Link>
          </section>
        ) : !simState.enabled && !auth.loading && !auth.user ? (
          <section className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-extrabold text-slate-950">Sign in required</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Sign in with your admin Google account. Database row-level security enforces access.
            </p>
            <button
              type="button"
              onClick={() => void auth.signInWithGoogle()}
              className="mt-4 min-h-12 rounded-2xl bg-slate-950 px-5 text-sm font-bold text-white transition hover:bg-slate-800"
            >
              Continue with Google
            </button>
          </section>
        ) : !simState.enabled && !auth.loading && auth.role !== 'ADMIN' ? (
          <section className="mx-auto max-w-xl rounded-3xl border border-rose-200 bg-white p-6 shadow-sm">
            <h2 className="text-xl font-extrabold text-rose-900">Admin access required</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Your account role is{' '}
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-900">
                {auth.role}
              </span>
              . Only ADMIN accounts can create, verify, or suspend parking zones.
            </p>
          </section>
        ) : (
          <>
            {feedback && (
              <div
                role="status"
                className="animate-banner flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-md"
              >
                <span>{feedback}</span>
                <button
                  type="button"
                  onClick={() => setFeedback(null)}
                  className="rounded-lg px-2 py-1 text-xs font-bold text-slate-300 underline hover:bg-slate-800 hover:text-white"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Summary KPI Strip */}
            <section aria-label="Zone summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  { key: 'ALL', label: 'Total zones', accent: 'text-slate-950', ring: 'border-slate-200' },
                  { key: 'VERIFIED', label: 'Verified', accent: 'text-emerald-700', ring: 'border-emerald-200/80' },
                  { key: 'DRAFT', label: 'Draft', accent: 'text-blue-700', ring: 'border-blue-200/80' },
                  { key: 'SUSPENDED', label: 'Suspended', accent: 'text-rose-700', ring: 'border-rose-200/80' },
                ] as const
              ).map((card) => (
                <button
                  key={card.key}
                  type="button"
                  onClick={() => setStatusFilter(card.key)}
                  className={`rounded-2xl border bg-white p-3.5 text-left shadow-2xs transition hover:shadow-xs ${
                    statusFilter === card.key ? `${card.ring} ring-2 ring-slate-900/10` : 'border-slate-200'
                  }`}
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {card.label}
                  </p>
                  <p className={`mt-1 text-2xl font-extrabold tabular-nums ${card.accent}`}>
                    {statusCounts[card.key]}
                  </p>
                </button>
              ))}
            </section>

            {/* Step 1: Draw New Zone */}
            <section
              aria-labelledby="draw-section-title"
              className="space-y-4 rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 id="draw-section-title" className="text-lg font-extrabold text-slate-950">
                    1. Draw new parking zone
                  </h2>
                  <p className="text-xs text-slate-500">
                    New zones start as <strong>DRAFT</strong> and stay hidden from drivers until verified.
                  </p>
                </div>
                {drawnPolygon && (
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                    Polygon ready
                  </span>
                )}
              </div>

              <ZoneDrawMap
                existingZones={displayedZones.map((z) => ({
                  id: z.id,
                  name: z.name,
                  legalStatus: z.legal_status,
                  geometry: z.geom,
                }))}
                selectedPolygon={drawnPolygon}
                onPolygonChange={setDrawnPolygon}
              />

              <form onSubmit={handleCreateDraft} className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="new-zone-name" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Zone name (include road side)
                  </label>
                  <input
                    id="new-zone-name"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Sitabuldi Main Rd (West side)"
                    className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 text-sm font-medium focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="new-source-ref" className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                    Proof reference (optional for DRAFT)
                  </label>
                  <input
                    id="new-source-ref"
                    type="text"
                    value={newSourceRef}
                    onChange={(e) => setNewSourceRef(e.target.value)}
                    placeholder="NMC-Notif-2025/14"
                    className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 text-sm font-medium focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={creating}
                    className="min-h-11 w-full rounded-xl bg-blue-600 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {creating ? 'Creating…' : 'Create DRAFT zone'}
                  </button>
                </div>
              </form>
            </section>

            {/* Step 2: Zones Directory & Inspector */}
            <section
              aria-labelledby="manage-section-title"
              className="grid gap-5 lg:grid-cols-12 lg:items-start"
            >
              <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 id="manage-section-title" className="text-lg font-extrabold text-slate-950">
                    2. Zones ({filteredZones.length})
                  </h2>
                  <div className="flex flex-wrap gap-1">
                    {(['ALL', 'DRAFT', 'VERIFIED', 'SUSPENDED'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={() => setStatusFilter(status)}
                        aria-pressed={statusFilter === status}
                        className={`min-h-9 rounded-lg px-2.5 text-[11px] font-bold transition ${
                          statusFilter === status
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-blue-50 hover:text-blue-700'
                        }`}
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-3">
                  <input
                    type="search"
                    aria-label="Filter zones by name"
                    value={zoneQuery}
                    onChange={(e) => setZoneQuery(e.target.value)}
                    placeholder="Filter zones by name…"
                    className="min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
                  />
                </div>

                {!simState.enabled && loadingZones ? (
                  <p className="mt-4 text-sm text-slate-600">Loading zones…</p>
                ) : filteredZones.length === 0 ? (
                  <p className="mt-4 rounded-2xl bg-slate-50 p-4 text-center text-sm text-slate-600">
                    No zones match the current filter.
                  </p>
                ) : (
                  <ul className="pulse-scroll mt-3 max-h-[38rem] space-y-2 overflow-y-auto pr-1">
                    {filteredZones.map((zone) => {
                      const active = selectedId === zone.id;
                      return (
                        <li key={zone.id}>
                          <button
                            type="button"
                            onClick={() => selectZoneForEdit(zone)}
                            className={`flex min-h-14 w-full items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition ${
                              active
                                ? 'border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/15'
                                : 'border-slate-200 bg-white hover:border-blue-200 hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-950">
                                {zone.name}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {zone.is_demo ? 'Demo · ' : ''}
                                {zone.zone_capacity.length} group(s) ·{' '}
                                {zone.mapped_slots.length > 0
                                  ? `${zone.mapped_slots.length} mapped slot(s)`
                                  : 'Polygon only'}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${LEGAL_STATUS_BADGE[zone.legal_status]}`}
                            >
                              {zone.legal_status}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-7">
                {!selectedZone ? (
                  <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
                    <p className="text-base font-bold text-slate-900">No zone selected</p>
                    <p className="mt-1 max-w-sm text-sm text-slate-500">
                      Select any zone from the list on the left to inspect proof, capacity, verification status, attendants, or mapped slots.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${LEGAL_STATUS_BADGE[selectedZone.legal_status]}`}
                          >
                            {selectedZone.legal_status}
                          </span>
                          {selectedZone.is_demo && (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Demo record
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 text-xl font-extrabold tracking-tight text-slate-950">
                          {selectedZone.name}
                        </h3>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleVerify()}
                          className="min-h-11 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSuspend()}
                          className="min-h-11 rounded-xl bg-rose-700 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-rose-800"
                        >
                          Suspend
                        </button>
                      </div>
                    </div>

                    {/* Verification Readiness Bar */}
                    {verifyCheck && (
                      <div
                        className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                          verifyCheck.ok
                            ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                            : 'border-amber-200 bg-amber-50/70 text-amber-950'
                        }`}
                      >
                        <span className="font-bold">
                          {verifyCheck.ok ? 'Ready to verify: ' : 'Verification requirements: '}
                        </span>
                        <span>
                          {verifyCheck.ok
                            ? 'Proof reference, verified date, and capacity are configured.'
                            : verifyCheck.reason}
                        </span>
                      </div>
                    )}

                    <form onSubmit={handleSaveDetails} className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                      <h4 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
                        Details &amp; proof
                      </h4>
                      <div>
                        <label htmlFor="edit-name" className="block text-xs font-bold text-slate-600">
                          Name
                        </label>
                        <input
                          id="edit-name"
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium"
                        />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="edit-proof" className="block text-xs font-bold text-slate-600">
                            Source proof
                          </label>
                          <input
                            id="edit-proof"
                            type="text"
                            value={editSourceRef}
                            onChange={(e) => setEditSourceRef(e.target.value)}
                            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium"
                          />
                        </div>
                        <div>
                          <label htmlFor="edit-verified-at" className="block text-xs font-bold text-slate-600">
                            Verified date
                          </label>
                          <input
                            id="edit-verified-at"
                            type="date"
                            value={editVerifiedAt}
                            onChange={(e) => setEditVerifiedAt(e.target.value)}
                            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium"
                          />
                        </div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label htmlFor="edit-open-from" className="block text-xs font-bold text-slate-600">
                            Open from (optional)
                          </label>
                          <input
                            id="edit-open-from"
                            type="time"
                            value={editOpenFrom}
                            onChange={(e) => setEditOpenFrom(e.target.value)}
                            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium"
                          />
                        </div>
                        <div>
                          <label htmlFor="edit-open-to" className="block text-xs font-bold text-slate-600">
                            Open to (optional)
                          </label>
                          <input
                            id="edit-open-to"
                            type="time"
                            value={editOpenTo}
                            onChange={(e) => setEditOpenTo(e.target.value)}
                            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium"
                          />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="edit-fee" className="block text-xs font-bold text-slate-600">
                          Fee note
                        </label>
                        <input
                          id="edit-fee"
                          type="text"
                          value={editFeeNote}
                          onChange={(e) => setEditFeeNote(e.target.value)}
                          placeholder="Free / Rs 10 per hour"
                          className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium"
                        />
                      </div>
                      <button
                        type="submit"
                        className="min-h-11 w-full rounded-xl bg-blue-600 px-4 text-sm font-bold text-white transition hover:bg-blue-700"
                      >
                        Save details
                      </button>
                    </form>

                    <form onSubmit={handleSaveCapacity} className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                      <h4 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
                        Capacity &amp; survey prior
                      </h4>
                      {selectedZone.zone_capacity.length > 0 && (
                        <ul className="space-y-1.5 text-xs text-slate-700">
                          {selectedZone.zone_capacity.map((c) => (
                            <li
                              key={c.vehicle_group}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2"
                            >
                              <span className="font-bold text-slate-900">{c.vehicle_group}</span>
                              <span className="tabular-nums">
                                {c.capacity} spaces · prior {c.survey_p} ({c.allowed_classes.join(', ')})
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label htmlFor="cap-group" className="block text-xs font-bold text-slate-600">
                            Group
                          </label>
                          <select
                            id="cap-group"
                            value={capGroup}
                            onChange={(e) => handleGroupChange(e.target.value as VehicleGroup)}
                            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2 text-xs font-semibold"
                          >
                            <option value="TWO_WHEELER">2-Wheeler</option>
                            <option value="FOUR_WHEELER">4-Wheeler</option>
                          </select>
                        </div>
                        <div>
                          <label htmlFor="cap-spaces" className="block text-xs font-bold text-slate-600">
                            Spaces
                          </label>
                          <input
                            id="cap-spaces"
                            type="number"
                            min={1}
                            value={capSpaces}
                            onChange={(e) => setCapSpaces(e.target.value)}
                            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-medium"
                          />
                        </div>
                        <div>
                          <label htmlFor="cap-surveyp" className="block text-xs font-bold text-slate-600">
                            survey_p
                          </label>
                          <input
                            id="cap-surveyp"
                            type="number"
                            step="0.05"
                            min="0.05"
                            max="0.95"
                            value={capSurveyP}
                            onChange={(e) => setCapSurveyP(e.target.value)}
                            className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-sm font-medium"
                          />
                        </div>
                      </div>
                      <fieldset className="flex flex-wrap gap-3">
                        <legend className="text-xs font-bold text-slate-600">
                          Allowed vehicle classes
                        </legend>
                        {(capGroup === 'TWO_WHEELER'
                          ? (['TWO_WHEELER'] as VehicleClass[])
                          : (['HATCHBACK', 'SEDAN', 'SUV'] as VehicleClass[])
                        ).map((cls) => (
                          <label key={cls} className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-xs font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={capClasses.includes(cls)}
                              onChange={() => toggleClass(cls)}
                              className="h-4 w-4 accent-blue-600"
                            />
                            {cls}
                          </label>
                        ))}
                      </fieldset>
                      <button
                        type="submit"
                        className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 transition hover:bg-slate-100"
                      >
                        Save capacity
                      </button>
                    </form>

                    <form onSubmit={handleAddAttendant} className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                      <h4 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
                        Assigned attendants
                      </h4>
                      {selectedZone.zone_attendants.length > 0 && (
                        <ul className="space-y-1.5">
                          {selectedZone.zone_attendants.map((a) => (
                            <li
                              key={a.user_id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-mono"
                            >
                              <span className="truncate">{a.user_id}</span>
                              <button
                                type="button"
                                onClick={() => void handleRemoveAttendant(selectedZone.id, a.user_id)}
                                className="min-h-9 rounded-lg px-2.5 font-sans text-xs font-bold text-rose-700 hover:bg-rose-50"
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {!simState.enabled && (
                        <input
                          type="text"
                          value={attendantUid}
                          onChange={(e) => setAttendantUid(e.target.value)}
                          placeholder="Attendant user UUID"
                          aria-label="Attendant user UUID"
                          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-mono"
                        />
                      )}
                      <button
                        type="submit"
                        className="min-h-11 w-full rounded-xl bg-slate-900 px-4 text-sm font-bold text-white transition hover:bg-slate-800"
                      >
                        {simState.enabled ? 'Assign demo attendant' : 'Assign'}
                      </button>
                    </form>

                    <form onSubmit={handleAddMappedSlot} className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4">
                      <div>
                        <h4 className="text-sm font-extrabold uppercase tracking-wider text-slate-700">
                          Individually mapped slots ({selectedZone.mapped_slots.length})
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Leave empty unless individual spaces are physically surveyed and mapped inside this zone polygon.
                        </p>
                      </div>
                      {selectedZone.mapped_slots.length > 0 && (
                        <ul className="space-y-1.5">
                          {selectedZone.mapped_slots.map((s) => (
                            <li
                              key={s.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                            >
                              <span>
                                <strong>{s.label}</strong> ({s.vehicleGroup}) · {s.mappedSource}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleRemoveMappedSlot(selectedZone.id, s.id)}
                                className="min-h-9 rounded-lg px-2.5 font-bold text-rose-700 hover:bg-rose-50"
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={slotLabel}
                          onChange={(e) => setSlotLabel(e.target.value)}
                          placeholder="Slot label (e.g. A-01)"
                          aria-label="Slot label"
                          className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
                        />
                        <select
                          aria-label="Mapped slot vehicle group"
                          value={slotGroup}
                          onChange={(e) => setSlotGroup(e.target.value as VehicleGroup)}
                          className="min-h-11 rounded-xl border border-slate-300 bg-white px-2 text-sm"
                        >
                          <option value="FOUR_WHEELER">4-Wheeler</option>
                          <option value="TWO_WHEELER">2-Wheeler</option>
                        </select>
                        <input
                          type="text"
                          value={slotSourceRef}
                          onChange={(e) => setSlotSourceRef(e.target.value)}
                          placeholder="Survey proof ref"
                          aria-label="Mapped slot survey proof"
                          className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
                        />
                        <input
                          type="date"
                          value={slotMappedAt}
                          onChange={(e) => setSlotMappedAt(e.target.value)}
                          aria-label="Mapped slot survey date"
                          className="min-h-11 rounded-xl border border-slate-300 bg-white px-2 text-sm"
                        />
                      </div>
                      <button
                        type="submit"
                        className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-900 transition hover:bg-slate-100"
                      >
                        Add drawn polygon as mapped slot
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
