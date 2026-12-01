'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Compass, MapPin, Navigation, Radio, RefreshCw } from 'lucide-react';
import type {
  AlarmVerificationState,
  DataProvenance,
  IncidentLifecycleState,
  IncidentSeverity,
} from '@jeevmesh/shared';
import { apiRequest } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';
import {
  AlarmVerificationBadge,
  LifecycleBadge,
  ProvenanceBadge,
  SeverityBadge,
} from '@/components/Badges';
import {
  IncidentTriageControls,
} from '@/components/IncidentTriageControls';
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
  delivery_state: string;
  state_code: string | null;
  district_code: string | null;
  erss112_status: string | null;
  erss112_reference_id: string | null;
  citizen_name: string;
  responder_name: string | null;
  responder_unit_code?: string | null;
  responder_lat?: number | null;
  responder_lon?: number | null;
  location_lat: number | null;
  location_lon: number | null;
  location_consent: boolean | number;
  dispatch_origin_lat?: number | null;
  dispatch_origin_lon?: number | null;
  dispatch_target_lat?: number | null;
  dispatch_target_lon?: number | null;
  created_at: string;
}

interface ResponderRow {
  user_id: string;
  full_name: string;
  unit_code: string;
  available: boolean | number;
  last_lat: number | null;
  last_lon: number | null;
}

