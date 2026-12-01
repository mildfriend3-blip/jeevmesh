'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Cpu, Lock, Shield, Sliders } from 'lucide-react';
import type { DataProvenance, SensorKind } from '@jeevmesh/shared';
import { apiRequest } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';
import { ProvenanceBadge } from '@/components/Badges';

interface DeviceRow {
  id: string;
  hardware_id: string;
  name: string;
  firmware_version: string;
  sensors_json: SensorKind[];
  battery_pct: number;
  provenance: DataProvenance;
  status: string;
  last_seen_at: string;
}

interface AuditLogRow {
  id: string;
  actor_role: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  created_at: string;
}

export default function GovernancePortalPage() {
  const { token, isEffectivelyOffline, simulateOffline } = useAppContext();
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [audits, setAudits] = useState<AuditLogRow[]>([]);
  const [permSummary, setPermSummary] = useState<
    Array<{ permission: string; granted_count: number; revoked_count: number }>
  >([]);
  const [retention, setRetention] = useState({
    incidentDays: 365,
    sensorSummaryHours: 24,
    auditDays: 730,
  });
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);

  const loadGovernance = useCallback(async () => {
    if (!token || isEffectivelyOffline) return;
    setError(null);
    try {
      const [devRes, ovRes] = await Promise.all([
        apiRequest<{ devices: DeviceRow[] }>('/api/v1/governance/devices', { token, simulateOffline }),
        apiRequest<{
          auditLogs: AuditLogRow[];
          retentionPolicy: {
            incident_days: number;
            sensor_summary_hours: number;
            audit_days: number;
          } | null;
          permissionSummary: Array<{
            permission: string;
            granted_count: number;
            revoked_count: number;
          }>;
        }>('/api/v1/governance/overview', { token, simulateOffline }),
      ]);
      setDevices(devRes.devices);
      setAudits(ovRes.auditLogs);
      setPermSummary(ovRes.permissionSummary);
      if (ovRes.retentionPolicy) {
        setRetention({
          incidentDays: ovRes.retentionPolicy.incident_days,
          sensorSummaryHours: ovRes.retentionPolicy.sensor_summary_hours,
          auditDays: ovRes.retentionPolicy.audit_days,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Governance access requires GOVERNANCE_ADMIN role');
    }
  }, [isEffectivelyOffline, simulateOffline, token]);

  useEffect(() => {
    void loadGovernance();
  }, [loadGovernance]);

  async function handleSaveRetention(e: React.FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSavedNote(null);
    try {
      await apiRequest('/api/v1/governance/retention', {
        method: 'PUT',
        token,
        simulateOffline,
        body: retention,
      });
      setSavedNote('Retention policy updated and logged to immutable audit trail.');
      await loadGovernance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save retention policy');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Portal D · IoT &amp; Privacy Governance</h1>
        <p className="text-xs text-jm-muted">
          ESP32-S3 device health, multi-sensor status, permission aggregates, retention policies, and audit logs.
        </p>
      </div>

      {!token && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          Sign in as <strong>GOVERNANCE_ADMIN</strong> on Overview to inspect devices and audit trails.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-500">
          {error}
        </div>
      )}
      {savedNote && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs text-emerald-500">
          {savedNote}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-5 lg:col-span-7">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Cpu className="h-4 w-4 text-jm-brand" />
            Registered Edge IoT Nodes &amp; Sensors
          </div>
          <div className="space-y-2.5">
            {devices.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-jm-border bg-jm-elevated p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">{d.name}</span>
                    <ProvenanceBadge provenance={d.provenance} />
                    <span className="rounded bg-jm-surface px-2 py-0.5 font-mono text-[11px]">
                      {d.status}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-jm-muted">
                    HW: {d.hardware_id} · FW: {d.firmware_version} · Battery: {d.battery_pct}%
                  </div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {d.sensors_json.map((s) => (
                      <span
                        key={s}
                        className="rounded border border-jm-border bg-jm-surface px-1.5 py-0.5 font-mono text-[10px]"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4 lg:col-span-5">
          <form
            onSubmit={handleSaveRetention}
            className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-5"
          >
            <div className="flex items-center gap-2 text-sm font-bold">
              <Sliders className="h-4 w-4 text-jm-brand" />
              Data Minimization &amp; Retention Controls
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] text-jm-muted">Incidents (days)</label>
                <input
                  type="number"
                  value={retention.incidentDays}
                  onChange={(e) => setRetention({ ...retention, incidentDays: Number(e.target.value) })}
                  className="w-full rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-jm-muted">Sensor Cues (hrs)</label>
                <input
                  type="number"
                  value={retention.sensorSummaryHours}
                  onChange={(e) =>
                    setRetention({ ...retention, sensorSummaryHours: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-jm-muted">Audit Logs (days)</label>
                <input
                  type="number"
                  value={retention.auditDays}
                  onChange={(e) => setRetention({ ...retention, auditDays: Number(e.target.value) })}
                  className="w-full rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-jm-brand px-3 py-1.5 text-xs font-semibold text-white"
            >
              Apply Retention Policy
            </button>
          </form>

          <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-bold">
              <Lock className="h-4 w-4 text-jm-brand" />
              Tenant Permission Consent Telemetry
            </div>
            <div className="space-y-2">
              {permSummary.map((p) => (
                <div
                  key={p.permission}
                  className="flex items-center justify-between rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-xs"
                >
                  <span className="font-mono font-semibold">{p.permission}</span>
                  <span>
                    <strong className="text-emerald-500">{p.granted_count}</strong> granted ·{' '}
                    <strong className="text-amber-500">{p.revoked_count}</strong> revoked
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
        <div className="mb-3 flex items-center gap-2 text-sm font-bold">
          <Shield className="h-4 w-4 text-jm-brand" />
          Security &amp; Privacy Audit Log
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-jm-border text-jm-muted">
              <tr>
                <th className="py-2 pr-4">Timestamp</th>
                <th className="py-2 pr-4">Actor Role</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Resource</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-jm-border font-mono">
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-4 text-[11px] text-jm-muted">
                    {new Date(a.created_at).toLocaleString()}
                  </td>
                  <td className="py-2 pr-4">{a.actor_role}</td>
                  <td className="py-2 pr-4 font-semibold text-jm-brand">{a.action}</td>
                  <td className="py-2 pr-4">
                    {a.resource_type} {a.resource_id ? `(${a.resource_id.slice(0, 8)})` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
