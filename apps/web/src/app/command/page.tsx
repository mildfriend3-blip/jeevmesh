'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Compass, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import type {
  DataProvenance,
  IncidentLifecycleState,
  IncidentSeverity,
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
  const { token, isEffectivelyOffline, simulateOffline } = useAppContext();
  const [incidents, setIncidents] = useState<CommandIncident[]>([]);
  const [responders, setResponders] = useState<ResponderRow[]>([]);
  const [error, setError] = useState<string | null>(null);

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

  const openCount = incidents.filter((i) => i.lifecycle_state !== 'RESOLVED' && i.lifecycle_state !== 'CANCELLED').length;
  const criticalCount = incidents.filter((i) => i.severity === 'CRITICAL' && i.lifecycle_state !== 'RESOLVED').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Portal C · Emergency Command</h1>
          <p className="text-xs text-jm-muted">
            Central incident prioritization, responder allocation, and sector coordinate visualization.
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
          Sign in with the <strong>COMMANDER</strong> role on Overview to allocate units and reprioritize incidents.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-500">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-jm-border bg-jm-surface p-4">
          <div className="text-xs text-jm-muted">Active Incidents</div>
          <div className="mt-1 text-2xl font-bold">{openCount}</div>
        </div>
        <div className="rounded-xl border border-red-500/30 bg-jm-surface p-4">
          <div className="text-xs text-red-500">Critical Active</div>
          <div className="mt-1 text-2xl font-bold text-red-500">{criticalCount}</div>
        </div>
        <div className="rounded-xl border border-jm-border bg-jm-surface p-4">
          <div className="text-xs text-jm-muted">Responders Online</div>
          <div className="mt-1 text-2xl font-bold">
            {responders.filter((r) => r.available).length} / {responders.length}
          </div>
        </div>
        <div className="rounded-xl border border-jm-border bg-jm-surface p-4">
          <div className="text-xs text-jm-muted">Link Transport</div>
          <div className="mt-1 text-sm font-bold text-jm-brand">
            {isEffectivelyOffline ? 'OFFLINE / LOCAL ONLY' : 'HTTPS + BLE MESH READY'}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Tactical Sector Visualization */}
        <section className="rounded-2xl border border-jm-border bg-jm-surface p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Compass className="h-4 w-4 text-jm-brand" />
              Sector Coordinate Plot
            </div>
            <span className="text-[11px] text-jm-muted">Demo &amp; Verified Markers</span>
          </div>
          <svg
            viewBox="0 0 360 240"
            className="w-full rounded-xl border border-jm-border bg-jm-bg"
            role="img"
            aria-label="Sector tactical map"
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
                const x = Math.min(330, Math.max(30, 180 + ((inc.location_lon! - 85.31) * 4500)));
                const y = Math.min(210, Math.max(30, 120 - ((inc.location_lat! - 23.345) * 4500)));
                const fill =
                  inc.severity === 'CRITICAL'
                    ? '#ef4444'
                    : inc.severity === 'HIGH'
                      ? '#f59e0b'
                      : '#14b8a6';
                return (
                  <g key={inc.id}>
                    <circle cx={x} cy={y} r={11} fill={fill} fillOpacity={0.2} />
                    <circle cx={x} cy={y} r={5} fill={fill} />
                    <text x={x + 9} y={y + 4} fontSize="9" fill="currentColor" opacity="0.85">
                      #{idx + 1} {inc.provenance === 'SIMULATED_DEMO' ? '[DEMO]' : '[LIVE]'}
                    </text>
                  </g>
                );
              })}
            {responders.map((r) => {
              const x = r.last_lon ? Math.min(330, Math.max(30, 180 + ((r.last_lon - 85.31) * 4500))) : 90;
              const y = r.last_lat ? Math.min(210, Math.max(30, 120 - ((r.last_lat - 23.345) * 4500))) : 160;
              return (
                <g key={r.user_id}>
                  <rect x={x - 5} y={y - 5} width="10" height="10" rx="2" fill="#0d9488" />
                  <text x={x + 8} y={y + 3} fontSize="9" fill="#14b8a6">
                    {r.unit_code}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>

        {/* Allocation Queue */}
        <section className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-5 lg:col-span-7">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="h-4 w-4 text-jm-brand" />
            Incident Allocation &amp; Priority Matrix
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
                  <div className="text-xs text-jm-muted">
                    Citizen: {inc.citizen_name} · Assigned: {inc.responder_name ?? 'Unassigned'}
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
              <Users className="h-3.5 w-3.5" /> Registered Responder Units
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
    </div>
  );
}
