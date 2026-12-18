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
import { zoneMetric, zoneStatus } from '@/lib/zones/presentation';
import { getMappedSlotsForGroup, type LatLng, type RankedZone } from '@/lib/zones/types';

interface ParkingMapProps {
  visibleZones: RankedZone[];
  /** Ranked best-first; at most 5 are drawn as chips, the first gets the "Best" tag. */
  topZones: RankedZone[];
  liveFix: LiveFix | null;
  destination: LatLng | null;
  mode: 'near_me' | 'near_destination' | 'move_car';
  selectedZoneId: string | null;
  recenterSignal: number;
  /** Any change (vehicle, language…) re-fits the camera. */
  fitKey?: string;
  view3D?: boolean;
  tripRoute?: { from: LatLng; to: LatLng } | null;
  onSelectZone: (zoneId: string) => void;
  onDropDestination: (coords: LatLng) => void;
  onMoveCar?: (coords: LatLng) => void;
  onCenterCellChange?: (cell: string, center: LatLng) => void;
}

const MAX_CHIPS = 5;
const CHIP_ZOOM = 16;

const ZONES_SOURCE = 'parkpulse-zones';
const DOTS_SOURCE = 'parkpulse-zone-dots';
const MAPPED_SLOTS_SOURCE = 'parkpulse-mapped-slots';
const USER_SOURCE = 'parkpulse-user';
const ACCURACY_SOURCE = 'parkpulse-accuracy';
const WALK_SOURCE = 'parkpulse-walk';
const ROUTE_SOURCE = 'parkpulse-route';

/** Basemap symbol layer kept visible: main road names only. */
const KEPT_LABEL_LAYER = 'highway-name-major';
const MAIN_ROAD_CLASSES = ['trunk', 'primary'];
const NO_PARKING_ROAD_CLASSES = ['trunk', 'primary', 'secondary'];

const EMPTY_FC = { type: 'FeatureCollection' as const, features: [] };

const STATUS_COLOR: Record<string, string> = {
  FREE: '#15803d',
  LIKELY_FREE: '#86efac',
  USUALLY: '#94a3b8',
  TIGHT: '#f59e0b',
  FULL: '#dc2626',
  CLOSED: '#cbd5e1',
};

const TWO_WHEELER_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="16.5" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18.5" cy="16.5" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5.5 16.5 10 9h4l4.5 7.5M14 9l-1.5-3H16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CAR_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 15.5V12l2-5h12l2 5v3.5a1 1 0 0 1-1 1h-1.2a2.3 2.3 0 0 1-4.6 0h-2.4a2.3 2.3 0 0 1-4.6 0H5a1 1 0 0 1-1-1ZM5.5 11.5h13l-1.4-3.4H6.9Z" fill="currentColor"/></svg>';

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

/**
 * Keep the camera clear of the floating header and the list panel / bottom sheet,
 * measured from the live layout. Points are chip anchors (bottom tip); the chip and
 * its "Best" tag rise ~60px above and spread ~50px sideways, so pad for that too.
 */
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
  // Never let padding swallow the viewport.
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

