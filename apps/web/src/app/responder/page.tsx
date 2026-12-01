'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Compass, MapPin, Navigation, Radio, RefreshCw } from 'lucide-react';
import {
  calculateArrivalEstimate,
  getAllDistrictEntries,
  type AlarmVerificationState,
  type DataProvenance,
  type IncidentLifecycleState,
  type IncidentSeverity,
} from '@jeevmesh/shared';
import { apiRequest } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';
import {
  AlarmVerificationBadge,
  LifecycleBadge,
  SeverityBadge,
} from '@/components/Badges';
import { IncidentTriageControls } from '@/components/IncidentTriageControls';
import { LiveDispatchTracker } from '@/components/LiveDispatchTracker';
import {
  InteractiveEmergencyMap,
  type MapMarkerItem,
  type MapRouteItem,
} from '@/components/InteractiveEmergencyMap';

interface ApiIncidentRow {
  id: string;
  client_event_id: string;
  title: string;
  summary: string;
  severity: IncidentSeverity;
  source: string;
  provenance: DataProvenance;
  lifecycle_state: IncidentLifecycleState;
  alarm_verification?: AlarmVerificationState | null;
  state_code: string | null;
  district_code: string | null;
  citizen_name: string;
  responder_name: string | null;
  responder_unit_code?: string | null;
  responder_lat?: number | null;
  responder_lon?: number | null;
  responder_gps_updated_at?: string | null;
  location_lat: number | null;
  location_lon: number | null;
  location_consent: boolean | number;
  dispatch_origin_lat?: number | null;
  dispatch_origin_lon?: number | null;
  dispatch_target_lat?: number | null;
  dispatch_target_lon?: number | null;
  dispatched_at?: string | null;
  created_at: string;
}

interface ResponderRow {
  user_id: string;
  full_name: string;
  unit_code: string;
  district_code: string | null;
  available: boolean | number;
  last_lat: number | null;
  last_lon: number | null;
}

const OPERATIONAL_ROLES = new Set([
  'RESPONDER',
  'AMBULANCE_OPERATOR',
  'HEALTH_WORKER',
  'DOCTOR',
  'HEALTH_CENTRE',
  'DISTRICT_HOSPITAL',
  'STATE_MINISTRY',
  'CENTRAL_MINISTRY',
  'COMMANDER',
]);

