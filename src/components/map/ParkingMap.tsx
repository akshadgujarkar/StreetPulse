'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  type GeoJSONSource,
  MapLibreMap,
  type MapMouseEvent,
  setWorkerUrl,
} from 'maplibre-gl';
import type { LiveFix } from '@/hooks/useLocation';
import { encodeGeohash6 } from '@/lib/geo/geohash';
import { FALLBACK_GLYPH_URL, MAP_STYLE_URL, NAGPUR_CENTER } from '@/lib/map/config';
import { stateLabel } from '@/lib/zones/filterAndRank';
import { getMappedSlotsForGroup, type LatLng, type RankedZone } from '@/lib/zones/types';

interface ParkingMapProps {
  visibleZones: RankedZone[];
  liveFix: LiveFix | null;
  destination: LatLng | null;
  mode: 'near_me' | 'near_destination' | 'move_car';
  selectedZoneId: string | null;
  recenterSignal: number;
  flyToCenter?: LatLng | null;
  view3D?: boolean;
  tripRoute?: { from: LatLng; to: LatLng } | null;
  onSelectZone: (zoneId: string) => void;
  onDropDestination: (coords: LatLng) => void;
  onMoveCar?: (coords: LatLng) => void;
  onCenterCellChange: (cell: string, center: LatLng) => void;
}

const ZONES_SOURCE = 'parkpulse-zones';
const ZONE_PINS_SOURCE = 'parkpulse-zone-pins';
const MAPPED_SLOTS_SOURCE = 'parkpulse-mapped-slots';
const USER_SOURCE = 'parkpulse-user';
const ACCURACY_SOURCE = 'parkpulse-accuracy';
const DEST_SOURCE = 'parkpulse-destination';
const ROUTE_SOURCE = 'parkpulse-route';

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

function zoneVisualKey(item: RankedZone): string {
  if (!item.isOpen) return 'CLOSED';
  return item.availability?.state ?? 'NO_RECENT_DATA';
}