/** Muted basemap: hide every symbol layer except main road names. */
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
  opts: { best: boolean; compact: boolean; selected: boolean; hasDestination: boolean },
  onSelect: (zoneId: string) => void,
): HTMLButtonElement {
  const status = zoneStatus(item);
  const metric = zoneMetric(item, opts.hasDestination);
  const el = document.createElement('button');
  el.type = 'button';
  el.className = [
    'pp-chip',
    `pp-chip--${status.key.toLowerCase().replace('_', '-')}`,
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
  el.innerHTML = `
    <span class="pp-chip__body">
      ${opts.best ? '<span class="pp-chip__best">Best</span>' : ''}
      <span class="pp-chip__glyph" aria-hidden="true"></span>
      <span class="pp-chip__vehicle">${item.group === 'TWO_WHEELER' ? TWO_WHEELER_SVG : CAR_SVG}</span>
      <span class="pp-chip__metric"></span>
    </span>
    <span class="pp-chip__tail" aria-hidden="true"></span>`;
  (el.querySelector('.pp-chip__glyph') as HTMLElement).textContent = status.glyph;
  (el.querySelector('.pp-chip__metric') as HTMLElement).textContent = metric.short;
  el.addEventListener('click', (event) => {
    event.stopPropagation();
    onSelect(item.zone.id);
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
  onSelectZone,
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
  const onDropDestinationRef = useRef(onDropDestination);
  const onMoveCarRef = useRef(onMoveCar);
  const onCenterCellChangeRef = useRef(onCenterCellChange);
  const chipMarkersRef = useRef<Marker[]>([]);
  const destMarkerRef = useRef<Marker | null>(null);

  useEffect(() => {
    modeRef.current = mode;
    view3DRef.current = view3D;
    liveFixRef.current = liveFix;
    onSelectZoneRef.current = onSelectZone;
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
          // Main roads: no parking (red). Drawn under the road-name labels.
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

      // Legal side-lane polygons / strips (green). State lives on the chip, not here.
      map.addSource(ZONES_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-zones-fill',
        type: 'fill',
        source: ZONES_SOURCE,
        paint: {
          'fill-color': ['case', ['boolean', ['get', 'open'], true], '#22c55e', '#cbd5e1'],
          'fill-opacity': ['case', ['boolean', ['get', 'selected'], false], 0.55, 0.32],
        },
      });
      map.addLayer({
        id: 'parkpulse-zones-line',
        type: 'line',
        source: ZONES_SOURCE,
        paint: {
          'line-color': ['case', ['boolean', ['get', 'open'], true], '#15803d', '#94a3b8'],
          'line-width': ['case', ['boolean', ['get', 'selected'], false], 3, 1.5],
        },
      });

      map.addSource(MAPPED_SLOTS_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-mapped-slots-line',
        type: 'line',
        source: MAPPED_SLOTS_SOURCE,
        minzoom: 17,
        paint: { 'line-color': '#15803d', 'line-width': 1 },
      });

      // Driving route — only exists after Go.
      map.addSource(ROUTE_SOURCE, { type: 'geojson', data: EMPTY_FC });
      map.addLayer({
        id: 'parkpulse-route-line',
        type: 'line',
        source: ROUTE_SOURCE,
        paint: { 'line-color': '#1d4ed8', 'line-width': 5, 'line-opacity': 0.9 },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      // Dotted walk from the selected zone to the destination.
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

      // Non-top zones as small dots (become compact chips at zoom >= 16).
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

    for (const layer of ['parkpulse-zone-dots', 'parkpulse-zones-fill']) {
      map.on('mouseenter', layer, () => {
        map.getCanvas().style.cursor = 'pointer';
      });
      map.on('mouseleave', layer, () => {
        map.getCanvas().style.cursor = '';
      });
    }

    map.on('click', (e: MapMouseEvent) => {
      const hits = map.queryRenderedFeatures(e.point, {
        layers: ['parkpulse-zone-dots', 'parkpulse-zones-fill'],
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
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Subtle pulse on the user halo.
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

  // 2D / 3D
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer('parkpulse-3d-buildings')) {
      map.setLayoutProperty('parkpulse-3d-buildings', 'visibility', view3D ? 'visible' : 'none');
    }
    const pitch = view3D ? 52 : 0;
    // Skip when already there, so we never cancel the initial fit animation.
    if (Math.abs(map.getPitch() - pitch) < 1) return;
    map.easeTo({ pitch, bearing: view3D ? -16 : 0, duration: 650 });
  }, [mapReady, view3D]);

  const topIds = topZones.slice(0, MAX_CHIPS).map((z) => z.zone.id);
  const topKey = topIds.join(',');

  // Zone strips + dots for non-top zones.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const top = new Set(topKey ? topKey.split(',') : []);

    (map.getSource(ZONES_SOURCE) as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: visibleZones.map((item) => ({
        type: 'Feature' as const,
        properties: {
          zoneId: item.zone.id,
          open: item.isOpen,
          selected: item.zone.id === selectedZoneId,
        },
        geometry: item.zone.geometry,
      })),
    });

    (map.getSource(DOTS_SOURCE) as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: visibleZones
        .filter((item) => item.isOpen && !top.has(item.zone.id))
        .map((item) => ({
          type: 'Feature' as const,
          properties: { zoneId: item.zone.id, status: zoneStatus(item).key },
          geometry: { type: 'Point' as const, coordinates: [item.center.lng, item.center.lat] },
        })),
    });

    (map.getSource(MAPPED_SLOTS_SOURCE) as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: visibleZones.flatMap((item) =>
        getMappedSlotsForGroup(item.zone, item.group).map((slot) => ({
          type: 'Feature' as const,
          properties: { zoneId: slot.zoneId },
          geometry: slot.geometry,
        })),
      ),
    });
  }, [mapReady, visibleZones, selectedZoneId, topKey]);

  // Chips (HTML markers): top 5 always; every other open zone too once zoomed in.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    chipMarkersRef.current.forEach((m) => m.remove());
    chipMarkersRef.current = [];

    const hasDestination = destination !== null && mode === 'near_destination';
    const top = topZones.slice(0, MAX_CHIPS);
    const topSet = new Set(top.map((z) => z.zone.id));
    const extras = zoomedIn
      ? visibleZones.filter((z) => z.isOpen && !topSet.has(z.zone.id))
      : [];

    const entries = [
      ...extras.map((item) => ({ item, best: false, compact: true })),
      ...top
        .map((item, idx) => ({ item, best: idx === 0, compact: false }))
        .reverse(), // best added last so it sits on top
    ];

    for (const { item, best, compact } of entries) {
      const selected = item.zone.id === selectedZoneId;
      const el = buildChipElement(
        item,
        { best, compact, selected, hasDestination },
        (id) => onSelectZoneRef.current(id),
      );
      const marker = new Marker({ element: el, anchor: 'bottom' })
        .setLngLat([item.center.lng, item.center.lat])
        .addTo(map);
      marker.getElement().style.zIndex = selected ? '30' : best ? '20' : compact ? '5' : '10';
      chipMarkersRef.current.push(marker);
    }
  }, [mapReady, visibleZones, topZones, zoomedIn, selectedZoneId, destination, mode]);

  // User position
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const userSrc = map.getSource(USER_SOURCE) as GeoJSONSource | undefined;
    const accSrc = map.getSource(ACCURACY_SOURCE) as GeoJSONSource | undefined;
    if (!userSrc || !accSrc) return;
    if (!liveFix) {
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
          geometry: { type: 'Point', coordinates: [liveFix.lng, liveFix.lat] },
        },
      ],
    });
    accSrc.setData(buildCirclePolygon(liveFix, Math.min(liveFix.accuracy, 500)));
  }, [mapReady, liveFix]);

  // Driving route (after Go)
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
                  coordinates: [
                    [tripRoute.from.lng, tripRoute.from.lat],
                    [tripRoute.to.lng, tripRoute.to.lat],
                  ],
                },
              },
            ],
          }
        : EMPTY_FC,
    );
  }, [mapReady, tripRoute]);

  // Destination flag + dotted walk from the selected zone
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

  // Fit to user + destination + top 3 on load, when the top 3 change, on vehicle/language
  // change (fitKey) and on Recentre.
  const top3Key = topIds.slice(0, 3).join(',');
  const fitPointsRef = useRef<LatLng[]>([]);
  useEffect(() => {
    const pts: LatLng[] = [];
    if (liveFix) pts.push(liveFix);
    if (activeDestination) pts.push(activeDestination);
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

  // Keep a selected zone (e.g. picked from the list) on screen.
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
        aria-label="Zone list fallback"
        className="flex h-full w-full flex-col justify-center bg-neutral-100 p-4 text-center"
      >
        <p className="text-base font-semibold text-neutral-900">Map tiles could not load right now.</p>
        <p className="mt-1 text-base text-neutral-700">
          Use the ranked parking list below to inspect zones in this area.
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} aria-label="Nagpur parking map" className="h-full w-full" />
  );
}
