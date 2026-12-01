'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Compass,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  INDIA_STATES_AND_UTS,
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
  erss112_reference_id: string | null;
  citizen_name: string;
  responder_name: string | null;
  responder_unit_code?: string | null;
  responder_lat?: number | null;
  responder_lon?: number | null;
  responder_gps_updated_at?: string | null;
  assigned_responder_id: string | null;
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
  role: string;
  district_code: string | null;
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

type CommandTab = 'DISPATCH' | 'DISTRICTS' | 'GPS_MINISTRY';

export default function CommandPortalPage() {
  const { user, token, isEffectivelyOffline, simulateOffline } = useAppContext();
  const [activeTab, setActiveTab] = useState<CommandTab>('DISPATCH');
  const [incidents, setIncidents] = useState<CommandIncident[]>([]);
  const [responders, setResponders] = useState<ResponderRow[]>([]);
  const [liveTracks, setLiveTracks] = useState<LiveTrackRow[]>([]);
  const [gatewayStatus, setGatewayStatus] = useState<{
    gatewayMode: string;
    fhirStandard: string;
    liveRecordsCount: number;
    demoRecordsCount: number;
  } | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [supportLocation, setSupportLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<string>('ALL');
  const [districtSearch, setDistrictSearch] = useState('');
  const [selectedTeamByIncident, setSelectedTeamByIncident] = useState<Record<string, string>>({});

  const [selectedDistrictDetail, setSelectedDistrictDetail] = useState<{
    districtCode: string;
    districtName: string;
    stateName: string;
    incidents: CommandIncident[];
    responders: ResponderRow[];
  } | null>(null);
  const [loadingDistrict, setLoadingDistrict] = useState(false);

  const allDistricts = useMemo(() => getAllDistrictEntries(), []);
  const districtNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of allDistricts) {
      m.set(d.districtCode, `${d.districtName}, ${d.stateCode}`);
    }
    return m;
  }, [allDistricts]);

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
      ? list.slice(0, 48)
      : list;
  }, [allDistricts, districtSearch, stateFilter, user]);

  const filteredIncidents = useMemo(() => {
    if (selectedDistrictDetail) return selectedDistrictDetail.incidents;
    if (stateFilter !== 'ALL') return incidents.filter((i) => i.state_code === stateFilter);
    return incidents;
  }, [incidents, selectedDistrictDetail, stateFilter]);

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

  useEffect(() => {
    void loadCommandView();
    if (!token || isEffectivelyOffline) return;
    const id = setInterval(() => void loadCommandView(), 10_000);
    return () => clearInterval(id);
  }, [isEffectivelyOffline, loadCommandView, token]);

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
          setStatusNote(`Your live location saved: ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}`);
          await loadCommandView();
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to save live location');
        }
      },
      (err) => setError(`GPS error: ${err.message}`),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
    );
  }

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

  async function allocateLocalTeam(incident: CommandIncident, responderId: string) {
    if (!token || !responderId) return;
    setError(null);
    try {
      const res = await apiRequest<{
        assignedUnitCode: string;
        assignedResponderName: string;
        distanceKm: number | null;
        roadDistanceKm?: number | null;
        etaMinutes?: number | null;
        dispatchOrigin?: { lat: number; lon: number } | null;
      }>(`/api/v1/incidents/${incident.id}/dispatch-support`, {
        method: 'POST',
        token,
        simulateOffline,
        body: {
          responderId,
          supportOriginLat: supportLocation?.lat,
          supportOriginLon: supportLocation?.lon,
        },
      });
      const etaText =
        res.etaMinutes !== null && res.etaMinutes !== undefined
          ? ` · ${res.roadDistanceKm ?? res.distanceKm} km · Est. ${res.etaMinutes} min to reach`
          : '';
      const originText = res.dispatchOrigin
        ? ` (Live GPS: ${res.dispatchOrigin.lat.toFixed(4)}, ${res.dispatchOrigin.lon.toFixed(4)})`
        : '';
      setStatusNote(
        `Dispatched ${res.assignedResponderName} (${res.assignedUnitCode})${originText}${etaText}.`
      );
      await loadCommandView();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to assign support team');
    }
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
    const activeResponders = selectedDistrictDetail ? selectedDistrictDetail.responders : responders;
    const markers: MapMarkerItem[] = [];
    const routes: MapRouteItem[] = [];
    for (const i of filteredIncidents) {
      if (i.location_consent && i.location_lat !== null && i.location_lon !== null) {
        markers.push({
          id: i.id,
          lat: i.location_lat,
          lon: i.location_lon,
          label: `${i.severity}: ${i.title}`,
          sublabel: `${districtNameMap.get(i.district_code ?? '') ?? i.district_code ?? ''} · ${i.lifecycle_state}`,
          kind:
            i.severity === 'CRITICAL'
              ? 'INCIDENT_CRITICAL'
              : i.severity === 'HIGH'
                ? 'INCIDENT_HIGH'
                : 'INCIDENT_NORMAL',
        });
      }
      const oLat = i.responder_lat ?? i.dispatch_origin_lat ?? null;
      const oLon = i.responder_lon ?? i.dispatch_origin_lon ?? null;
      const tLat = i.dispatch_target_lat ?? i.location_lat ?? null;
      const tLon = i.dispatch_target_lon ?? i.location_lon ?? null;
      if (i.lifecycle_state === 'DISPATCHED' && oLat !== null && oLon !== null && tLat !== null && tLon !== null) {
        const eta = calculateArrivalEstimate({
          teamLat: oLat,
          teamLon: oLon,
          alertLat: tLat,
          alertLon: tLon,
          dispatchedAt: i.dispatched_at,
        });
        routes.push({
          id: `cmd-route-${i.id}`,
          from: [oLat, oLon],
          to: [tLat, tLon],
          label: `${i.responder_unit_code ?? 'Team'} -> ${i.title}${eta ? ` (${eta.roadKm} km · ~${eta.remainingMinutes} min)` : ''}`,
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
          label: `${r.unit_code} (${r.district_code ?? ''})`,
          sublabel: r.full_name,
          kind: 'RESPONDER',
        });
      }
    }
    if (supportLocation) {
      markers.push({
        id: 'desk-gps',
        lat: supportLocation.lat,
        lon: supportLocation.lon,
        label: `Your Desk Location`,
        kind: 'RESPONDER',
      });
    }
    return { mapMarkers: markers, mapRoutes: routes };
  }, [districtNameMap, filteredIncidents, responders, selectedDistrictDetail, supportLocation]);

  const openCount = incidents.filter((i) => i.lifecycle_state !== 'RESOLVED' && i.lifecycle_state !== 'CANCELLED').length;
  const criticalCount = incidents.filter((i) => i.severity === 'CRITICAL' && i.lifecycle_state !== 'RESOLVED' && i.lifecycle_state !== 'CANCELLED').length;

  return (
    <div className="space-y-5">
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Emergency Command</h1>
          <p className="text-xs text-jm-muted">
            Verify alerts, send the exact city or district support team, and track live GPS locations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!token}
            onClick={() => void recordDeskLiveGps()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-jm-brand/40 bg-jm-brand/10 px-3 py-1.5 text-xs font-semibold text-jm-brand hover:opacity-90 disabled:opacity-50"
          >
            <Navigation className="h-3.5 w-3.5" /> Share My Live GPS
          </button>
          <button
            type="button"
            onClick={() => void loadCommandView()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      </div>

      {!token && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          Please sign in on the Overview page with your <strong>District Hospital</strong>,{' '}
          <strong>State Ministry</strong>, or <strong>Central Ministry</strong> credentials.
        </div>
      )}

      {user && (
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-jm-border bg-jm-surface px-4 py-3">
            <div className="text-[11px] text-jm-muted">Your Access Scope</div>
            <div className="mt-0.5 text-sm font-bold text-jm-brand">
              {user.jurisdictionLevel === 'NATIONAL'
                ? 'All India (Central)'
                : user.jurisdictionLevel === 'STATE'
                  ? `State: ${user.stateCode}`
                  : `District: ${user.districtCode}`}
            </div>
          </div>
          <div className="rounded-xl border border-jm-border bg-jm-surface px-4 py-3">
            <div className="text-[11px] text-jm-muted">Active Emergencies</div>
            <div className="mt-0.5 text-xl font-bold">{openCount}</div>
          </div>
          <div className="rounded-xl border border-red-500/30 bg-jm-surface px-4 py-3">
            <div className="text-[11px] text-red-500">Critical Open</div>
            <div className="mt-0.5 text-xl font-bold text-red-500">{criticalCount}</div>
          </div>
          <div className="rounded-xl border border-jm-border bg-jm-surface px-4 py-3">
            <div className="text-[11px] text-jm-muted">Local Support Units Ready</div>
            <div className="mt-0.5 text-xl font-bold">
              {responders.filter((r) => Boolean(r.available)).length}
            </div>
          </div>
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

      {/* Simple 3-Tab Switcher to avoid UI overwhelm */}
      {user && (
        <div className="flex flex-wrap gap-2 border-b border-jm-border pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('DISPATCH')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'DISPATCH'
                ? 'bg-jm-brand text-white'
                : 'border border-jm-border bg-jm-surface text-jm-muted hover:text-jm-text'
            }`}
          >
            Live Emergencies &amp; Map ({filteredIncidents.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('DISTRICTS')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'DISTRICTS'
                ? 'bg-jm-brand text-white'
                : 'border border-jm-border bg-jm-surface text-jm-muted hover:text-jm-text'
            }`}
          >
            District Hospitals ({allDistricts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('GPS_MINISTRY')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === 'GPS_MINISTRY'
                ? 'bg-jm-brand text-white'
                : 'border border-jm-border bg-jm-surface text-jm-muted hover:text-jm-text'
            }`}
          >
            Live GPS Log &amp; Ministry Sync ({liveTracks.length})
          </button>
        </div>
      )}

      {/* TAB 1: Active Emergencies & Map */}
      {activeTab === 'DISPATCH' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-jm-border bg-jm-surface p-4 lg:col-span-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Compass className="h-4 w-4 text-jm-brand" />
                Live Map
              </div>
              {selectedDistrictDetail && (
                <button
                  type="button"
                  onClick={() => setSelectedDistrictDetail(null)}
                  className="text-xs font-semibold text-jm-brand hover:underline"
                >
                  Show All
                </button>
              )}
            </div>
            <InteractiveEmergencyMap markers={mapMarkers} routes={mapRoutes} heightClass="h-80" />
            <p className="mt-2.5 text-[11px] text-jm-muted">
              Red pins show where SOS alerts came from. Teal pins show local district support units.
            </p>
          </section>

          <section className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold">
                <ShieldCheck className="h-4 w-4 text-jm-brand" />
                Incoming Emergencies
              </div>
              {user?.jurisdictionLevel === 'NATIONAL' && (
                <select
                  aria-label="Filter by state"
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1 text-xs"
                >
                  <option value="ALL">All States &amp; UTs</option>
                  {INDIA_STATES_AND_UTS.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {filteredIncidents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-jm-border p-8 text-center text-xs text-jm-muted">
                No emergencies in this area right now.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredIncidents.map((inc) => {
                  // Strictly show ONLY support teams from THIS emergency's city/district!
                  const localTeams = responders.filter(
                    (r) => !inc.district_code || r.district_code === inc.district_code
                  );
                  const chosenTeam =
                    selectedTeamByIncident[inc.id] ?? inc.assigned_responder_id ?? '';
                  const cleanTitle = inc.title.replace(/^\[DEMO\]\s*/i, '');
                  const placeLabel =
                    districtNameMap.get(inc.district_code ?? '') ?? inc.district_code ?? 'India';

                  return (
                    <div
                      key={inc.id}
                      className="space-y-3 rounded-xl border border-jm-border bg-jm-elevated p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <SeverityBadge severity={inc.severity} />
                            <h3 className="text-sm font-bold">{cleanTitle}</h3>
                            {inc.provenance === 'SIMULATED_DEMO' && (
                              <span className="rounded bg-zinc-500/15 px-1.5 py-0.5 text-[10px] text-jm-muted">
                                Sample
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-jm-muted">
                            <span className="font-medium text-jm-text">{placeLabel}</span>
                            <span>Caller: {inc.citizen_name}</span>
                            {inc.location_consent && inc.location_lat !== null && inc.location_lon !== null && (
                              <span className="inline-flex items-center gap-1 font-mono text-jm-brand">
                                <MapPin className="h-3 w-3" />
                                {inc.location_lat.toFixed(4)}, {inc.location_lon.toFixed(4)}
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

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-jm-border/60 pt-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Choose local support team for ${placeLabel}`}
                            value={chosenTeam}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setSelectedTeamByIncident((prev) => ({ ...prev, [inc.id]: nextId }));
                              if (nextId) void allocateLocalTeam(inc, nextId);
                            }}
                            disabled={inc.lifecycle_state === 'RESOLVED' || inc.lifecycle_state === 'CANCELLED'}
                            className="rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs disabled:opacity-50"
                          >
                            <option value="">
                              {localTeams.length > 0
                                ? `Choose ${inc.district_code ?? 'local'} team...`
                                : `No units registered in ${inc.district_code ?? 'district'}`}
                            </option>
                            {localTeams.map((r) => (
                              <option key={r.user_id} value={r.user_id}>
                                {r.full_name} ({r.unit_code})
                              </option>
                            ))}
                          </select>
                        </div>

                        <IncidentTriageControls
                          incident={inc}
                          token={token}
                          simulateOffline={simulateOffline}
                          supportLocation={supportLocation}
                          selectedResponderId={chosenTeam || undefined}
                          onUpdated={loadCommandView}
                          onError={setError}
                          onSuccessNote={setStatusNote}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Browse Districts */}
      {activeTab === 'DISTRICTS' && user && (
        <section className="space-y-4 rounded-2xl border border-jm-border bg-jm-surface p-5">
          {selectedDistrictDetail && (
            <div className="rounded-xl border border-jm-brand bg-jm-brand/5 p-4">
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-jm-brand">
                    {selectedDistrictDetail.districtName}, {selectedDistrictDetail.stateName}
                  </h2>
                  <p className="text-xs text-jm-muted">
                    Local Teams ({selectedDistrictDetail.responders.length}) · Active Alerts (
                    {selectedDistrictDetail.incidents.length})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDistrictDetail(null)}
                  className="rounded-lg border border-jm-border p-1 text-jm-muted hover:text-jm-text"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {loadingDistrict ? (
                <div className="text-xs text-jm-muted">Loading district status...</div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {selectedDistrictDetail.responders.map((r) => (
                    <span
                      key={r.user_id}
                      className="rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1 text-xs"
                    >
                      <strong>{r.unit_code}</strong> · {r.full_name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Building2 className="h-4 w-4 text-jm-brand" />
              Click Any City / District to Check Local Teams &amp; Alerts
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={districtSearch}
                onChange={(e) => setDistrictSearch(e.target.value)}
                placeholder="Search city or district..."
                className="rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-xs"
              />
              {user.jurisdictionLevel === 'NATIONAL' && (
                <select
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1.5 text-xs"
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

          <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleDistricts.map((d) => {
              const distIncidentCount = incidents.filter((i) => i.district_code === d.districtCode).length;
              const isSelected = selectedDistrictDetail?.districtCode === d.districtCode;
              return (
                <button
                  key={d.districtCode}
                  type="button"
                  onClick={() => void inspectDistrict(d.districtCode, d.districtName, d.stateName)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left text-xs transition hover:border-jm-brand ${
                    isSelected
                      ? 'border-jm-brand bg-jm-brand/10'
                      : 'border-jm-border bg-jm-elevated'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold">{d.districtName}</span>
                    {distIncidentCount > 0 && (
                      <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-500">
                        {distIncidentCount} alert
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-jm-muted">
                    {d.stateName} · {d.districtCode}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: Live GPS Log & Ministry Bridge */}
      {activeTab === 'GPS_MINISTRY' && user && (
        <div className="space-y-5">
          {gatewayStatus && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-jm-border bg-jm-surface p-5 text-xs">
              <div className="space-y-1">
                <div className="text-sm font-bold text-jm-brand">
                  Ministry of Health Live Records Sync ({gatewayStatus.fhirStandard})
                </div>
                <div className="text-jm-muted">
                  Live Verified Cases: <strong>{gatewayStatus.liveRecordsCount}</strong> · Sample Cases:{' '}
                  <strong>{gatewayStatus.demoRecordsCount}</strong>
                </div>
                {syncNote && <div className="font-medium text-emerald-500">{syncNote}</div>}
              </div>
              <button
                type="button"
                onClick={() => void triggerMinistrySync()}
                className="rounded-lg bg-jm-brand px-3.5 py-2 text-xs font-semibold text-white"
              >
                Sync Live Records to Ministry
              </button>
            </section>
          )}

          <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
            <h2 className="mb-3 text-sm font-bold">
              Recorded GPS Locations (Where Alerts Came From &amp; Where Support Responds)
            </h2>
            {liveTracks.length === 0 ? (
              <div className="rounded-xl border border-dashed border-jm-border p-6 text-center text-xs text-jm-muted">
                No live GPS pings recorded yet. Click <strong>Share My Live GPS</strong> above or trigger a Citizen SOS with location consent.
              </div>
            ) : (
              <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                {liveTracks.slice(0, 18).map((t) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-jm-border bg-jm-elevated px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-jm-brand">
                        {t.track_kind === 'ALERT_ORIGIN'
                          ? 'Alert Origin'
                          : t.track_kind === 'CITIZEN_LIVE'
                            ? 'Citizen Live GPS'
                            : 'Support Unit GPS'}
                      </span>
                      <span className="text-[11px] text-jm-muted">
                        {new Date(t.captured_at).toLocaleTimeString()}
                      </span>
                    </div>
                    <div className="mt-1 font-semibold">
                      {t.full_name} {t.unit_code ? `(${t.unit_code})` : ''}
                    </div>
                    <div className="font-mono text-[11px] text-jm-muted">
                      {t.latitude.toFixed(5)}, {t.longitude.toFixed(5)} · {t.district_code ?? t.user_role}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
