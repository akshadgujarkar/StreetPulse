'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  type GeoJSONSource,
  LngLatBounds,
  MapLibreMap,
  type MapMouseEvent,
  Marker,
  setWorkerUrl,
} from 'maplibre-gl';
import type { LiveFix } from '@/hooks/useLocation';
import { encodeGeohash6 } from '@/lib/geo/geohash';
import { FALLBACK_GLYPH_URL, MAP_STYLE_URL, NAGPUR_CENTER } from '@/lib/map/config';
import type { DrivingRoute, RoutePose } from '@/lib/map/routing';
import {
  NAGPUR_LANDMARKS,
  type LandmarkCategory,
  type NagpurLandmark,
} from '@/lib/simulation/nagpurFacilities';
import { zoneMetric, zoneStatus } from '@/lib/zones/presentation';
import { type LatLng, type RankedZone } from '@/lib/zones/types';

interface ParkingMapProps {
  visibleZones: RankedZone[];
  /** Ranked best-first; all 8 lanes can render as chips, the first gets the "Best" highlight. */
  topZones: RankedZone[];
  liveFix: LiveFix | null;
  destination: LatLng | null;
  mode: 'near_me' | 'near_destination' | 'move_car';
  selectedZoneId: string | null;
  recenterSignal: number;
  fitKey?: string;
  view3D?: boolean;
  tripRoute?: DrivingRoute | null;
  drivingCar?: RoutePose | null;
  elderlyMode?: boolean;
  dropOffFallback?: {
    dropOffPoint: [number, number];
    targetLaneCenter: LatLng;
  } | null;
  landmarks?: ReadonlyArray<NagpurLandmark>;
  onSelectZone: (zoneId: string) => void;
  onSelectLandmark?: (landmark: NagpurLandmark) => void;
  onDropDestination: (coords: LatLng) => void;
  onMoveCar?: (coords: LatLng) => void;
  onCenterCellChange?: (cell: string, center: LatLng) => void;
}

const MAX_CHIPS = 8;
const CHIP_ZOOM = 16;

const LANES_SOURCE = 'parkpulse-lanes-polys';
const DOTS_SOURCE = 'parkpulse-zone-dots';
const USER_SOURCE = 'parkpulse-user';
const ACCURACY_SOURCE = 'parkpulse-accuracy';
const WALK_SOURCE = 'parkpulse-walk';
const ROUTE_SOURCE = 'parkpulse-route';
const DROPOFF_LINE_SOURCE = 'parkpulse-dropoff-line';

const KEPT_LABEL_LAYER = 'highway-name-major';
const MAIN_ROAD_CLASSES = ['trunk', 'primary'];
const NO_PARKING_ROAD_CLASSES = ['trunk', 'primary', 'secondary'];

const EMPTY_FC = { type: 'FeatureCollection' as const, features: [] };

const STATUS_COLOR: Record<string, string> = {
  LIKELY: '#15803d',
  UNCERTAIN: '#f59e0b',
  UNLIKELY: '#dc2626',
  CLOSED: '#cbd5e1',
  PRIORITY: '#7C3AED',
};

function buildCirclePolygon(center: LatLng, radiusMetres: number, steps = 32) {
  const coords: number[][] = [];
  const latRad = (center.lat * Math.PI) / 180;
  const degLat = radiusMetres / 111_000;
  const degLng = radiusMetres / (111_000 * Math.max(0.1, Math.cos(latRad)));
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * 2 * Math.PI;
    coords.push([center.lng + Math.cos(angle) * degLng, center.lat + Math.sin(angle) * degLat]);
  }
  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: { type: 'Polygon' as const, coordinates: [coords] },
      },
    ],
  };
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function cameraPadding(map: MapLibreMap) {
  const { clientWidth: w, clientHeight: h } = map.getContainer();
  const desktop = w >= 741;
  const header = document.querySelector('.safe-header')?.getBoundingClientRect();
  const panel = document.querySelector('.safe-bottom')?.getBoundingClientRect();
  const headerBottom = header ? header.bottom : desktop ? 140 : 190;
  const pad = desktop
    ? {
        top: headerBottom + 70,
        bottom: 60,
        left: (panel && panel.width > 0 ? panel.right : 420) + 60,
        right: 120,
      }
    : {
        top: headerBottom + 70,
        bottom: (panel && panel.height > 0 ? h - panel.top : h * 0.3) + 20,
        left: 60,
        right: 60,
      };
  const maxV = Math.max(0, h - 80);
  if (pad.top + pad.bottom > maxV) {
    const k = maxV / (pad.top + pad.bottom);
    pad.top = Math.round(pad.top * k);
    pad.bottom = Math.round(pad.bottom * k);
  }
  const maxH = Math.max(0, w - 80);
  if (pad.left + pad.right > maxH) {
    const k = maxH / (pad.left + pad.right);
    pad.left = Math.round(pad.left * k);
    pad.right = Math.round(pad.right * k);
  }
  return pad;
}

