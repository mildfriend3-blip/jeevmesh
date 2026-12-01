'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Compass, PhoneCall, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import {
  INDIA_STATES_AND_UTS,
  getAllDistrictEntries,
  type DataProvenance,
  type IncidentLifecycleState,
  type IncidentSeverity,
} from '@jeevmesh/shared';
import { apiRequest } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';
import { LifecycleBadge, ProvenanceBadge, SeverityBadge } from '@/components/Badges';

interface CommandIncident {
  id: string;
  title: string;
  severity: IncidentSeverity;
  provenance: DataProvenance;
  lifecycle_state: IncidentLifecycleState;
  source: string;
  state_code: string | null;
  district_code: string | null;
  erss112_status: string | null;
  erss112_reference_id: string | null;
  citizen_name: string;
  responder_name: string | null;
  assigned_responder_id: string | null;
  location_lat: number | null;
  location_lon: number | null;
  location_consent: boolean;
  created_at: string;
}

interface ResponderRow {
  user_id: string;
  full_name: string;
  unit_code: string;
  available: boolean;
  last_lat: number | null;
  last_lon: number | null;
}

export default function CommandPortalPage() {
  const { user, token, isEffectivelyOffline, simulateOffline } = useAppContext();
  const [incidents, setIncidents] = useState<CommandIncident[]>([]);
  const [responders, setResponders] = useState<ResponderRow[]>([]);
  const [gatewayStatus, setGatewayStatus] = useState<{
    gatewayMode: string;
    fhirStandard: string;
    liveRecordsCount: number;
    demoRecordsCount: number;
  } | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<string>('ALL');

  const allDistricts = useMemo(() => getAllDistrictEntries(), []);

  const visibleDistricts = useMemo(() => {
    if (!user) return [];
    if (user.jurisdictionLevel === 'NATIONAL') {
      return stateFilter === 'ALL'
        ? allDistricts.slice(0, 60)
        : allDistricts.filter((d) => d.stateCode === stateFilter);
    }
    if (user.jurisdictionLevel === 'STATE' && user.stateCode) {
      return allDistricts.filter((d) => d.stateCode === user.stateCode);
    }
    if (user.districtCode) {
      return allDistricts.filter((d) => d.districtCode === user.districtCode);
    }
    return [];
  }, [allDistricts, stateFilter, user]);

  const loadCommandView = useCallback(async () => {
    if (!token || isEffectivelyOffline) return;
    setError(null);
    try {
      const [incRes, respRes] = await Promise.all([
        apiRequest<{ incidents: CommandIncident[] }>('/api/v1/incidents', { token, simulateOffline }),
        apiRequest<{ responders: ResponderRow[] }>('/api/v1/responders', { token, simulateOffline }),
      ]);
      setIncidents(incRes.incidents);
      setResponders(respRes.responders);
      try {
        const gw = await apiRequest<{
          gatewayMode: string;
          fhirStandard: string;
          liveRecordsCount: number;
          demoRecordsCount: number;
        }>('/api/v1/ministry/gateway-status', { token, simulateOffline });
        setGatewayStatus(gw);
      } catch {
        // Optional for roles without analytics capability
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load command dashboard');
    }
  }, [isEffectivelyOffline, simulateOffline, token]);

  useEffect(() => {
    void loadCommandView();
  }, [loadCommandView]);

  async function allocateResponder(incidentId: string, responderId: string) {
    if (!token || !responderId) return;
    try {
      await apiRequest(`/api/v1/incidents/${incidentId}/status`, {
        method: 'PATCH',
        token,
        simulateOffline,
        body: { lifecycleState: 'DISPATCHED', assignedResponderId: responderId },
      });
      await loadCommandView();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Allocation failed');
    }
  }

  async function reprioritize(incidentId: string, currentState: IncidentLifecycleState, severity: IncidentSeverity) {
    if (!token) return;
    try {
      await apiRequest(`/api/v1/incidents/${incidentId}/status`, {
        method: 'PATCH',
        token,
        simulateOffline,
        body: { lifecycleState: currentState, severity },
      });
      await loadCommandView();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reprioritization failed');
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

  const openCount = incidents.filter((i) => i.lifecycle_state !== 'RESOLVED' && i.lifecycle_state !== 'CANCELLED').length;
  const criticalCount = incidents.filter((i) => i.severity === 'CRITICAL' && i.lifecycle_state !== 'RESOLVED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Portal C · District Hospital &amp; Ministry Command</h1>
          <p className="text-xs text-jm-muted">
            Hierarchical command enforcing strict District, State/UT, and Central Ministry record isolation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCommandView()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Sync View
        </button>
      </div>

      {!token && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          Sign in as <strong>DISTRICT_HOSPITAL</strong>, <strong>STATE_MINISTRY</strong>,{' '}
          <strong>CENTRAL_MINISTRY</strong>, or <strong>COMMANDER</strong> on Overview to view
          your authorized jurisdiction.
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
              Mode: <span className="font-mono font-semibold">{gatewayStatus.gatewayMode}</span> · Live
              Verified Records: <strong>{gatewayStatus.liveRecordsCount}</strong> · Demo Records:{' '}
              <strong>{gatewayStatus.demoRecordsCount}</strong>
            </div>
            {syncNote && <div className="font-medium text-emerald-500">{syncNote}</div>}
          </div>
          <button
            type="button"
            onClick={() => void triggerMinistrySync()}
            className="rounded-lg bg-jm-brand px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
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
          <div className="text-xs text-jm-muted">ERSS-112 &amp; Link Status</div>
          <div className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-jm-brand">
            <PhoneCall className="h-3.5 w-3.5" />
            {isEffectivelyOffline ? 'OFFLINE / LOCAL ONLY' : '112 BRIDGE + BLE MESH'}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-jm-border bg-jm-surface p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Compass className="h-4 w-4 text-jm-brand" />
              Jurisdiction Coordinate Plot
            </div>
            <span className="text-[11px] text-jm-muted">Demo &amp; Verified Markers</span>
          </div>
          <svg
            viewBox="0 0 360 240"
            className="w-full rounded-xl border border-jm-border bg-jm-bg"
            role="img"
            aria-label="Jurisdiction tactical map"
          >
            <defs>
              <pattern id="jm-grid" width="30" height="30" patternUnits="userSpaceOnUse">
                <path d="M 30 0 L 0 0 0 30" fill="none" stroke="currentColor" strokeOpacity="0.08" />
              </pattern>
            </defs>
            <rect width="360" height="240" fill="url(#jm-grid)" />
            {incidents
              .filter((i) => i.location_consent && i.location_lat !== null && i.location_lon !== null)
              .map((inc, idx) => {
                const x = Math.min(330, Math.max(30, 50 + ((inc.location_lon! - 68) / 30) * 260));
                const y = Math.min(210, Math.max(30, 210 - ((inc.location_lat! - 8) / 29) * 180));
                const fill =
                  inc.severity === 'CRITICAL'
                    ? '#ef4444'
                    : inc.severity === 'HIGH'
                      ? '#f59e0b'
                      : '#14b8a6';
                return (
                  <g key={inc.id}>
                    <circle cx={x} cy={y} r={10} fill={fill} fillOpacity={0.2} />
                    <circle cx={x} cy={y} r={4.5} fill={fill} />
                    <text x={x + 8} y={y + 4} fontSize="9" fill="currentColor" opacity="0.85">
                      {inc.district_code ?? `#${idx + 1}`}
                    </text>
                  </g>
                );
              })}
          </svg>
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
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-jm-border bg-jm-elevated p-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={inc.severity} />
                    <span className="text-sm font-bold">{inc.title}</span>
                    <ProvenanceBadge provenance={inc.provenance} />
                    <LifecycleBadge state={inc.lifecycle_state} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-jm-muted">
                    <span>Citizen: {inc.citizen_name}</span>
                    <span>· {inc.state_code}/{inc.district_code}</span>
                    <span>· Unit: {inc.responder_name ?? 'Unassigned'}</span>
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

      {/* National / State / District Hospital Directory Scope Explorer */}
      {user && (
        <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Building2 className="h-4 w-4 text-jm-brand" />
              Authorized District Hospital Nodes ({allDistricts.length} National · 36 States/UTs)
            </div>
            {user.jurisdictionLevel === 'NATIONAL' && (
              <select
                value={stateFilter}
                onChange={(e) => setStateFilter(e.target.value)}
                className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1 text-xs"
              >
                <option value="ALL">All 36 States &amp; UTs (Sample 60)</option>
                {INDIA_STATES_AND_UTS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.districts.length} districts)
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {visibleDistricts.map((d) => (
              <div
                key={d.districtCode}
                className="rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-xs"
              >
                <div className="font-semibold">{d.districtName}</div>
                <div className="font-mono text-[10px] text-jm-muted">
                  {d.stateName} · Login: HOSP-{d.districtCode}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