export function ParkingMap({
  visibleZones,
  liveFix,
  destination,
  mode,
  selectedZoneId,
  recenterSignal,
  flyToCenter,
  view3D = true,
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
  const lastCellRef = useRef<string | null>(null);
  const modeRef = useRef(mode);
  const view3DRef = useRef(view3D);
  const onSelectZoneRef = useRef(onSelectZone);
  const onDropDestinationRef = useRef(onDropDestination);
  const onMoveCarRef = useRef(onMoveCar);
  const onCenterCellChangeRef = useRef(onCenterCellChange);

  useEffect(() => {
    modeRef.current = mode;
    view3DRef.current = view3D;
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
      zoom: 16,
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
        onCenterCellChangeRef.current(cell, { lat: c.lat, lng: c.lng });
      }
    };

    map.on('load', () => {
      map.on('styleimagemissing', (event) => {
        if (!map.hasImage(event.id)) {
          map.addImage(event.id, {
            width: 1,
            height: 1,
            data: new Uint8Array([0, 0, 0, 0]),
          });
        }
      });
      // Soft 3D context buildings from OpenFreeMap when available
      if (map.getSource('openmaptiles') && !map.getLayer('parkpulse-3d-buildings')) {
        try {
          map.addLayer({
            id: 'parkpulse-3d-buildings',
            source: 'openmaptiles',
            'source-layer': 'building',
            type: 'fill-extrusion',
            minzoom: 14,
            paint: {
              'fill-extrusion-color': '#cbd5e1',
              'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
              'fill-extrusion-opacity': 0.55,
            },
          });
        } catch {
          // Ignore if style schema differs
        }
      }

      map.addSource(ACCURACY_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'parkpulse-accuracy-fill',
        type: 'fill',
        source: ACCURACY_SOURCE,
        paint: { 'fill-color': '#2563eb', 'fill-opacity': 0.14 },
      });

      map.addSource(ROUTE_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'parkpulse-route-glow',
        type: 'line',
        source: ROUTE_SOURCE,
        paint: {
          'line-color': '#3b82f6',
          'line-width': 9,
          'line-opacity': 0.28,
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });
      map.addLayer({
        id: 'parkpulse-route-line',
        type: 'line',
        source: ROUTE_SOURCE,
        paint: {
          'line-color': '#1d4ed8',
          'line-width': 4,
          'line-dasharray': [2, 1.5],
        },
        layout: { 'line-cap': 'round', 'line-join': 'round' },
      });

      map.addSource(ZONES_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'parkpulse-zones-fill',
        type: 'fill',
        source: ZONES_SOURCE,
        paint: {
          'fill-color': [
            'match',
            ['get', 'visualKey'],
            'LIKELY_FREE',
            '#22c55e',
            'MAY_BE_TIGHT',
            '#f59e0b',
            'LIKELY_FULL',
            '#ef4444',
            'CLOSED',
            '#9ca3af',
            '#64748b',
          ],
          'fill-opacity': ['case', ['boolean', ['get', 'selected'], false], 0.5, 0.28],
        },
      });

      map.addLayer({
        id: 'parkpulse-zones-3d',
        type: 'fill-extrusion',
        source: ZONES_SOURCE,
        layout: {
          visibility: view3DRef.current ? 'visible' : 'none',
        },
        paint: {
          'fill-extrusion-color': [
            'match',
            ['get', 'visualKey'],
            'LIKELY_FREE',
            '#16a34a',
            'MAY_BE_TIGHT',
            '#d97706',
            'LIKELY_FULL',
            '#dc2626',
            'CLOSED',
            '#9ca3af',
            '#64748b',
          ],
          'fill-extrusion-height': [
            'case',
            ['boolean', ['get', 'selected'], false],
            ['+', ['get', 'height3d'], 10],
            ['get', 'height3d'],
          ],
          'fill-extrusion-base': 0,
          'fill-extrusion-opacity': 0.72,
        },
      });

      // Distinct outline styles per state so color is never the sole indicator
      map.addLayer({
        id: 'parkpulse-zones-line-solid',
        type: 'line',
        source: ZONES_SOURCE,
        filter: ['in', ['get', 'visualKey'], ['literal', ['LIKELY_FREE', 'NO_RECENT_DATA']]],
        paint: {
          'line-color': [
            'match',
            ['get', 'visualKey'],
            'LIKELY_FREE',
            '#15803d',
            '#475569',
          ],
          'line-width': ['match', ['get', 'visualKey'], 'LIKELY_FREE', 3, 1.5],
        },
      });

      map.addLayer({
        id: 'parkpulse-zones-line-dashed',
        type: 'line',
        source: ZONES_SOURCE,
        filter: ['in', ['get', 'visualKey'], ['literal', ['MAY_BE_TIGHT', 'CLOSED']]],
        paint: {
          'line-color': ['match', ['get', 'visualKey'], 'MAY_BE_TIGHT', '#b45309', '#6b7280'],
          'line-width': ['match', ['get', 'visualKey'], 'MAY_BE_TIGHT', 3, 1.5],
          'line-dasharray': [4, 2.5],
        },
      });

      map.addLayer({
        id: 'parkpulse-zones-line-dotted',
        type: 'line',
        source: ZONES_SOURCE,
        filter: ['==', ['get', 'visualKey'], 'LIKELY_FULL'],
        paint: {
          'line-color': '#b91c1c',
          'line-width': 3,
          'line-dasharray': [1, 2],
        },
      });

      map.addLayer({
        id: 'parkpulse-zones-label',
        type: 'symbol',
        source: ZONES_SOURCE,
        layout: {
          'text-field': ['get', 'label'],
          'text-size': 12,
          'text-anchor': 'center',
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#0f172a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.75,
        },
      });

      map.addSource(ZONE_PINS_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'parkpulse-zone-pins-selected',
        type: 'circle',
        source: ZONE_PINS_SOURCE,
        filter: ['boolean', ['get', 'selected'], false],
        paint: {
          'circle-radius': 20,
          'circle-color': '#eff6ff',
          'circle-opacity': 0.95,
          'circle-stroke-color': '#1d4ed8',
          'circle-stroke-width': 3,
        },
      });

      map.addLayer({
        id: 'parkpulse-zone-pins',
        type: 'circle',
        source: ZONE_PINS_SOURCE,
        paint: {
          'circle-radius': 16,
          'circle-color': [
            'match',
            ['get', 'visualKey'],
            'LIKELY_FREE',
            '#059669',
            'MAY_BE_TIGHT',
            '#d97706',
            'LIKELY_FULL',
            '#dc2626',
            'CLOSED',
            '#475569',
            '#64748b',
          ],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });

      map.addLayer({
        id: 'parkpulse-zone-pins-count',
        type: 'symbol',
        source: ZONE_PINS_SOURCE,
        layout: {
          'text-field': ['get', 'spacesText'],
          'text-size': 11,
          'text-allow-overlap': true,
          'text-ignore-placement': true,
          'text-anchor': 'center',
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#0f172a',
          'text-halo-width': 0.35,
        },
      });

      // Individual mapped slots layer — populated ONLY for zones with mappedSlots records
      map.addSource(MAPPED_SLOTS_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'parkpulse-mapped-slots-fill',
        type: 'fill',
        source: MAPPED_SLOTS_SOURCE,
        minzoom: 16,
        paint: {
          'fill-color': '#0d9488',
          'fill-opacity': 0.35,
        },
      });
      map.addLayer({
        id: 'parkpulse-mapped-slots-line',
        type: 'line',
        source: MAPPED_SLOTS_SOURCE,
        minzoom: 16,
        paint: {
          'line-color': '#0f766e',
          'line-width': 1.5,
        },
      });
      map.addLayer({
        id: 'parkpulse-mapped-slots-label',
        type: 'symbol',
        source: MAPPED_SLOTS_SOURCE,
        minzoom: 18,
        layout: {
          'text-field': ['get', 'slotLabel'],
          'text-size': 10,
          'text-anchor': 'center',
        },
        paint: {
          'text-color': '#134e4a',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.25,
        },
      });

      map.addSource(USER_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'parkpulse-user-halo',
        type: 'circle',
        source: USER_SOURCE,
        paint: {
          'circle-radius': 16,
          'circle-color': '#2563eb',
          'circle-opacity': 0.22,
        },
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

      map.addSource(DEST_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'parkpulse-dest-dot',
        type: 'circle',
        source: DEST_SOURCE,
        paint: {
          'circle-radius': 8,
          'circle-color': '#7c3aed',
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 2.5,
        },
      });

      setMapReady(true);
      emitCenter();
    });

    map.on('moveend', emitCenter);

    map.on('mouseenter', 'parkpulse-zone-pins', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'parkpulse-zone-pins', () => {
      map.getCanvas().style.cursor = '';
    });
    map.on('mouseenter', 'parkpulse-zone-pins-selected', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'parkpulse-zone-pins-selected', () => {
      map.getCanvas().style.cursor = '';
    });

    map.on('click', (e: MapMouseEvent) => {
      const hits = map.queryRenderedFeatures(e.point, {
        layers: [
          'parkpulse-zone-pins',
          'parkpulse-zone-pins-selected',
          'parkpulse-zones-fill',
          'parkpulse-zones-3d',
        ],
      });
      if (hits.length > 0) {
        const zoneId = hits[0].properties?.zoneId;
        if (typeof zoneId === 'string') {
          onSelectZoneRef.current(zoneId);
          return;
        }
      }
      if (modeRef.current === 'near_destination') {
        onDropDestinationRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      } else if (modeRef.current === 'move_car') {
        onMoveCarRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      }
    });

    map.on('error', () => {
      if (!map.loaded()) {
        setTilesFailed(true);
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Animate user location halo subtly when reduced motion is not active
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = ((now - start) % 2000) / 2000;
      const radius = 12 + Math.sin(t * Math.PI * 2) * 5;
      if (map.getLayer('parkpulse-user-halo')) {
        map.setPaintProperty('parkpulse-user-halo', 'circle-radius', radius);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [mapReady]);

  // Smoothly toggle 2D / 3D pitch & extrusions
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (map.getLayer('parkpulse-zones-3d')) {
      map.setLayoutProperty('parkpulse-zones-3d', 'visibility', view3D ? 'visible' : 'none');
    }
    if (map.getLayer('parkpulse-3d-buildings')) {
      map.setLayoutProperty('parkpulse-3d-buildings', 'visibility', view3D ? 'visible' : 'none');
    }
    map.easeTo({
      pitch: view3D ? 52 : 0,
      bearing: view3D ? -16 : 0,
      duration: 650,
    });
  }, [mapReady, view3D]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource(ZONES_SOURCE) as GeoJSONSource | undefined;
    if (!src) return;

    src.setData({
      type: 'FeatureCollection',
      features: visibleZones.map((item) => {
        const key = zoneVisualKey(item);
        const stateText =
          key === 'NO_RECENT_DATA'
            ? 'No reports'
            : stateLabel(item.availability?.state ?? null, item.availability?.p ?? null, item.isOpen)
              .title;
        const height3d = Math.min(34, Math.max(10, Math.round(item.spaces * 0.45)));
        return {
          type: 'Feature',
          properties: {
            zoneId: item.zone.id,
            visualKey: key,
            label: `${stateText} · ${item.zone.name.slice(0, 18)}`,
            height3d,
            selected: item.zone.id === selectedZoneId,
          },
          geometry: item.zone.geometry,
        };
      }),
    });

    const pinsSrc = map.getSource(ZONE_PINS_SOURCE) as GeoJSONSource | undefined;
    if (pinsSrc) {
      pinsSrc.setData({
        type: 'FeatureCollection',
        features: visibleZones
          .filter((item) => item.isOpen)
          .map((item) => ({
            type: 'Feature' as const,
            properties: {
              zoneId: item.zone.id,
              visualKey: zoneVisualKey(item),
              selected: item.zone.id === selectedZoneId,
              spacesText:
                item.availability?.state === 'LIKELY_FULL'
                  ? '0'
                  : String(item.spaces),
              zoneName: item.zone.name,
            },
            geometry: {
              type: 'Point' as const,
              coordinates: [item.center.lng, item.center.lat],
            },
          })),
      });
    }

    const slotsSrc = map.getSource(MAPPED_SLOTS_SOURCE) as GeoJSONSource | undefined;
    if (slotsSrc) {
      slotsSrc.setData({
        type: 'FeatureCollection',
        features: visibleZones.flatMap((item) =>
          getMappedSlotsForGroup(item.zone, item.group).map((slot) => ({
            type: 'Feature' as const,
            properties: {
              slotId: slot.id,
              zoneId: slot.zoneId,
              slotLabel: slot.label,
            },
            geometry: slot.geometry,
          })),
        ),
      });
    }
  }, [mapReady, visibleZones, selectedZoneId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const userSrc = map.getSource(USER_SOURCE) as GeoJSONSource | undefined;
    const accSrc = map.getSource(ACCURACY_SOURCE) as GeoJSONSource | undefined;
    if (!userSrc || !accSrc) return;

    if (!liveFix) {
      userSrc.setData({ type: 'FeatureCollection', features: [] });
      accSrc.setData({ type: 'FeatureCollection', features: [] });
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const routeSrc = map.getSource(ROUTE_SOURCE) as GeoJSONSource | undefined;
    if (!routeSrc) return;

    if (!tripRoute) {
      routeSrc.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    routeSrc.setData({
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
    });
  }, [mapReady, tripRoute]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const destSrc = map.getSource(DEST_SOURCE) as GeoJSONSource | undefined;
    if (!destSrc) return;

    if (!destination || mode !== 'near_destination') {
      destSrc.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    destSrc.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [destination.lng, destination.lat] },
        },
      ],
    });
  }, [mapReady, destination, mode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || recenterSignal === 0) return;
    const target = flyToCenter ?? liveFix ?? NAGPUR_CENTER;
    map.flyTo({
      center: [target.lng, target.lat],
      zoom: 16,
      pitch: view3D ? 52 : 0,
      bearing: view3D ? -16 : 0,
      duration: 850,
    });
  }, [recenterSignal, flyToCenter, liveFix, view3D]);

  if (tilesFailed) {
    return (
      <div
        role="region"
        aria-label="Zone list fallback"
        className="flex h-full w-full flex-col justify-center bg-neutral-100 p-4 text-center"
      >
        <p className="text-base font-semibold text-neutral-900">
          Map tiles could not load right now.
        </p>
        <p className="mt-1 text-base text-neutral-700">
          Use the ranked parking list below to inspect zones in this area.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-label="Nagpur 3D parking map"
      className="h-full w-full"
    />
  );
}
