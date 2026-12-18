'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  type GeoJSONSource,
  MapLibreMap,
  NavigationControl,
  setWorkerUrl,
} from 'maplibre-gl';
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
    map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
    map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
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
            '#171717',
            'DRAFT',
            '#525252',
            '#a3a3a3',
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
            '#111111',
            'DRAFT',
            '#404040',
            '#737373',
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
  const modeHint =
    mode === 'polygon'
      ? 'Click corners around the parking bay, then double-click to finish.'
      : mode === 'select'
        ? 'Drag corners or midpoints to adjust the polygon shape.'
        : 'Pan and zoom the map to inspect existing Nagpur zones.';

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/70 p-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Drawing mode">
          <button
            type="button"
            onClick={() => switchMode('render')}
            aria-pressed={mode === 'render'}
            className={`min-h-10 rounded-xl px-3.5 text-xs font-bold transition ${mode === 'render'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
          >
            Pan map
          </button>
          <button
            type="button"
            onClick={() => switchMode('polygon')}
            aria-pressed={mode === 'polygon'}
            className={`min-h-10 rounded-xl px-3.5 text-xs font-bold transition ${
              mode === 'polygon'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-blue-50 hover:text-blue-700'
            }`}
          >
            Draw polygon
          </button>
          <button
            type="button"
            onClick={() => switchMode('select')}
            aria-pressed={mode === 'select'}
            className={`min-h-10 rounded-xl px-3.5 text-xs font-bold transition ${
              mode === 'select'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-indigo-50 hover:text-indigo-700'
            }`}
          >
            Edit corners
          </button>
          <button
            type="button"
            onClick={clearDrawing}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 transition hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200"
          >
            Clear
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/40 ring-1 ring-emerald-700" aria-hidden="true" />
              Verified
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-blue-500/40 ring-1 ring-blue-700" aria-hidden="true" />
              Draft
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-slate-400/40 ring-1 ring-slate-600" aria-hidden="true" />
              Suspended
            </span>
          </div>

          {validation && (
            <p
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${validation.valid
                ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                }`}
            >
              {validation.valid
                ? `Span: ${Math.round(validation.spanMetres)} m (OK)`
                : validation.reason}
            </p>
          )}
        </div>
      </div>

      <div className="relative">
        <div ref={containerRef} aria-label="Zone drawing map" className="h-80 w-full sm:h-[26rem]" />
        <div className="pointer-events-none absolute bottom-3 left-3 max-w-[85%] rounded-xl border border-slate-200/90 bg-white/92 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur-xs">
          {modeHint}
        </div>
      </div>
    </div>
  );
}