interface LiveTrackRow {
  id: string;
  full_name: string;
  user_role: string;
  track_kind: string;
  unit_code: string | null;
  district_code: string | null;
  latitude: number;
  longitude: number;
  captured_at: string;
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
  const [liveTracks, setLiveTracks] = useState<LiveTrackRow[]>([]);
  const [available, setAvailable] = useState(true);
  const [unitCode, setUnitCode] = useState('UNIT-R14');
  const [supportLocation, setSupportLocation] = useState<{ lat: number; lon: number; accuracy: number } | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadIncidents = useCallback(async () => {
    if (!token || isEffectivelyOffline) return;
    setLoading(true);
    setError(null);
    try {
      const [incRes, respRes, locRes] = await Promise.all([
        apiRequest<{ incidents: ApiIncidentRow[] }>('/api/v1/incidents', { token, simulateOffline }),
        apiRequest<{ responders: ResponderRow[] }>('/api/v1/responders', { token, simulateOffline }),
        apiRequest<{ locations: LiveTrackRow[] }>('/api/v1/geo/live-locations', { token, simulateOffline }),
      ]);
      setIncidents(incRes.incidents);
      setResponders(respRes.responders);
      setLiveTracks(locRes.locations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load responder feed');
    } finally {
      setLoading(false);
    }
  }, [isEffectivelyOffline, simulateOffline, token]);

  useEffect(() => {
    if (user?.credentialId) {
      setUnitCode(user.credentialId);
    }
  }, [user?.credentialId]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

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
          setStatusNote(
            `Live support GPS recorded for ${unitCode}: ${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)} (±${coords.accuracy}m)`
          );
          await loadIncidents();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to record live support GPS');
        }
      },
      (err) => {
        setError(`GPS permission/signal error: ${err.message}`);
      },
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
      setError(err instanceof Error ? err.message : 'Failed to update availability');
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
          sublabel: `Origin · ${inc.district_code ?? ''} · ${inc.lifecycle_state}`,
          kind:
            inc.severity === 'CRITICAL'
              ? 'INCIDENT_CRITICAL'
              : inc.severity === 'HIGH'
                ? 'INCIDENT_HIGH'
                : 'INCIDENT_NORMAL',
        });
      }

      const oLat = inc.dispatch_origin_lat ?? inc.responder_lat ?? null;
      const oLon = inc.dispatch_origin_lon ?? inc.responder_lon ?? null;
      const tLat = inc.dispatch_target_lat ?? inc.location_lat ?? null;
      const tLon = inc.dispatch_target_lon ?? inc.location_lon ?? null;
      if (
        inc.lifecycle_state === 'DISPATCHED' &&
        oLat !== null &&
        oLon !== null &&
        tLat !== null &&
        tLon !== null
      ) {
        routes.push({
          id: `route-${inc.id}`,
          from: [oLat, oLon],
          to: [tLat, tLon],
          label: `${inc.responder_unit_code ?? 'SUPPORT'} -> ${inc.title}`,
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
          label: `${r.unit_code} (${r.available ? 'Available' : 'Busy'})`,
          sublabel: `Support · ${r.full_name}`,
          kind: 'RESPONDER',
        });
      }
    }

    if (supportLocation) {
      markers.push({
        id: 'self-gps',
        lat: supportLocation.lat,
        lon: supportLocation.lon,
        label: `Your Support Location (${unitCode})`,
        sublabel: 'Live GPS recorded',
        kind: 'RESPONDER',
      });
    }

    return { mapMarkers: markers, mapRoutes: routes };
  }, [incidents, responders, supportLocation, unitCode]);

  const canOperate = Boolean(user && OPERATIONAL_ROLES.has(user.role));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Portal B · Responder &amp; Dispatch Mesh</h1>
          <p className="text-xs text-jm-muted">
            Verify true vs. false alarms, record live origin &amp; support GPS coordinates, and deploy immediate support across District, State, and Central logins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            value={unitCode}
            onChange={(e) => setUnitCode(e.target.value)}
            aria-label="Unit Code"
            className="w-36 rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 font-mono text-xs"
          />
          <button
            type="button"
            onClick={() => void recordMyLiveGps()}
            disabled={!token || !canOperate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-jm-brand/40 bg-jm-brand/15 px-3 py-1.5 text-xs font-semibold text-jm-brand hover:opacity-90 disabled:opacity-50"
          >
            <Navigation className="h-3.5 w-3.5" /> Record Support GPS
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
            {available ? 'Unit Available' : 'Unit Standby'}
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
          Sign in as <strong>DISTRICT_HOSPITAL</strong>, <strong>STATE_MINISTRY</strong>,{' '}
          <strong>CENTRAL_MINISTRY</strong>, <strong>DOCTOR</strong>, <strong>HEALTH_WORKER</strong>,{' '}
          <strong>AMBULANCE_OPERATOR</strong>, or <strong>HEALTH_CENTRE</strong> on Overview to verify alarms and deploy immediate support.
        </div>
      )}

      {user && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-jm-brand/30 bg-jm-brand/10 px-4 py-2.5 text-xs">
          <div>
            <strong>Authorized Scope:</strong> {user.jurisdictionLevel ?? 'DISTRICT'} ·{' '}
            {user.stateCode ? `State ${user.stateCode}` : 'All India'}
            {user.districtCode ? ` · District ${user.districtCode}` : ''}
            {user.credentialId ? ` · Credential: ${user.credentialId}` : ''}
          </div>
          {supportLocation && (
            <span className="font-mono text-[11px] font-semibold text-jm-brand">
              My Support GPS: {supportLocation.lat.toFixed(5)}, {supportLocation.lon.toFixed(5)}
            </span>
          )}
        </div>
      )}

      {statusNote && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs font-medium text-emerald-600 dark:text-emerald-300">
          {statusNote}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-500">
          {error}
        </div>
      )}

      {token && (
        <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Compass className="h-4 w-4 text-jm-brand" />
              Live Alert Origins &amp; Support Response Map (WGS84 / PostGIS)
            </div>
            <div className="text-[11px] text-jm-muted">
              Red/Amber = Alert Origin · Teal = Support Unit GPS · Dashed Line = Active Dispatch Route
            </div>
          </div>
          <InteractiveEmergencyMap markers={mapMarkers} routes={mapRoutes} heightClass="h-72" />
        </section>
      )}

      <div className="space-y-3">
        {incidents.length === 0 && !error && token && (
          <div className="rounded-2xl border border-dashed border-jm-border p-8 text-center text-xs text-jm-muted">
            No incidents currently assigned or queued in this sector.
          </div>
        )}

        {incidents.map((inc) => (
          <div
            key={inc.id}
            className="flex flex-col justify-between gap-4 rounded-2xl border border-jm-border bg-jm-surface p-5 lg:flex-row lg:items-center"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={inc.severity} />
                <span className="text-base font-bold">{inc.title}</span>
                <ProvenanceBadge provenance={inc.provenance} />
                <AlarmVerificationBadge state={inc.alarm_verification} />
                <LifecycleBadge state={inc.lifecycle_state} />
              </div>
              <p className="text-xs text-jm-muted">{inc.summary}</p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-jm-muted">
                <span>Citizen: {inc.citizen_name}</span>
                <span>Source: {inc.source}</span>
                {inc.district_code && (
                  <span className="font-mono">
                    {inc.state_code}/{inc.district_code}
                  </span>
                )}
                {inc.erss112_reference_id && (
                  <span className="rounded bg-red-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-red-500">
                    112: {inc.erss112_reference_id}
                  </span>
                )}
                {inc.location_consent && inc.location_lat !== null && inc.location_lon !== null ? (
                  <span className="inline-flex items-center gap-1 font-mono text-jm-brand">
                    <MapPin className="h-3 w-3" />
                    Alert Origin: {inc.location_lat.toFixed(5)}, {inc.location_lon.toFixed(5)}
                  </span>
                ) : (
                  <span>Location withheld (no consent)</span>
                )}
                {inc.responder_name && (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-300">
                    Support: {inc.responder_unit_code ? `${inc.responder_unit_code} · ` : ''}
                    {inc.responder_name}
                    {inc.dispatch_origin_lat !== null &&
                      inc.dispatch_origin_lat !== undefined &&
                      inc.dispatch_origin_lon !== null &&
                      inc.dispatch_origin_lon !== undefined &&
                      ` (from ${inc.dispatch_origin_lat.toFixed(4)}, ${inc.dispatch_origin_lon.toFixed(4)})`}
                  </span>
                )}
              </div>
            </div>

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
        ))}
      </div>

      {token && liveTracks.length > 0 && (
        <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
          <h2 className="mb-3 text-sm font-bold">
            Recorded Live GPS Coordinates Log (Alert Origins &amp; Support Responders)
          </h2>
          <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
            {liveTracks.slice(0, 12).map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-jm-border bg-jm-elevated px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold text-jm-brand">{t.track_kind}</span>
                  <span className="font-mono text-[10px] text-jm-muted">
                    {new Date(t.captured_at).toLocaleTimeString()}
                  </span>
                </div>
                <div className="mt-0.5 font-semibold">
                  {t.full_name} {t.unit_code ? `(${t.unit_code})` : ''}
                </div>
                <div className="font-mono text-[11px] text-jm-muted">
                  {t.latitude.toFixed(5)}, {t.longitude.toFixed(5)} · {t.district_code ?? t.user_role}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
