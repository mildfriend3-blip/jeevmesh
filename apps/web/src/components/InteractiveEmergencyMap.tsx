'use client';

import React, { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lon: number;
  label: string;
  sublabel?: string;
  kind: 'INCIDENT_CRITICAL' | 'INCIDENT_HIGH' | 'INCIDENT_NORMAL' | 'RESPONDER' | 'CITIZEN_GPS';
}

export interface MapRouteItem {
  id: string;
  from: [number, number];
  to: [number, number];
  label?: string;
  color?: string;
}

export function InteractiveEmergencyMap({
  markers,
  routes = [],
  center = [23.3441, 85.3096],
  zoom = 5,
  heightClass = 'h-80',
}: {
  markers: MapMarkerItem[];
  routes?: MapRouteItem[];
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<import('leaflet').Map | null>(null);

  useEffect(() => {
    let active = true;
    let layerGroup: import('leaflet').LayerGroup | null = null;

    async function renderMap() {
      if (!containerRef.current) return;
      const L = await import('leaflet');
      if (!active || !containerRef.current) return;

      if (!mapInstanceRef.current) {
        mapInstanceRef.current = L.map(containerRef.current, {
          center,
          zoom,
          zoomControl: true,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors · JeevMesh WGS84',
          maxZoom: 19,
        }).addTo(mapInstanceRef.current);
      }

      const map = mapInstanceRef.current;
      layerGroup = L.layerGroup().addTo(map);

      const bounds: Array<[number, number]> = [];
      for (const m of markers) {
        if (!Number.isFinite(m.lat) || !Number.isFinite(m.lon)) continue;
        bounds.push([m.lat, m.lon]);

        const color =
          m.kind === 'INCIDENT_CRITICAL'
            ? '#ef4444'
            : m.kind === 'INCIDENT_HIGH'
              ? '#f59e0b'
              : m.kind === 'RESPONDER'
                ? '#0d9488'
                : m.kind === 'CITIZEN_GPS'
                  ? '#3b82f6'
                  : '#14b8a6';

        const icon = L.divIcon({
          className: 'jm-map-pin',
          html: `<div style="width:14px;height:14px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 0 0 3px ${color}44;"></div>`,
          iconSize: [14, 14],
          iconAnchor: [7, 7],
        });

        const popupHtml = `<div style="font-family:system-ui,sans-serif;font-size:12px;color:#0f172a;">
          <strong>${m.label.replace(/</g, '&lt;')}</strong>
          ${m.sublabel ? `<div style="color:#475569;margin-top:2px;">${m.sublabel.replace(/</g, '&lt;')}</div>` : ''}
          <div style="font-family:monospace;font-size:10px;color:#0d9488;margin-top:3px;">${m.lat.toFixed(5)}, ${m.lon.toFixed(5)}</div>
        </div>`;

        L.marker([m.lat, m.lon], { icon }).bindPopup(popupHtml).addTo(layerGroup);
      }

      for (const r of routes) {
        if (
          !Number.isFinite(r.from[0]) ||
          !Number.isFinite(r.from[1]) ||
          !Number.isFinite(r.to[0]) ||
          !Number.isFinite(r.to[1])
        ) {
          continue;
        }
        bounds.push(r.from, r.to);
        const poly = L.polyline([r.from, r.to], {
          color: r.color ?? '#0d9488',
          weight: 3,
          dashArray: '6 6',
          opacity: 0.85,
        }).addTo(layerGroup);
        if (r.label) {
          poly.bindTooltip(r.label, { sticky: true });
        }
      }

      if (bounds.length === 1) {
        map.setView(bounds[0]!, 13);
      } else if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [32, 32], maxZoom: 13 });
      }
    }

    void renderMap();
    return () => {
      active = false;
      if (layerGroup && mapInstanceRef.current) {
        mapInstanceRef.current.removeLayer(layerGroup);
      }
    };
  }, [markers, routes, center[0], center[1], zoom]);

  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-xl border border-jm-border bg-jm-bg ${heightClass}`}
    />
  );
}