function simplifyBasemap(map: MapLibreMap) {
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== 'symbol') continue;
    if (layer.id === KEPT_LABEL_LAYER) {
      map.setFilter(layer.id, ['in', ['get', 'class'], ['literal', MAIN_ROAD_CLASSES]]);
      map.setLayoutProperty(layer.id, 'symbol-spacing', 600);
      map.setPaintProperty(layer.id, 'text-color', '#94a3b8');
    } else {
      map.setLayoutProperty(layer.id, 'visibility', 'none');
    }
  }
}

function firstSymbolLayerId(map: MapLibreMap): string | undefined {
  return (map.getStyle().layers ?? []).find((l) => l.type === 'symbol')?.id;
}

function buildChipElement(
  item: RankedZone,
  opts: { best: boolean; compact: boolean; selected: boolean; hasDestination: boolean; priority: boolean },
  onSelect: (zoneId: string) => void,
): HTMLButtonElement {
  const status = zoneStatus(item);
  const metric = zoneMetric(item, opts.hasDestination);
  const el = document.createElement('button');
  el.type = 'button';
  el.className = [
    'pp-chip',
    `pp-chip--${status.key.toLowerCase()}`,
    opts.priority ? 'pp-chip--priority' : '',
    opts.best ? 'pp-chip--best' : '',
    opts.compact ? 'pp-chip--compact' : '',
    opts.selected ? 'is-selected' : '',
  ]
    .filter(Boolean)
    .join(' ');
  el.setAttribute(
    'aria-label',
    `${opts.best ? 'Best: ' : ''}${item.zone.name}. ${status.label}. ${metric.long}.`,
  );
  el.setAttribute('aria-pressed', String(opts.selected));
  const chanceLabel = item.availability ? `${item.availability.chanceOfParking}%` : 'P';
  el.innerHTML = `
    <span class="pp-chip__body">
      <span class="pp-chip__glyph" aria-hidden="true">${opts.compact ? 'P' : chanceLabel}</span>
    </span>`;
  if (!opts.compact && item.availability) {
    el.querySelector('.pp-chip__glyph')?.setAttribute('style', 'font-size: 11px; letter-spacing: -0.02em;');
  }
  el.addEventListener('click', (event) => {
    event.stopPropagation();
    onSelect(item.zone.id);
  });
  return el;
}

const LANDMARK_ICON: Record<LandmarkCategory, string> = {
  monument: '🏛',
  temple: '🛕',
  transit: '🚆',
  mall: '🛍',
  area: '📍',
  park: '🌳',
};

function buildLandmarkElement(
  landmark: NagpurLandmark,
  onSelect?: (landmark: NagpurLandmark) => void,
): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `pp-landmark pp-landmark--${landmark.category}`;
  el.setAttribute('aria-label', `Landmark: ${landmark.label}. Click to find nearby parking.`);

  const icon = document.createElement('span');
  icon.className = 'pp-landmark__icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = LANDMARK_ICON[landmark.category];

  const text = document.createElement('span');
  text.className = 'pp-landmark__label';
  text.textContent = landmark.label;

  el.append(icon, text);
  el.addEventListener('click', (event) => {
    event.stopPropagation();
    onSelect?.(landmark);
  });
  return el;
}

function buildDestinationElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'pp-dest';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Destination');
  el.innerHTML =
    '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M5 31V3" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round"/><path d="M6 3h14l-3.5 5L20 13H6Z" fill="#0f172a"/></svg>';
  return el;
}

function buildDropOffElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'pp-dropoff-pin';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Safe drop-off point');
  el.innerHTML = `
    <span class="pp-dropoff-pin__badge">Drop-Off</span>
    <svg viewBox="0 0 28 36" width="28" height="36" aria-hidden="true">
      <path d="M14 2C7.9 2 3 6.9 3 13c0 8.2 11 21 11 21s11-12.8 11-21c0-6.1-4.9-11-11-11Z" fill="#2563eb" stroke="#ffffff" stroke-width="2.4"/>
      <circle cx="14" cy="13" r="4.2" fill="#ffffff"/>
    </svg>`;
  return el;
}

function buildCarMarkerElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'pp-car-marker';
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Simulated car');
  // Top-down car facing North (0 deg) so MapLibre Marker.setRotation(rhumbBearing) aligns with road direction.
  el.innerHTML = `
    <svg viewBox="0 0 42 42" width="42" height="42" aria-hidden="true">
      <rect x="11" y="4" width="20" height="34" rx="7" fill="#1d4ed8" stroke="#ffffff" stroke-width="2.5"/>
      <rect x="14" y="10" width="14" height="8" rx="2.5" fill="#dbeafe"/>
      <rect x="14.5" y="24" width="13" height="6" rx="2" fill="#bfdbfe"/>
      <circle cx="14.5" cy="6.5" r="1.6" fill="#fef08a"/>
      <circle cx="27.5" cy="6.5" r="1.6" fill="#fef08a"/>
    </svg>`;
  return el;
}

