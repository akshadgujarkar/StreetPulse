'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  type GeoJSONSource,
  MapLibreMap,
  type MapMouseEvent,
} from 'maplibre-gl';
import type { LiveFix } from '@/hooks/useLocation';
import { encodeGeohash6 } from '@/lib/geo/geohash';
import { DEFAULT_ZOOM, MAP_STYLE_URL, NAGPUR_CENTER } from '@/lib/map/config';
import { stateLabel } from '@/lib/zones/filterAndRank';
import type { LatLng, RankedZone } from '@/lib/zones/types';

interface ParkingMapProps {
  visibleZones: RankedZone[];
  liveFix: LiveFix | null;
  destination: LatLng | null;
  mode: 'near_me' | 'near_destination';
  selectedZoneId: string | null;
  recenterSignal: number;
  onSelectZone: (zoneId: string) => void;
  onDropDestination: (coords: LatLng) => void;
  onCenterCellChange: (cell: string, center: LatLng) => void;
}

const ZONES_SOURCE = 'parkpulse-zones';
const USER_SOURCE = 'parkpulse-user';
const ACCURACY_SOURCE = 'parkpulse-accuracy';
const DEST_SOURCE = 'parkpulse-destination';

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
  onSelectZone,
  onDropDestination,
  onCenterCellChange,
}: ParkingMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);
  const lastCellRef = useRef<string | null>(null);
  const modeRef = useRef(mode);
  const onSelectZoneRef = useRef(onSelectZone);
  const onDropDestinationRef = useRef(onDropDestination);
  const onCenterCellChangeRef = useRef(onCenterCellChange);

  useEffect(() => {
    modeRef.current = mode;
    onSelectZoneRef.current = onSelectZone;
    onDropDestinationRef.current = onDropDestination;
    onCenterCellChangeRef.current = onCenterCellChange;
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: [NAGPUR_CENTER.lng, NAGPUR_CENTER.lat],
      zoom: DEFAULT_ZOOM,
      attributionControl: false,
    });

    map.addControl(new AttributionControl({ compact: false }), 'bottom-left');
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
          'fill-opacity': ['case', ['boolean', ['get', 'selected'], false], 0.45, 0.25],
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
          'text-halo-width': 1.5,
        },
      });

      map.addSource(USER_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'parkpulse-user-dot',
        type: 'circle',
        source: USER_SOURCE,
        paint: {
          'circle-radius': 7,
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

    map.on('click', (e: MapMouseEvent) => {
      const hits = map.queryRenderedFeatures(e.point, { layers: ['parkpulse-zones-fill'] });
      if (hits.length > 0) {
        const zoneId = hits[0].properties?.zoneId;
        if (typeof zoneId === 'string') {
          onSelectZoneRef.current(zoneId);
          return;
        }
      }
      if (modeRef.current === 'near_destination') {
        onDropDestinationRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      }
    });

    map.on('error', () => {
      // Only treat style/tile failure before initial load as a map failure fallback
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource(ZONES_SOURCE) as GeoJSONSource | undefined;
    if (!src) return;

    src.setData({
      type: 'FeatureCollection',
      features: visibleZones.map((item) => {
        const key = zoneVisualKey(item);
        const label =
          key === 'NO_RECENT_DATA'
            ? 'No reports'
            : stateLabel(item.availability?.state ?? null, item.availability?.p ?? null, item.isOpen)
                .title;
        return {
          type: 'Feature',
          properties: {
            zoneId: item.zone.id,
            visualKey: key,
            label,
            selected: item.zone.id === selectedZoneId,
          },
          geometry: item.zone.geometry,
        };
      }),
    });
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
    const target = liveFix ?? NAGPUR_CENTER;
    map.flyTo({ center: [target.lng, target.lat], zoom: DEFAULT_ZOOM, duration: 500 });
  }, [recenterSignal, liveFix]);

  if (tilesFailed) {
    return (
      <div
        role="region"
        aria-label="Zone list fallback"
        className="flex h-full w-full flex-col justify-center bg-slate-100 p-4 text-center"
      >
        <p className="text-base font-semibold text-slate-900">
          Map tiles could not load right now.
        </p>
        <p className="mt-1 text-base text-slate-700">
          Use the ranked parking list below to inspect zones in this area.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      aria-label="Nagpur parking map"
      className="h-full w-full"
    />
  );
}
