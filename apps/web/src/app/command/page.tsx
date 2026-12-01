'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Compass, Navigation, PhoneCall, RefreshCw, ShieldCheck, Users, X } from 'lucide-react';
import {
  INDIA_STATES_AND_UTS,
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
  ProvenanceBadge,
  SeverityBadge,
} from '@/components/Badges';
import { IncidentTriageControls } from '@/components/IncidentTriageControls';
import {
  InteractiveEmergencyMap,
  type MapMarkerItem,
  type MapRouteItem,
} from '@/components/InteractiveEmergencyMap';

interface CommandIncident {
  id: string;
  title: string;
  severity: IncidentSeverity;
  provenance: DataProvenance;
  lifecycle_state: IncidentLifecycleState;
  alarm_verification?: AlarmVerificationState | null;
  source: string;
  state_code: string | null;
  district_code: string | null;
  erss112_status: string | null;
  erss112_reference_id: string | null;
  citizen_name: string;
  responder_name: string | null;
  responder_unit_code?: string | null;
  responder_lat?: number | null;
  responder_lon?: number | null;
  assigned_responder_id: string | null;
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

export default function CommandPortalPage() {
  const { user, token, isEffectivelyOffline, simulateOffline } = useAppContext();
  const [incidents, setIncidents] = useState<CommandIncident[]>([]);
  const [responders, setResponders] = useState<ResponderRow[]>([]);
  const [liveTracks, setLiveTracks] = useState<LiveTrackRow[]>([]);
  const [supportLocation, setSupportLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [gatewayStatus, setGatewayStatus] = useState<{
    gatewayMode: string;
    fhirStandard: string;
    liveRecordsCount: number;
    demoRecordsCount: number;
  } | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<string>('ALL');
  const [districtSearch, setDistrictSearch] = useState('');

  // Clickable District Inspector State
  const [selectedDistrictDetail, setSelectedDistrictDetail] = useState<{
    districtCode: string;
    districtName: string;
    stateName: string;
    incidents: CommandIncident[];
    responders: ResponderRow[];
  } | null>(null);
  const [loadingDistrict, setLoadingDistrict] = useState(false);

  const allDistricts = useMemo(() => getAllDistrictEntries(), []);

  const visibleDistricts = useMemo(() => {
    if (!user) return [];
    let list = allDistricts;
    if (user.jurisdictionLevel === 'NATIONAL') {
      if (stateFilter !== 'ALL') list = list.filter((d) => d.stateCode === stateFilter);
    } else if (user.jurisdictionLevel === 'STATE' && user.stateCode) {
      list = list.filter((d) => d.stateCode === user.stateCode);
    } else if (user.districtCode) {
      list = list.filter((d) => d.districtCode === user.districtCode);
    } else {
      list = [];
    }
    if (districtSearch.trim()) {
      const q = districtSearch.toLowerCase();
      list = list.filter(
        (d) => d.districtName.toLowerCase().includes(q) || d.districtCode.toLowerCase().includes(q)
      );
    }
    return stateFilter === 'ALL' && !districtSearch && user.jurisdictionLevel === 'NATIONAL'
      ? list.slice(0, 72)
      : list;
  }, [allDistricts, districtSearch, stateFilter, user]);

  const loadCommandView = useCallback(async () => {
    if (!token || isEffectivelyOffline) return;
    setError(null);
    try {
      const [incRes, respRes, locRes] = await Promise.all([
        apiRequest<{ incidents: CommandIncident[] }>('/api/v1/incidents', { token, simulateOffline }),
        apiRequest<{ responders: ResponderRow[] }>('/api/v1/responders', { token, simulateOffline }),
        apiRequest<{ locations: LiveTrackRow[] }>('/api/v1/geo/live-locations', { token, simulateOffline }),
      ]);
      setIncidents(incRes.incidents);
      setResponders(respRes.responders);
      setLiveTracks(locRes.locations);
      try {
        const gw = await apiRequest<{
          gatewayMode: string;
          fhirStandard: string;
          liveRecordsCount: number;
          demoRecordsCount: number;
        }>('/api/v1/ministry/gateway-status', { token, simulateOffline });
        setGatewayStatus(gw);
      } catch {
        // Optional
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load command dashboard');
    }
  }, [isEffectivelyOffline, simulateOffline, token]);

  async function recordDeskLiveGps() {
    if (!token) return;
    setError(null);
    setStatusNote(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Device browser Geolocation API unavailable.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        setSupportLocation(coords);
        try {
          await apiRequest('/api/v1/geo/live-location', {
            method: 'POST',
            token,
            simulateOffline,
            body: {
              latitude: coords.lat,
              longitude: coords.lon,
              accuracyMeters: Math.round(pos.coords.accuracy),
              trackKind: 'SUPPORT_UNIT',
              unitCode: user?.credentialId ?? user?.role ?? 'COMMAND',
              capturedAt: new Date().toISOString(),
            },
          });
          setStatusNote(
            `Recorded live dispatch GPS: ${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`
          );
          await loadCommandView();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to record live location');
        }
      },
      (err) => {
        setError(`GPS permission/signal error: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
    );
  }

  useEffect(() => {
    void loadCommandView();
  }, [loadCommandView]);

  async function inspectDistrict(districtCode: string, districtName: string, stateName: string) {
    if (!token) return;
    setLoadingDistrict(true);
    setError(null);
    try {
      const res = await apiRequest<{
        districtCode: string;
        incidents: CommandIncident[];
        responders: ResponderRow[];
      }>(`/api/v1/geo/district/${encodeURIComponent(districtCode)}/summary`, { token, simulateOffline });
      setSelectedDistrictDetail({
        districtCode,
        districtName,
        stateName,
        incidents: res.incidents,
        responders: res.responders,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot inspect district');
    } finally {
      setLoadingDistrict(false);
    }
  }

  async function allocateResponder(incidentId: string, responderId: string) {
    if (!token || !responderId) return;
    await apiRequest(`/api/v1/incidents/${incidentId}/status`, {
      method: 'PATCH',
      token,
      simulateOffline,
      body: { lifecycleState: 'DISPATCHED', assignedResponderId: responderId },
    });
    await loadCommandView();
  }

  async function reprioritize(incidentId: string, currentState: IncidentLifecycleState, severity: IncidentSeverity) {
    if (!token) return;
    await apiRequest(`/api/v1/incidents/${incidentId}/status`, {
      method: 'PATCH',
      token,
      simulateOffline,
      body: { lifecycleState: currentState, severity },
    });
    await loadCommandView();
  }

  async function triggerMinistrySync() {
    if (!token) return;
    setSyncNote(null);
    try {
      const res = await apiRequest<{ processedLiveRecords: number; syncStatus: string; note: string }>(
        '/api/v1/ministry/sync-now',
        { method: 'POST', token, simulateOffline }
      );
      setSyncNote(`${res.processedLiveRecords} live record(s) processed (${res.syncStatus}): ${res.note}`);
      await loadCommandView();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ministry sync failed');
    }
  }

  const { mapMarkers, mapRoutes } = useMemo(() => {
    const activeIncidents = selectedDistrictDetail ? selectedDistrictDetail.incidents : incidents;
    const activeResponders = selectedDistrictDetail ? selectedDistrictDetail.responders : responders;
    const markers: MapMarkerItem[] = [];
    const routes: MapRouteItem[] = [];
    for (const i of activeIncidents) {
      if (i.location_consent && i.location_lat !== null && i.location_lon !== null) {
        markers.push({
          id: i.id,
          lat: i.location_lat,
          lon: i.location_lon,
          label: `${i.severity}: ${i.title}`,
          sublabel: `Origin · ${i.district_code ?? ''} · ${i.lifecycle_state}`,
          kind:
            i.severity === 'CRITICAL'
              ? 'INCIDENT_CRITICAL'
              : i.severity === 'HIGH'
                ? 'INCIDENT_HIGH'
                : 'INCIDENT_NORMAL',
        });
      }
      const oLat = i.dispatch_origin_lat ?? i.responder_lat ?? null;
      const oLon = i.dispatch_origin_lon ?? i.responder_lon ?? null;
      const tLat = i.dispatch_target_lat ?? i.location_lat ?? null;
      const tLon = i.dispatch_target_lon ?? i.location_lon ?? null;
      if (i.lifecycle_state === 'DISPATCHED' && oLat !== null && oLon !== null && tLat !== null && tLon !== null) {
        routes.push({
          id: `cmd-route-${i.id}`,
          from: [oLat, oLon],
          to: [tLat, tLon],
          label: `${i.responder_unit_code ?? 'SUPPORT'} -> ${i.title}`,
          color: '#ef4444',
        });
      }
    }
    for (const r of activeResponders) {
      if (r.last_lat !== null && r.last_lon !== null) {
        markers.push({
          id: r.user_id,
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
        id: 'desk-gps',
        lat: supportLocation.lat,
        lon: supportLocation.lon,
        label: `My Command/Support GPS (${user?.credentialId ?? user?.role ?? 'DESK'})`,
        kind: 'RESPONDER',
      });
    }
    return { mapMarkers: markers, mapRoutes: routes };
  }, [incidents, responders, selectedDistrictDetail, supportLocation, user?.credentialId, user?.role]);

  const openCount = incidents.filter((i) => i.lifecycle_state !== 'RESOLVED' && i.lifecycle_state !== 'CANCELLED').length;
  const criticalCount = incidents.filter((i) => i.severity === 'CRITICAL' && i.lifecycle_state !== 'RESOLVED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Portal C · District Hospital &amp; Ministry Command</h1>
          <p className="text-xs text-jm-muted">
            Interactive OpenStreetMap/PostGIS GPS visualization and clickable 791-district command center.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!token}
            onClick={() => void recordDeskLiveGps()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-jm-brand/40 bg-jm-brand/15 px-3 py-1.5 text-xs font-semibold text-jm-brand hover:opacity-90 disabled:opacity-50"
          >
            <Navigation className="h-3.5 w-3.5" /> Record My Live GPS
          </button>
          <button
            type="button"
            onClick={() => void loadCommandView()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Sync View
          </button>
        </div>
      </div>

      {!token && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          Sign in as <strong>DISTRICT_HOSPITAL</strong>, <strong>STATE_MINISTRY</strong>, or{' '}
          <strong>CENTRAL_MINISTRY</strong> on the Home page to inspect your authorized jurisdiction.
        </div>
      )}

      {user && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-jm-brand/30 bg-jm-brand/10 px-4 py-3 text-xs">
          <div>
            <strong>Jurisdiction Clearance:</strong>{' '}
            <span className="font-mono font-bold text-jm-brand">{user.jurisdictionLevel ?? 'DISTRICT'}</span>
            {user.facilityName ? ` · ${user.facilityName}` : ''}
            {user.stateCode ? ` · State/UT: ${user.stateCode}` : ' · All 28 States & 8 UTs'}
            {user.districtCode ? ` · District: ${user.districtCode}` : ''}
          </div>
          <span className="font-mono text-[11px] text-jm-muted">
            Showing {incidents.length} authorized record(s)
          </span>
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

      {gatewayStatus && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-jm-border bg-jm-surface p-4 text-xs">
          <div className="space-y-1">
            <div className="font-bold text-jm-brand">
              Ministry of Health Live Records Bridge · {gatewayStatus.fhirStandard}
            </div>
            <div className="text-jm-muted">
              Mode: <span className="font-mono font-semibold">{gatewayStatus.gatewayMode}</span> · Live Verified:{' '}
              <strong>{gatewayStatus.liveRecordsCount}</strong> · Demo: <strong>{gatewayStatus.demoRecordsCount}</strong>
            </div>
            {syncNote && <div className="font-medium text-emerald-500">{syncNote}</div>}
          </div>
          <button
            type="button"
            onClick={() => void triggerMinistrySync()}
            className="rounded-lg bg-jm-brand px-3 py-1.5 text-xs font-semibold text-white"
          >
            Sync Live Records to Ministry Outbox
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-jm-border bg-jm-surface p-4">
          <div className="text-xs text-jm-muted">Active Incidents (In Scope)</div>
          <div className="mt-1 text-2xl font-bold">{openCount}</div>
        </div>
        <div className="rounded-xl border border-red-500/30 bg-jm-surface p-4">
          <div className="text-xs text-red-500">Critical Active</div>
          <div className="mt-1 text-2xl font-bold text-red-500">{criticalCount}</div>
        </div>
        <div className="rounded-xl border border-jm-border bg-jm-surface p-4">
          <div className="text-xs text-jm-muted">Responders / Ambulances</div>
          <div className="mt-1 text-2xl font-bold">
            {responders.filter((r) => r.available).length} / {responders.length}
          </div>
        </div>
        <div className="rounded-xl border border-jm-border bg-jm-surface p-4">
          <div className="text-xs text-jm-muted">ERSS-112 &amp; Spatial DB</div>
          <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-jm-brand">
            <PhoneCall className="h-3.5 w-3.5" />
            {isEffectivelyOffline ? 'OFFLINE / LOCAL' : 'POSTGIS + 112 READY'}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-jm-border bg-jm-surface p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Compass className="h-4 w-4 text-jm-brand" />
              Live WGS84 / PostGIS Map
            </div>
            {selectedDistrictDetail && (
              <button
                type="button"
                onClick={() => setSelectedDistrictDetail(null)}
                className="text-xs font-semibold text-jm-brand hover:underline"
              >
                Clear District Filter
              </button>
            )}
          </div>
          <InteractiveEmergencyMap markers={mapMarkers} routes={mapRoutes} heightClass="h-72" />
        </section>

        <section className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-5 lg:col-span-7">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="h-4 w-4 text-jm-brand" />
            Incident Allocation &amp; ERSS-112 Priority Matrix
          </div>

          <div className="space-y-2.5">
            {incidents.map((inc) => (
              <div
                key={inc.id}
                className="flex flex-col gap-3 rounded-xl border border-jm-border bg-jm-elevated p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SeverityBadge severity={inc.severity} />
                      <span className="text-sm font-bold">{inc.title}</span>
                      <ProvenanceBadge provenance={inc.provenance} />
                      <AlarmVerificationBadge state={inc.alarm_verification} />
                      <LifecycleBadge state={inc.lifecycle_state} />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-jm-muted">
                      <span>Citizen: {inc.citizen_name}</span>
                      <span>· {inc.state_code}/{inc.district_code}</span>
                      <span>
                        · Origin GPS:{' '}
                        {inc.location_consent && inc.location_lat !== null && inc.location_lon !== null
                          ? `${inc.location_lat.toFixed(4)}, ${inc.location_lon.toFixed(4)}`
                          : 'No consent'}
                      </span>
                      <span>
                        · Unit: {inc.responder_unit_code ? `${inc.responder_unit_code} · ` : ''}
                        {inc.responder_name ?? 'Unassigned'}
                      </span>
                      {inc.erss112_reference_id && (
                        <span className="rounded bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-500">
                          {inc.erss112_reference_id}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Priority"
                      value={inc.severity}
                      onChange={(e) =>
                        void reprioritize(inc.id, inc.lifecycle_state, e.target.value as IncidentSeverity)
                      }
                      className="rounded-lg border border-jm-border bg-jm-surface px-2 py-1 text-xs"
                    >
                      <option value="CRITICAL">CRITICAL</option>
                      <option value="HIGH">HIGH</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="LOW">LOW</option>
                    </select>

                    <select
                      aria-label="Assign Responder"
                      value={inc.assigned_responder_id ?? ''}
                      onChange={(e) => void allocateResponder(inc.id, e.target.value)}
                      className="rounded-lg border border-jm-border bg-jm-surface px-2 py-1 text-xs"
                    >
                      <option value="">Assign unit...</option>
                      {responders.map((r) => (
                        <option key={r.user_id} value={r.user_id}>
                          {r.unit_code} ({r.full_name})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <IncidentTriageControls
                  incident={inc}
                  token={token}
                  simulateOffline={simulateOffline}
                  supportLocation={supportLocation}
                  onUpdated={loadCommandView}
                  onError={setError}
                  onSuccessNote={setStatusNote}
                />
              </div>
            ))}
          </div>

          <div className="border-t border-jm-border pt-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-jm-muted">
              <Users className="h-3.5 w-3.5" /> Authorized Responder &amp; Ambulance Units
            </div>
            <div className="flex flex-wrap gap-2">
              {responders.map((r) => (
                <span
                  key={r.user_id}
                  className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1 text-xs"
                >
                  <strong>{r.unit_code}</strong> · {r.full_name} ·{' '}
                  <span className={r.available ? 'text-emerald-500' : 'text-zinc-400'}>
                    {r.available ? 'Available' : 'Busy'}
                  </span>
                </span>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Selected Clickable District Inspector */}
      {selectedDistrictDetail && (
        <section className="rounded-2xl border-2 border-jm-brand bg-jm-surface p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-jm-brand">
                Live District Status: {selectedDistrictDetail.districtName} ({selectedDistrictDetail.stateName})
              </h2>
              <div className="font-mono text-xs text-jm-muted">
                District Code: {selectedDistrictDetail.districtCode} · Hospital ID: HOSP-
                {selectedDistrictDetail.districtCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedDistrictDetail(null)}
              className="rounded-lg border border-jm-border p-1.5 text-jm-muted hover:text-jm-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {loadingDistrict ? (
            <div className="text-xs text-jm-muted">Loading district activity...</div>
          ) : selectedDistrictDetail.incidents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-jm-border p-4 text-xs text-jm-muted">
              No active SOS or emergency incidents reported in {selectedDistrictDetail.districtName}. Responders on
              duty: {selectedDistrictDetail.responders.length}.
            </div>
          ) : (
            <div className="space-y-2">
              {selectedDistrictDetail.incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-jm-border bg-jm-elevated p-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <SeverityBadge severity={inc.severity} />
                      <span className="font-bold">{inc.title}</span>
                      <ProvenanceBadge provenance={inc.provenance} />
                    </div>
                    <div className="mt-1 text-jm-muted">
                      Citizen: {inc.citizen_name} · 112 Ref: {inc.erss112_reference_id ?? 'N/A'}
                    </div>
                  </div>
                  <LifecycleBadge state={inc.lifecycle_state} />
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Clickable District Hospital Explorer */}
      {user && (
        <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Building2 className="h-4 w-4 text-jm-brand" />
              Click Any District to Inspect Live Activity ({allDistricts.length} National · 36 States/UTs)
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={districtSearch}
                onChange={(e) => setDistrictSearch(e.target.value)}
                placeholder="Search district..."
                className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1 text-xs"
              />
              {user.jurisdictionLevel === 'NATIONAL' && (
                <select
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1 text-xs"
                >
                  <option value="ALL">All 36 States &amp; UTs</option>
                  {INDIA_STATES_AND_UTS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name} ({s.districts.length})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleDistricts.map((d) => {
              const distIncidentCount = incidents.filter((i) => i.district_code === d.districtCode).length;
              const isSelected = selectedDistrictDetail?.districtCode === d.districtCode;
              return (
                <button
                  key={d.districtCode}
                  type="button"
                  onClick={() => void inspectDistrict(d.districtCode, d.districtName, d.stateName)}
                  className={`rounded-lg border px-3 py-2 text-left text-xs transition hover:border-jm-brand ${
                    isSelected
                      ? 'border-jm-brand bg-jm-brand/10'
                      : 'border-jm-border bg-jm-elevated'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold">{d.districtName}</span>
                    {distIncidentCount > 0 && (
                      <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-500">
                        {distIncidentCount} active
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-jm-muted">
                    {d.stateName} · HOSP-{d.districtCode}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {user && liveTracks.length > 0 && (
        <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
          <h2 className="mb-3 text-sm font-bold">
            Live Recorded Locations (Where Alerts Came From &amp; Where Support Responds)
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