export function ParkingMap({
  visibleZones,
  topZones,
  liveFix,
  destination,
  mode,
  selectedZoneId,
  recenterSignal,
  fitKey = '',
  view3D = false,
  tripRoute = null,
  drivingCar = null,
  elderlyMode = false,
  dropOffFallback = null,
  landmarks = NAGPUR_LANDMARKS,
  onSelectZone,
  onSelectLandmark,
  onDropDestination,
  onMoveCar,
  onCenterCellChange,
}: ParkingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [zoomedIn, setZoomedIn] = useState(false);
  const lastCellRef = useRef<string | null>(null);
  const modeRef = useRef(mode);
  const view3DRef = useRef(view3D);
  const liveFixRef = useRef(liveFix);
  const onSelectZoneRef = useRef(onSelectZone);
  const onSelectLandmarkRef = useRef(onSelectLandmark);
  const onDropDestinationRef = useRef(onDropDestination);
  const onMoveCarRef = useRef(onMoveCar);
  const onCenterCellChangeRef = useRef(onCenterCellChange);
  const chipMarkersRef = useRef<Marker[]>([]);
  const landmarkMarkersRef = useRef<Marker[]>([]);
  const destMarkerRef = useRef<Marker | null>(null);
  const dropOffMarkerRef = useRef<Marker | null>(null);
  const carMarkerRef = useRef<Marker | null>(null);

  useEffect(() => {
    modeRef.current = mode;
    view3DRef.current = view3D;
    liveFixRef.current = liveFix;
    onSelectZoneRef.current = onSelectZone;
    onSelectLandmarkRef.current = onSelectLandmark;
    onDropDestinationRef.current = onDropDestination;
    onMoveCarRef.current = onMoveCar;
    onCenterCellChangeRef.current = onCenterCellChange;
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      transformStyle: (_previousStyle, nextStyle) => ({
        ...nextStyle,
        glyphs: FALLBACK_GLYPH_URL,
      }),
      center: [NAGPUR_CENTER.lng, NAGPUR_CENTER.lat],
      zoom: 15,
      pitch: view3DRef.current ? 52 : 0,
      bearing: view3DRef.current ? -16 : 0,
      attributionControl: false,
    });

    map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
    mapRef.current = map;

    const emitCenter = () => {
      const c = map.getCenter();
      const cell = encodeGeohash6(c.lat, c.lng);
      if (cell !== lastCellRef.current) {
        lastCellRef.current = cell;
        onCenterCellChangeRef.current?.(cell, { lat: c.lat, lng: c.lng });
      }
    };

    map.on('load', () => {
      map.on('styleimagemissing', (event) => {
        if (!map.hasImage(event.id)) {
          map.addImage(event.id, { width: 1, height: 1, data: new Uint8Array([0, 0, 0, 0]) });
        }
      });

      simplifyBasemap(map);
      const beforeLabels = firstSymbolLayerId(map);

      if (map.getSource('openmaptiles')) {
        try {
          map.addLayer(
            {
              id: 'parkpulse-no-parking-roads',
              type: 'line',
              source: 'openmaptiles',
              'source-layer': 'transportation',
              minzoom: 13,
              filter: ['in', ['get', 'class'], ['literal', NO_PARKING_ROAD_CLASSES]],
              layout: { 'line-cap': 'round', 'line-join': 'round' },
              paint: {
                'line-color': '#ef4444',
                'line-opacity': 0.55,
                'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1.5, 16, 4, 18, 8],
              },
            },
            beforeLabels,
          );
          map.addLayer(
            {
              id: 'parkpulse-3d-buildings',
              source: 'openmaptiles',
              'source-layer': 'building',
              type: 'fill-extrusion',
              minzoom: 14,
              layout: { visibility: view3DRef.current ? 'visible' : 'none' },
              paint: {
                'fill-extrusion-color': '#e2e8f0',
                'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10],
                'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
                'fill-extrusion-opacity': 0.5,
              },
            },
            beforeLabels,
          );
        } catch {
          // Ignore if the style schema differs
        }
      }

      map.addSource(ACCURACY_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-accuracy-fill',
        type: 'fill',
        source: ACCURACY_SOURCE,
        paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.1 },
      });

      map.addSource(LANES_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-lanes-fill',
        type: 'fill',
        source: LANES_SOURCE,
        paint: {
          'fill-color': [
            'match',
            ['get', 'status'],
            ...Object.entries(STATUS_COLOR).flat(),
            '#94a3b8',
          ] as unknown as string,
          'fill-opacity': 0.38,
        },
      });
      map.addLayer({
        id: 'parkpulse-lanes-outline',
        type: 'line',
        source: LANES_SOURCE,
        paint: {
          'line-color': [
            'match',
            ['get', 'status'],
            ...Object.entries(STATUS_COLOR).flat(),
            '#475569',
          ] as unknown as string,
          'line-width': 2.5,
        },
      });

      map.addSource(ROUTE_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-route-line',
        type: 'line',
        source: ROUTE_SOURCE,
        paint: { 'line-color': '#1d4ed8', 'line-width': 5, 'line-opacity': 0.9 },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      map.addSource(WALK_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-walk-line',
        type: 'line',
        source: WALK_SOURCE,
        paint: {
          'line-color': '#0f172a',
          'line-width': 3.5,
          'line-dasharray': [0, 2],
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      map.addSource(DROPOFF_LINE_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-dropoff-line',
        type: 'line',
        source: DROPOFF_LINE_SOURCE,
        paint: {
          'line-color': '#2563eb',
          'line-width': 3.5,
          'line-dasharray': [2, 2],
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      map.addSource(DOTS_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-zone-dots',
        type: 'circle',
        source: DOTS_SOURCE,
        maxzoom: CHIP_ZOOM,
        paint: {
          'circle-radius': 5,
          'circle-color': [
            'match',
            ['get', 'status'],
            ...Object.entries(STATUS_COLOR).flat(),
            '#94a3b8',
          ] as unknown as string,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.5,
        },
      });

      map.addSource(USER_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-user-halo',
        type: 'circle',
        source: USER_SOURCE,
        paint: { 'circle-radius': 16, 'circle-color': '#2563eb', 'circle-opacity': 0.2 },
      });
      map.addLayer({
        id: 'parkpulse-user-dot',
        type: 'circle',
        source: USER_SOURCE,
        paint: {
          'circle-radius': 8,
          'circle-color': '#2563eb',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });

      setMapReady(true);
      setZoomedIn(map.getZoom() >= CHIP_ZOOM);
      emitCenter();
    });

    map.on('moveend', emitCenter);
    map.on('zoom', () => {
      const next = map.getZoom() >= CHIP_ZOOM;
      setZoomedIn((prev) => (prev === next ? prev : next));
    });

    for (const layer of ['parkpulse-zone-dots', 'parkpulse-lanes-fill']) {
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = '';
      });
    }

    map.on('click', (e: MapMouseEvent) => {
      const hits = map.queryRenderedFeatures(e.point, {
        layers: ['parkpulse-zone-dots', 'parkpulse-lanes-fill'],
      });
      const zoneId = hits[0]?.properties?.zoneId;
      if (typeof zoneId === 'string') {
        onSelectZoneRef.current(zoneId);
        return;
      }
      if (modeRef.current === 'near_destination') {
        onDropDestinationRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      } else if (modeRef.current === 'move_car') {
        onMoveCarRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      }
    });

    map.on('error', () => {
      if (!map.loaded()) setTilesFailed(true);
    });

    return () => {
      chipMarkersRef.current.forEach((m) => m.remove());
      chipMarkersRef.current = [];
      landmarkMarkersRef.current.forEach((m) => m.remove());
      landmarkMarkersRef.current = [];
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      dropOffMarkerRef.current?.remove();
      dropOffMarkerRef.current = null;
      carMarkerRef.current?.remove();
      carMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || prefersReducedMotion()) return;
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = ((now - start) % 2000) / 2000;
      if (map.getLayer('parkpulse-user-halo')) {
        map.setPaintProperty('parkpulse-user-halo', 'circle-radius', 12 + Math.sin(t * Math.PI * 2) * 5);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [mapReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer('parkpulse-3d-buildings')) {
      map.setLayoutProperty('parkpulse-3d-buildings', 'visibility', view3D ? 'visible' : 'none');
    }
    const pitch = view3D ? 52 : 0;
    if (Math.abs(map.getPitch() - pitch) < 1) return;
    map.easeTo({ pitch, bearing: view3D ? -16 : 0, duration: 650 });
  }, [mapReady, view3D]);

  const maxChips = elderlyMode ? 10 : MAX_CHIPS;
  const topIds = topZones.slice(0, maxChips).map((z) => z.zone.id);
  const topKey = topIds.join(',');

  // Lane polygons + dots
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const top = new Set(topKey ? topKey.split(',') : []);

    (map.getSource(LANES_SOURCE) as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: visibleZones.map((item) => {
        const isPriority =
          elderlyMode &&
          (item.zone.category === 'destination_parking' || item.zone.category === 'pay_and_park');
        return {
          type: 'Feature' as const,
          properties: {
            zoneId: item.zone.id,
            status: isPriority ? 'PRIORITY' : zoneStatus(item).key,
          },
          geometry: item.zone.geometry,
        };
      }),
    });

    (map.getSource(DOTS_SOURCE) as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: visibleZones
        .filter((item) => item.isOpen && !top.has(item.zone.id))
        .map((item) => {
          const isPriority =
            elderlyMode &&
            (item.zone.category === 'destination_parking' || item.zone.category === 'pay_and_park');
          return {
            type: 'Feature' as const,
            properties: {
              zoneId: item.zone.id,
              status: isPriority ? 'PRIORITY' : zoneStatus(item).key,
            },
            geometry: { type: 'Point' as const, coordinates: [item.center.lng, item.center.lat] },
          };
        }),
    });
  }, [mapReady, visibleZones, selectedZoneId, topKey, elderlyMode]);

  // Chips (HTML markers)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    chipMarkersRef.current.forEach((m) => m.remove());
    chipMarkersRef.current = [];

    const hasDestination = destination !== null && mode === 'near_destination';
    const top = topZones.slice(0, maxChips);
    const topSet = new Set(top.map((z) => z.zone.id));
    const extras = zoomedIn
      ? visibleZones.filter((z) => z.isOpen && !topSet.has(z.zone.id))
      : [];

    const entries = [
      ...extras.map((item) => ({ item, best: false, compact: true })),
      ...top.map((item, idx) => ({ item, best: idx === 0, compact: false })).reverse(),
    ];

    for (const { item, best, compact } of entries) {
      const selected = item.zone.id === selectedZoneId;
      const priority =
        elderlyMode &&
        (item.zone.category === 'destination_parking' || item.zone.category === 'pay_and_park');
      const el = buildChipElement(
        item,
        { best, compact, selected, hasDestination, priority },
        (id) => onSelectZoneRef.current(id),
      );
      const marker = new Marker({ element: el, anchor: 'center' })
        .setLngLat([item.center.lng, item.center.lat])
        .addTo(map);
      marker.getElement().style.zIndex = selected ? '30' : best ? '20' : compact ? '5' : '10';
      chipMarkersRef.current.push(marker);
    }
  }, [mapReady, visibleZones, topZones, zoomedIn, selectedZoneId, destination, mode, elderlyMode, maxChips]);

  // Famous Nagpur area & landmark pins (rendered underneath parking chips)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    landmarkMarkersRef.current.forEach((m) => m.remove());
    landmarkMarkersRef.current = [];

    for (const landmark of landmarks) {
      const el = buildLandmarkElement(landmark, (lm) => onSelectLandmarkRef.current?.(lm));
      const marker = new Marker({ element: el, anchor: 'center' })
        .setLngLat([landmark.coords.lng, landmark.coords.lat])
        .addTo(map);
      marker.getElement().style.zIndex = '4';
      landmarkMarkersRef.current.push(marker);
    }
  }, [mapReady, landmarks]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const userSrc = map.getSource(USER_SOURCE) as GeoJSONSource | undefined;
    const accSrc = map.getSource(ACCURACY_SOURCE) as GeoJSONSource | undefined;
    if (!userSrc || !accSrc) return;
    const pos = drivingCar ?? liveFix;
    if (!pos) {
      userSrc.setData(EMPTY_FC);
      accSrc.setData(EMPTY_FC);
      return;
    }
    userSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [pos.lng, pos.lat] },
        },
      ],
    });
    accSrc.setData(
      liveFix ? buildCirclePolygon(liveFix, Math.min(liveFix.accuracy, 500)) : EMPTY_FC,
    );
  }, [mapReady, liveFix, drivingCar]);

  // Car marker (always visible at current position; rotates via Turf rhumbBearing while driving)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const pos = drivingCar ?? (liveFix ? { ...liveFix, bearing: 0 } : null);
    if (!pos) {
      carMarkerRef.current?.remove();
      carMarkerRef.current = null;
      return;
    }

    if (!carMarkerRef.current) {
      const marker = new Marker({
        element: buildCarMarkerElement(),
        anchor: 'center',
        rotationAlignment: 'map',
        pitchAlignment: 'map',
      })
        .setLngLat([pos.lng, pos.lat])
        .setRotation(pos.bearing)
        .addTo(map);
      marker.getElement().style.zIndex = '40';
      carMarkerRef.current = marker;
    } else {
      carMarkerRef.current.setLngLat([pos.lng, pos.lat]);
      if (drivingCar) {
        carMarkerRef.current.setRotation(drivingCar.bearing);
      }
    }
  }, [mapReady, drivingCar, liveFix]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined)?.setData(
      tripRoute
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: tripRoute.coordinates.map(([lng, lat]) => [lng, lat]),
                },
              },
            ],
          }
        : EMPTY_FC,
    );
    if (tripRoute && tripRoute.coordinates.length >= 2) {
      const bounds = new LngLatBounds(
        [tripRoute.from.lng, tripRoute.from.lat],
        [tripRoute.from.lng, tripRoute.from.lat],
      );
      for (const [lng, lat] of tripRoute.coordinates) {
        bounds.extend([lng, lat]);
      }
      map.fitBounds(bounds, {
        padding: cameraPadding(map),
        maxZoom: 17,
        duration: prefersReducedMotion() ? 0 : 450,
      });
    }
  }, [mapReady, tripRoute]);

  const activeDestination = destination && mode === 'near_destination' ? destination : null;
  const selectedItem = visibleZones.find((z) => z.zone.id === selectedZoneId) ?? null;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    destMarkerRef.current?.remove();
    destMarkerRef.current = null;
    if (activeDestination) {
      destMarkerRef.current = new Marker({ element: buildDestinationElement(), anchor: 'bottom-left' })
        .setLngLat([activeDestination.lng, activeDestination.lat])
        .addTo(map);
      destMarkerRef.current.getElement().style.zIndex = '25';
    }
  }, [mapReady, activeDestination?.lat, activeDestination?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    (map.getSource(WALK_SOURCE) as GeoJSONSource | undefined)?.setData(
      activeDestination && selectedItem
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: [
                    [selectedItem.center.lng, selectedItem.center.lat],
                    [activeDestination.lng, activeDestination.lat],
                  ],
                },
              },
            ],
          }
        : EMPTY_FC,
    );
  }, [mapReady, activeDestination?.lat, activeDestination?.lng, selectedItem?.zone.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const dropLng = elderlyMode && dropOffFallback ? dropOffFallback.dropOffPoint[0] : null;
  const dropLat = elderlyMode && dropOffFallback ? dropOffFallback.dropOffPoint[1] : null;
  const dropTargetLat = elderlyMode && dropOffFallback ? dropOffFallback.targetLaneCenter.lat : null;
  const dropTargetLng = elderlyMode && dropOffFallback ? dropOffFallback.targetLaneCenter.lng : null;

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    dropOffMarkerRef.current?.remove();
    dropOffMarkerRef.current = null;
    const src = map.getSource(DROPOFF_LINE_SOURCE) as GeoJSONSource | undefined;

    if (dropLng !== null && dropLat !== null && dropTargetLat !== null && dropTargetLng !== null) {
      dropOffMarkerRef.current = new Marker({ element: buildDropOffElement(), anchor: 'bottom' })
        .setLngLat([dropLng, dropLat])
        .addTo(map);
      dropOffMarkerRef.current.getElement().style.zIndex = '35';

      src?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [dropLng, dropLat],
                [dropTargetLng, dropTargetLat],
              ],
            },
          },
        ],
      });
    } else {
      src?.setData(EMPTY_FC);
    }
  }, [mapReady, dropLng, dropLat, dropTargetLat, dropTargetLng]);

  const top3Key = topIds.slice(0, 3).join(',');
  const fitPointsRef = useRef<LatLng[]>([]);
  useEffect(() => {
    const pts: LatLng[] = [];
    if (liveFix) pts.push(liveFix);
    if (activeDestination) pts.push(activeDestination);
    if (elderlyMode && dropOffFallback) {
      pts.push({ lat: dropOffFallback.dropOffPoint[1], lng: dropOffFallback.dropOffPoint[0] });
      pts.push(dropOffFallback.targetLaneCenter);
    }
    for (const z of topZones.slice(0, 3)) pts.push(z.center);
    fitPointsRef.current = pts;
  });

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const pts = fitPointsRef.current;
    if (pts.length === 0) return;
    const duration = prefersReducedMotion() ? 0 : 750;
    const pitch = view3DRef.current ? 52 : 0;
    const bearing = view3DRef.current ? -16 : 0;
    if (pts.length === 1) {
      map.easeTo({ center: [pts[0].lng, pts[0].lat], zoom: 16, padding: cameraPadding(map), pitch, bearing, duration });
      return;
    }
    const bounds = new LngLatBounds([pts[0].lng, pts[0].lat], [pts[0].lng, pts[0].lat]);
    for (const p of pts) bounds.extend([p.lng, p.lat]);
    map.fitBounds(bounds, { padding: cameraPadding(map), maxZoom: 17, pitch, bearing, duration });
  }, [mapReady, top3Key, fitKey, recenterSignal, activeDestination?.lat, activeDestination?.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !selectedItem) return;
    const point = map.project([selectedItem.center.lng, selectedItem.center.lat]);
    const pad = cameraPadding(map);
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const visible =
      point.x >= pad.left && point.x <= w - pad.right && point.y >= pad.top && point.y <= h - pad.bottom;
    if (!visible) {
      map.easeTo({
        center: [selectedItem.center.lng, selectedItem.center.lat],
        padding: pad,
        duration: prefersReducedMotion() ? 0 : 500,
      });
    }
  }, [mapReady, selectedItem?.zone.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (tilesFailed) {
    return (
      <div
        role="region"
        aria-label="Lane list fallback"
        className="flex h-full w-full flex-col justify-center bg-neutral-100 p-4 text-center"
      >
        <p className="text-base font-semibold text-neutral-900">Map tiles could not load right now.</p>
        <p className="mt-1 text-base text-neutral-700">
          Use the ranked parking lane list below to inspect lanes in Sitabuldi.
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} aria-label="Nagpur parking map" className="h-full w-full" />
  );
}
