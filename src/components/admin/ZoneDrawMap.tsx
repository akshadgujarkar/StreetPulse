'use client';

import { useEffect, useRef, useState } from 'react';
import { AttributionControl, type GeoJSONSource, MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import {
  TerraDraw,
  TerraDrawPolygonMode,
  TerraDrawRenderMode,
  TerraDrawSelectMode,
} from 'terra-draw';
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter';
import { validateZonePolygon } from '@/lib/admin/zones';
import { MAP_STYLE_URL, NAGPUR_CENTER } from '@/lib/map/config';
import type { GeoJsonPolygon } from '@/lib/zones/types';

export interface ExistingZoneFeature {
  id: string;
  name: string;
  legalStatus: 'DRAFT' | 'VERIFIED' | 'SUSPENDED';
  geometry: GeoJsonPolygon;
}

interface ZoneDrawMapProps {
  existingZones: ExistingZoneFeature[];
  selectedPolygon: GeoJsonPolygon | null;
  onPolygonChange: (polygon: GeoJsonPolygon | null) => void;
}

type DrawMode = 'render' | 'polygon' | 'select';

const EXISTING_SOURCE = 'admin-existing-zones';

export function ZoneDrawMap({
  existingZones,
  selectedPolygon,
  onPolygonChange,
}: ZoneDrawMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const drawRef = useRef<TerraDraw | null>(null);
  const onPolygonChangeRef = useRef(onPolygonChange);
  const [mapReady, setMapReady] = useState(false);
  const [mode, setMode] = useState<DrawMode>('render');

  useEffect(() => {
    onPolygonChangeRef.current = onPolygonChange;
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new MapLibreMap({
      container: containerRef.current,
      style: MAP_STYLE_URL,
      center: [NAGPUR_CENTER.lng, NAGPUR_CENTER.lat],
      zoom: 16,
      attributionControl: false,
    });
    map.addControl(new AttributionControl({ compact: false }), 'bottom-left');
    mapRef.current = map;

    map.on('load', () => {
      map.addSource(EXISTING_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'admin-existing-fill',
        type: 'fill',
        source: EXISTING_SOURCE,
        paint: {
          'fill-color': [
            'match',
            ['get', 'legalStatus'],
            'VERIFIED',
            '#22c55e',
            'DRAFT',
            '#3b82f6',
            '#9ca3af',
          ],
          'fill-opacity': 0.22,
        },
      });

      map.addLayer({
        id: 'admin-existing-line',
        type: 'line',
        source: EXISTING_SOURCE,
        paint: {
          'line-color': [
            'match',
            ['get', 'legalStatus'],
            'VERIFIED',
            '#15803d',
            'DRAFT',
            '#1d4ed8',
            '#6b7280',
          ],
          'line-width': 2,
        },
      });

      const draw = new TerraDraw({
        adapter: new TerraDrawMapLibreGLAdapter({ map }),
        modes: [
          new TerraDrawRenderMode({ modeName: 'render', styles: {} }),
          new TerraDrawPolygonMode(),
          new TerraDrawSelectMode({
            flags: {
              polygon: {
                feature: {
                  draggable: true,
                  coordinates: {
                    draggable: true,
                    midpoints: true,
                    deletable: true,
                  },
                },
              },
            },
          }),
        ],
      });

      draw.start();
      draw.setMode('render');
      draw.on('change', () => {
        const snapshot = draw.getSnapshot();
        const polygons = snapshot.filter((f) => f.geometry.type === 'Polygon');
        const latest = polygons[polygons.length - 1];
        if (!latest) {
          onPolygonChangeRef.current(null);
          return;
        }
        // Keep only the latest drawn polygon in the editor
        if (polygons.length > 1) {
          const toRemove = polygons
            .slice(0, -1)
            .map((p) => p.id)
            .filter((id): id is string | number => id !== undefined);
          if (toRemove.length > 0) {
            draw.removeFeatures(toRemove);
          }
        }
        onPolygonChangeRef.current(latest.geometry as GeoJsonPolygon);
      });

      drawRef.current = draw;
      setMapReady(true);
    });

    return () => {
      drawRef.current?.stop();
      drawRef.current = null;
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource(EXISTING_SOURCE) as GeoJSONSource | undefined;
    if (!src) return;

    src.setData({
      type: 'FeatureCollection',
      features: existingZones.map((z) => ({
        type: 'Feature',
        properties: { id: z.id, name: z.name, legalStatus: z.legalStatus },
        geometry: z.geometry,
      })),
    });
  }, [existingZones, mapReady]);

  const switchMode = (next: DrawMode) => {
    setMode(next);
    drawRef.current?.setMode(next);
  };

  const clearDrawing = () => {
    drawRef.current?.clear();
    onPolygonChange(null);
  };

  const validation = selectedPolygon ? validateZonePolygon(selectedPolygon) : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-2.5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Drawing mode">
          <button
            type="button"
            onClick={() => switchMode('render')}
            aria-pressed={mode === 'render'}
            className={`min-h-12 rounded-xl px-3.5 text-sm font-semibold ${
              mode === 'render'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-300 bg-slate-50 text-slate-900'
            }`}
          >
            Pan map
          </button>
          <button
            type="button"
            onClick={() => switchMode('polygon')}
            aria-pressed={mode === 'polygon'}
            className={`min-h-12 rounded-xl px-3.5 text-sm font-semibold ${
              mode === 'polygon'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-300 bg-slate-50 text-slate-900'
            }`}
          >
            Draw polygon
          </button>
          <button
            type="button"
            onClick={() => switchMode('select')}
            aria-pressed={mode === 'select'}
            className={`min-h-12 rounded-xl px-3.5 text-sm font-semibold ${
              mode === 'select'
                ? 'bg-blue-700 text-white'
                : 'border border-slate-300 bg-slate-50 text-slate-900'
            }`}
          >
            Edit corners
          </button>
          <button
            type="button"
            onClick={clearDrawing}
            className="min-h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-800"
          >
            Clear
          </button>
        </div>

        {validation && (
          <p
            className={`text-sm font-semibold ${
              validation.valid ? 'text-emerald-800' : 'text-rose-700'
            }`}
          >
            {validation.valid
              ? `Span: ${Math.round(validation.spanMetres)} m (OK)`
              : validation.reason}
          </p>
        )}
      </div>

      <div ref={containerRef} aria-label="Zone drawing map" className="h-72 w-full sm:h-96" />
    </div>
  );
}
