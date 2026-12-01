'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Radio, RefreshCw } from 'lucide-react';
import type {
  DataProvenance,
  IncidentLifecycleState,
  IncidentSeverity,
} from '@jeevmesh/shared';
import { apiRequest } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';
import { LifecycleBadge, ProvenanceBadge, SeverityBadge } from '@/components/Badges';

interface ApiIncidentRow {
  id: string;
  client_event_id: string;
  title: string;
  summary: string;
  severity: IncidentSeverity;
  source: string;
  provenance: DataProvenance;
  lifecycle_state: IncidentLifecycleState;
  delivery_state: string;
  state_code: string | null;
  district_code: string | null;
  erss112_status: string | null;
  erss112_reference_id: string | null;
  citizen_name: string;
  responder_name: string | null;
  location_lat: number | null;
  location_lon: number | null;
  location_consent: boolean;
  created_at: string;
}

export default function ResponderPortalPage() {
  const { user, token, isEffectivelyOffline, simulateOffline } = useAppContext();
  const [incidents, setIncidents] = useState<ApiIncidentRow[]>([]);
  const [available, setAvailable] = useState(true);
  const [unitCode, setUnitCode] = useState('UNIT-R14');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadIncidents = useCallback(async () => {
    if (!token || isEffectivelyOffline) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ incidents: ApiIncidentRow[] }>('/api/v1/incidents', {
        token,
        simulateOffline,
      });
      setIncidents(res.incidents);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load responder feed');
    } finally {
      setLoading(false);
    }
  }, [isEffectivelyOffline, simulateOffline, token]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents]);

  async function toggleAvailability() {
    if (!token) return;
    const next = !available;
    setAvailable(next);
    try {
      await apiRequest('/api/v1/responder/availability', {
        method: 'PUT',
        token,
        simulateOffline,
        body: { available: next, unitCode },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update availability');
    }
  }

  async function updateStatus(id: string, lifecycleState: IncidentLifecycleState) {
    if (!token) return;
    try {
      await apiRequest(`/api/v1/incidents/${id}/status`, {
        method: 'PATCH',
        token,
        simulateOffline,
        body: { lifecycleState },
      });
      await loadIncidents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update incident status');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Portal B · Responder Mesh</h1>
          <p className="text-xs text-jm-muted">
            Field responder triage, explicit acknowledgements, and availability coordination.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            value={unitCode}
            onChange={(e) => setUnitCode(e.target.value)}
            aria-label="Unit Code"
            className="w-28 rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 font-mono text-xs"
          />
          <button
            type="button"
            onClick={() => void toggleAvailability()}
            disabled={
              !token ||
              !['RESPONDER', 'AMBULANCE_OPERATOR', 'HEALTH_WORKER'].includes(user?.role ?? '')
            }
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
          Sign in as a <strong>DOCTOR</strong> (NMC ID), <strong>HEALTH_WORKER</strong>,{' '}
          <strong>AMBULANCE_OPERATOR</strong>, <strong>HEALTH_CENTRE</strong>, or{' '}
          <strong>RESPONDER</strong> on Overview to inspect district-scoped incidents.
        </div>
      )}

      {user && (
        <div className="rounded-xl border border-jm-brand/30 bg-jm-brand/10 px-4 py-2.5 text-xs">
          <strong>Authorized Scope:</strong> {user.jurisdictionLevel ?? 'DISTRICT'} ·{' '}
          {user.stateCode ? `State ${user.stateCode}` : 'All India'}
          {user.districtCode ? ` · District ${user.districtCode}` : ''}
          {user.credentialId ? ` · Credential: ${user.credentialId}` : ''}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-500">
          {error}
        </div>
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
            className="flex flex-col justify-between gap-4 rounded-2xl border border-jm-border bg-jm-surface p-5 md:flex-row md:items-center"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={inc.severity} />
                <span className="text-base font-bold">{inc.title}</span>
                <ProvenanceBadge provenance={inc.provenance} />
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
                    {inc.location_lat.toFixed(4)}, {inc.location_lon.toFixed(4)}
                  </span>
                ) : (
                  <span>Location withheld (no consent)</span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {inc.lifecycle_state === 'OPEN' && (
                <button
                  type="button"
                  onClick={() => void updateStatus(inc.id, 'ACKNOWLEDGED')}
                  className="inline-flex items-center gap-1 rounded-lg bg-jm-brand px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Acknowledge
                </button>
              )}
              {(inc.lifecycle_state === 'ACKNOWLEDGED' || inc.lifecycle_state === 'DISPATCHED') && (
                <button
                  type="button"
                  onClick={() => void updateStatus(inc.id, 'ON_SCENE')}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-600 dark:text-sky-300"
                >
                  Mark On-Scene
                </button>
              )}
              {inc.lifecycle_state !== 'RESOLVED' && inc.lifecycle_state !== 'CANCELLED' && (
                <button
                  type="button"
                  onClick={() => void updateStatus(inc.id, 'RESOLVED')}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300"
                >
                  Resolve
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