export default function ResponderPortalPage() {
  const { user, token, isEffectivelyOffline, simulateOffline } = useAppContext();
  const [incidents, setIncidents] = useState<ApiIncidentRow[]>([]);
  const [responders, setResponders] = useState<ResponderRow[]>([]);
  const [available, setAvailable] = useState(true);
  const [unitCode, setUnitCode] = useState('UNIT-FIELD');
  const [supportLocation, setSupportLocation] = useState<{ lat: number; lon: number; accuracy: number } | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const districtNames = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of getAllDistrictEntries()) {
      m.set(d.districtCode, `${d.districtName}, ${d.stateCode}`);
    }
    return m;
  }, []);

  const loadIncidents = useCallback(async () => {
    if (!token || isEffectivelyOffline) return;
    setLoading(true);
    setError(null);
    try {
      const [incRes, respRes] = await Promise.all([
        apiRequest<{ incidents: ApiIncidentRow[] }>('/api/v1/incidents', { token, simulateOffline }),
        apiRequest<{ responders: ResponderRow[] }>('/api/v1/responders', { token, simulateOffline }),
      ]);
      setIncidents(incRes.incidents);
      setResponders(respRes.responders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load emergency feed');
    } finally {
      setLoading(false);
    }
  }, [isEffectivelyOffline, simulateOffline, token]);

  useEffect(() => {
    if (user?.credentialId) setUnitCode(user.credentialId);
  }, [user?.credentialId]);

  useEffect(() => {
    void loadIncidents();
    if (!token || isEffectivelyOffline) return;
    const id = setInterval(() => void loadIncidents(), 10_000);
    return () => clearInterval(id);
  }, [isEffectivelyOffline, loadIncidents, token]);

  async function recordMyLiveGps() {
    if (!token) return;
    setError(null);
    setStatusNote(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Device browser Geolocation API unavailable.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        };
        setSupportLocation(coords);
        try {
          await apiRequest('/api/v1/geo/live-location', {
            method: 'POST',
            token,
            simulateOffline,
            body: {
              latitude: coords.lat,
              longitude: coords.lon,
              accuracyMeters: coords.accuracy,
              trackKind: 'SUPPORT_UNIT',
              unitCode,
              capturedAt: new Date().toISOString(),
            },
          });
          setStatusNote(`Your live GPS shared (${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}).`);
          await loadIncidents();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to save live GPS');
        }
      },
      (err) => setError(`GPS error: ${err.message}`),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
    );
  }

  async function toggleAvailability() {
    if (!token) return;
    const next = !available;
    setAvailable(next);
    setError(null);
    try {
      await apiRequest('/api/v1/responder/availability', {
        method: 'PUT',
        token,
        simulateOffline,
        body: {
          available: next,
          unitCode,
          latitude: supportLocation?.lat,
          longitude: supportLocation?.lon,
          accuracyMeters: supportLocation?.accuracy,
        },
      });
      await loadIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  const { mapMarkers, mapRoutes } = useMemo(() => {
    const markers: MapMarkerItem[] = [];
    const routes: MapRouteItem[] = [];

    for (const inc of incidents) {
      if (inc.location_consent && inc.location_lat !== null && inc.location_lon !== null) {
        markers.push({
          id: `inc-${inc.id}`,
          lat: inc.location_lat,
          lon: inc.location_lon,
          label: `${inc.severity}: ${inc.title}`,
          sublabel: `${districtNames.get(inc.district_code ?? '') ?? inc.district_code ?? ''}`,
          kind:
            inc.severity === 'CRITICAL'
              ? 'INCIDENT_CRITICAL'
              : inc.severity === 'HIGH'
                ? 'INCIDENT_HIGH'
                : 'INCIDENT_NORMAL',
        });
      }
      const oLat = inc.responder_lat ?? inc.dispatch_origin_lat ?? null;
      const oLon = inc.responder_lon ?? inc.dispatch_origin_lon ?? null;
      const tLat = inc.dispatch_target_lat ?? inc.location_lat ?? null;
      const tLon = inc.dispatch_target_lon ?? inc.location_lon ?? null;
      if (inc.lifecycle_state === 'DISPATCHED' && oLat !== null && oLon !== null && tLat !== null && tLon !== null) {
        const eta = calculateArrivalEstimate({
          teamLat: oLat,
          teamLon: oLon,
          alertLat: tLat,
          alertLon: tLon,
          dispatchedAt: inc.dispatched_at,
        });
        routes.push({
          id: `route-${inc.id}`,
          from: [oLat, oLon],
          to: [tLat, tLon],
          label: `${inc.responder_unit_code ?? 'Support'} -> ${inc.title}${eta ? ` (${eta.roadKm} km · ~${eta.remainingMinutes} min)` : ''}`,
          color: '#ef4444',
        });
      }
    }

    for (const r of responders) {
      if (r.last_lat !== null && r.last_lon !== null) {
        markers.push({
          id: `resp-${r.user_id}`,
          lat: r.last_lat,
          lon: r.last_lon,
          label: `${r.unit_code} (${r.district_code ?? ''})`,
          sublabel: r.full_name,
          kind: 'RESPONDER',
        });
      }
    }

    if (supportLocation) {
      markers.push({
        id: 'self-gps',
        lat: supportLocation.lat,
        lon: supportLocation.lon,
        label: `Your Position (${unitCode})`,
        kind: 'RESPONDER',
      });
    }

    return { mapMarkers: markers, mapRoutes: routes };
  }, [districtNames, incidents, responders, supportLocation, unitCode]);

  const canOperate = Boolean(user && OPERATIONAL_ROLES.has(user.role));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Responder Mesh</h1>
          <p className="text-xs text-jm-muted">
            Check incoming alerts in your jurisdiction, share your live location, and send local support immediately.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void recordMyLiveGps()}
            disabled={!token || !canOperate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-jm-brand/40 bg-jm-brand/10 px-3 py-1.5 text-xs font-semibold text-jm-brand hover:opacity-90 disabled:opacity-50"
          >
            <Navigation className="h-3.5 w-3.5" /> Share My Live GPS
          </button>
          <button
            type="button"
            onClick={() => void toggleAvailability()}
            disabled={!token || !canOperate}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
              available
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : 'border-zinc-500/40 bg-zinc-500/15 text-jm-muted'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {available ? 'On Duty' : 'Standby'}
          </button>
          <button
            type="button"
            onClick={() => void loadIncidents()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {!token && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          Please sign in on the Overview page to view emergencies in your city/district.
        </div>
      )}

      {statusNote && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-600 dark:text-emerald-300">
          {statusNote}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-500">
          {error}
        </div>
      )}

      {token && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-jm-border bg-jm-surface p-4 lg:col-span-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold">
              <Compass className="h-4 w-4 text-jm-brand" />
              Live Alert &amp; Support Map
            </div>
            <InteractiveEmergencyMap markers={mapMarkers} routes={mapRoutes} heightClass="h-80" />
          </section>

          <section className="space-y-3 lg:col-span-7">
            {incidents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-jm-border p-8 text-center text-xs text-jm-muted">
                No active emergencies in your jurisdiction.
              </div>
            ) : (
              incidents.map((inc) => {
                const cleanTitle = inc.title.replace(/^\[DEMO\]\s*/i, '');
                const placeLabel =
                  districtNames.get(inc.district_code ?? '') ?? inc.district_code ?? 'India';
                return (
                  <div
                    key={inc.id}
                    className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <SeverityBadge severity={inc.severity} />
                          <h2 className="text-sm font-bold">{cleanTitle}</h2>
                        </div>
                        <p className="mt-1 text-xs text-jm-muted">{inc.summary}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-jm-muted">
                          <span className="font-medium text-jm-text">{placeLabel}</span>
                          <span>Caller: {inc.citizen_name}</span>
                          {inc.location_consent && inc.location_lat !== null && inc.location_lon !== null && (
                            <span className="inline-flex items-center gap-1 font-mono text-jm-brand">
                              <MapPin className="h-3 w-3" />
                              {inc.location_lat.toFixed(4)}, {inc.location_lon.toFixed(4)}
                            </span>
                          )}
                          {inc.responder_name && (
                            <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                              Team: {inc.responder_name}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <AlarmVerificationBadge state={inc.alarm_verification} />
                        <LifecycleBadge state={inc.lifecycle_state} />
                      </div>
                    </div>

                    <LiveDispatchTracker
                      lifecycleState={inc.lifecycle_state}
                      responderName={inc.responder_name}
                      responderUnitCode={inc.responder_unit_code}
                      teamLat={inc.responder_lat ?? inc.dispatch_origin_lat}
                      teamLon={inc.responder_lon ?? inc.dispatch_origin_lon}
                      teamGpsUpdatedAt={inc.responder_gps_updated_at}
                      alertLat={inc.location_lat}
                      alertLon={inc.location_lon}
                      dispatchedAt={inc.dispatched_at}
                    />

                    <IncidentTriageControls
                      incident={inc}
                      token={token}
                      simulateOffline={simulateOffline}
                      supportLocation={supportLocation}
                      onUpdated={loadIncidents}
                      onError={setError}
                      onSuccessNote={setStatusNote}
                    />
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}
    </div>
  );
}
